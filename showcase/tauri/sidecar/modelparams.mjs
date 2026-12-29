// Per-model runtime parameters (thinking toggle, context window / Ollama num_ctx,
// style & emotional balance, temperature, top-p, max reply tokens, repeat penalty).
// Stored per `${provider}:${model}` in config.modelParams so each model remembers its own tuning.

export const BALANCE_PRESETS = [
  { id: 'auto', label: 'Auto', temp: null, prompt: '' },
  { id: 'precise', label: 'Precise', temp: 0.2, prompt: 'Response balance: keep answers factual, direct, concise, and analytical with minimal emotion or filler.' },
  { id: 'balanced', label: 'Balanced', temp: 0.7, prompt: 'Response balance: keep answers natural, balanced, clear, and helpful.' },
  { id: 'warm', label: 'Warm', temp: 0.8, prompt: 'Response balance: speak warmly, empathetically, and encouragingly like a supportive companion.' },
  { id: 'expressive', label: 'Expressive', temp: 0.95, prompt: 'Response balance: be lively, emotionally expressive, conversational, and engaging.' },
  { id: 'creative', label: 'Creative', temp: 1.1, prompt: 'Response balance: use vivid, imaginative, original phrasing and creative ideas.' },
];

export const BALANCE_MAP = new Map(BALANCE_PRESETS.map((b) => [b.id, b]));

export const THINKING_MODES = [
  ['auto', 'Auto'],
  ['on', 'On'],
  ['off', 'Off'],
];

export const CONTEXT_CHOICES = [
  [0, 'Auto'],
  [2048, '2k'],
  [4096, '4k'],
  [6144, '6k (4GB GPU)'],
  [8192, '8k'],
  [16384, '16k'],
  [32768, '32k'],
  [65536, '64k'],
  [131072, '128k'],
];

export const MAX_TOKEN_CHOICES = [
  [0, 'Auto'],
  [256, 'Brief (256)'],
  [512, 'Short (512)'],
  [1536, 'Medium (1.5k)'],
  [4096, 'Long (4k)'],
  [8192, 'Max (8k)'],
];

export const MODEL_PARAM_DEFAULTS = Object.freeze({
  thinking: 'auto',     // 'auto' | 'on' | 'off'
  contextWindow: 0,     // 0 = Auto, or explicit token window (1024..1048576)
  balance: 'auto',      // 'auto' | 'precise' | 'balanced' | 'warm' | 'expressive' | 'creative'
  temperature: null,    // null = Auto, or 0.0..1.5
  topP: null,           // null = Auto, or 0.1..1.0
  maxTokens: 0,         // 0 = Auto, or 128..32768
  repeatPenalty: null,  // null = Auto, or 1.0..1.6 (Ollama / local)
});

export const modelParamKey = (provider, model) => (provider && model ? `${provider}:${model}` : '');

const clampNum = (v, min, max, decimals = 2) => {
  if (v === null || v === '' || v === 'auto' || v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const clamped = Math.max(min, Math.min(max, n));
  const f = 10 ** decimals;
  return Math.round(clamped * f) / f;
};

const clampInt = (v, min, max) => {
  if (v === null || v === '' || v === 'auto' || v === 0 || v === '0' || v === undefined) return 0;
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(min, Math.min(max, n));
};

export function sanitizeModelParams(raw, base = MODEL_PARAM_DEFAULTS) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const merged = { ...MODEL_PARAM_DEFAULTS, ...(base || {}), ...src };
  const thinking = merged.thinking === 'on' || merged.thinking === 'off' ? merged.thinking : 'auto';
  const balance = BALANCE_MAP.has(merged.balance) ? merged.balance : 'auto';
  const contextWindow = clampInt(merged.contextWindow, 1024, 1_048_576);
  const temperature = clampNum(merged.temperature, 0, 1.5, 2);
  const topP = clampNum(merged.topP, 0.1, 1.0, 2);
  const maxTokens = clampInt(merged.maxTokens, 128, 32_768);
  const repeatPenalty = clampNum(merged.repeatPenalty, 1.0, 1.6, 2);
  return { thinking, contextWindow, balance, temperature, topP, maxTokens, repeatPenalty };
}

export function isCustomized(params) {
  if (!params) return false;
  return params.thinking !== 'auto'
    || params.contextWindow > 0
    || params.balance !== 'auto'
    || params.temperature !== null
    || params.topP !== null
    || params.maxTokens > 0
    || params.repeatPenalty !== null;
}

export function getModelParams(savedMap, provider, model) {
  const key = modelParamKey(provider, model);
  const saved = key && savedMap && typeof savedMap === 'object' ? savedMap[key] : null;
  const params = sanitizeModelParams(saved);
  return { ...params, customized: isCustomized(params) };
}

export function patchModelParams(savedMap, provider, model, patch) {
  const key = modelParamKey(provider, model);
  const next = { ...(savedMap && typeof savedMap === 'object' ? savedMap : {}) };
  if (!key) return next;
  if (patch === null || patch?.reset) {
    delete next[key];
    return next;
  }
  const cur = getModelParams(next, provider, model);
  const updated = sanitizeModelParams(patch, cur);
  if (!isCustomized(updated)) delete next[key];
  else next[key] = updated;
  return next;
}

/**
 * Resolves effective runtime options for gg-agent / gg-ai (Ollama, LM Studio, and cloud models).
 * `deepThinking`: adaptive hint when `params.thinking === 'auto'` on local Ollama models —
 * keeps simple prompts blazingly fast (reasoning_effort: 'none') while automatically engaging
 * critical thinking for complex math/coding/debugging/analysis!
 */
export function resolveModelRuntime({ params, provider, isOllama = false, thinking, baseBudget = 6144, deepThinking = null }) {
  const p = sanitizeModelParams(params);
  // 1. Thinking mode override:
  //    - 'off'  -> always disabled (+ reasoning_effort: 'none' on Ollama)
  //    - 'on'   -> always enabled
  //    - 'auto' -> adaptive on Ollama (off for simple commands/chat when deepThinking === false; on for complex tasks!)
  const autoDisableOllama = isOllama && p.thinking === 'auto' && deepThinking === false;
  const effectiveThinking = (p.thinking === 'off' || autoDisableOllama)
    ? undefined
    : p.thinking === 'on'
      ? (thinking || 'low')
      : thinking;

  // 2. Temperature: explicit temperature wins, else balance preset fallback.
  const balanceInfo = BALANCE_MAP.get(p.balance) ?? BALANCE_PRESETS[0];
  const rawTemp = p.temperature != null ? p.temperature : balanceInfo.temp;
  // Anthropic, OpenAI reasoning models, Gemini thinking, and fixed-sampling providers reject temperature/top_p when thinking is on.
  const allowSampling = !((provider === 'anthropic' || provider === 'openai' || provider === 'moonshot') && effectiveThinking);
  const temperature = allowSampling && rawTemp != null ? rawTemp : undefined;

  // 3. Max output tokens
  const maxTokens = p.maxTokens > 0 ? p.maxTokens : undefined;

  // 4. Context budget: explicit user contextWindow overrides Low-VRAM / Lite caps (75% usable prompt budget).
  const budgetTokens = p.contextWindow > 0
    ? Math.max(1024, Math.round(p.contextWindow * 0.75))
    : baseBudget;

  // 5. Provider-specific wire fields (verified live against Ollama 0.40.26 /v1/chat/completions)
  const providerOptions = {};
  if (isOllama && (p.thinking === 'off' || autoDisableOllama)) {
    providerOptions.reasoning_effort = 'none';
  }
  // Never merge top-level top_p into Gemini requests (Google REST API rejects unknown top-level top_p with HTTP 400).
  if (allowSampling && p.topP != null && provider !== 'gemini') {
    providerOptions.top_p = p.topP;
  }
  if (isOllama) {
    const ollamaOpts = {};
    if (p.contextWindow > 0) ollamaOpts.num_ctx = p.contextWindow;
    if (p.repeatPenalty != null) ollamaOpts.repeat_penalty = p.repeatPenalty;
    if (Object.keys(ollamaOpts).length) providerOptions.options = ollamaOpts;
  }

  return {
    thinking: effectiveThinking,
    temperature,
    maxTokens,
    budgetTokens,
    contextWindow: p.contextWindow > 0 ? p.contextWindow : null,
    styleNote: balanceInfo.prompt || '',
    providerOptions: Object.keys(providerOptions).length ? providerOptions : undefined,
  };
}

/**
 * Reloads an Ollama model with an explicit `num_ctx` via Ollama's native `/api/generate` endpoint
 * so `ollama ps` genuinely serves the exact context window chosen by the user.
 */
export async function applyOllamaContext(baseUrl, rawId, numCtx, { fetchFn = globalThis.fetch, timeoutMs = 20_000 } = {}) {
  if (!baseUrl || !rawId || !Number.isFinite(numCtx) || numCtx < 1024) return false;
  const root = String(baseUrl).replace(/\/+$/, '').replace(/\/v1$/i, '');
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetchFn(`${root}/api/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: rawId, options: { num_ctx: Math.round(numCtx) }, keep_alive: '10m' }),
      signal: ac.signal,
    });
    return !!res?.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
