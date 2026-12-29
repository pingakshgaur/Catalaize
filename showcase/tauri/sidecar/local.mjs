// Models served on this computer or the user's own servers: Ollama, LM Studio, and any OpenAI-compatible server they
// add (llama.cpp, vLLM, oMLX…). gg-core finds the models and talks to them; this picks the ones Jarvis can use and
// keeps their context window honest.
import {
  DEFAULT_LOCAL_ENDPOINTS, LOCAL_API_KEY_PLACEHOLDER, clearRuntimeModels, localAuthStorageKey, parseLocalModelId, probeEndpoint,
  registerRuntimeModels, toModelInfo,
} from '@kenkaiiii/gg-core';
import { detectThinkingSupport, nonChatReason } from './modelcompat.mjs';
import { fetchOpenAICompatModels } from './apitester.mjs';

export const OLLAMA = DEFAULT_LOCAL_ENDPOINTS.find((e) => e.id === 'ollama');
export const OLLAMA_KEY = localAuthStorageKey(OLLAMA.id);
export const LMSTUDIO = { id: 'lmstudio', label: 'LM Studio', baseUrl: 'http://127.0.0.1:1234/v1', kind: 'lmstudio' };
export const BUILT_IN = [OLLAMA, LMSTUDIO];
export const MAX_SERVERS = 16;

// 1-click OpenAI-compatible cloud API presets (supports NVIDIA NIM nvapi-*, AIMLAPI, Sarvam AI, Groq gsk_*, Together, Mistral, Fireworks, Cerebras, Perplexity).
export const CLOUD_PRESETS = [
  { id: 'nvidia', label: 'NVIDIA NIM', baseUrl: 'https://integrate.api.nvidia.com/v1', keyHint: 'nvapi-...', defaultModel: 'meta/llama-3.3-70b-instruct', fallbackModels: ['meta/llama-3.3-70b-instruct', 'nvidia/llama-3.1-nemotron-70b-instruct', 'qwen/qwen2.5-vl-72b-instruct', 'google/gemma-3-27b-it'] },
  { id: 'aimlapi', label: 'AIMLAPI', baseUrl: 'https://api.aimlapi.com/v1', keyHint: 'AIMLAPI key...', defaultModel: 'gpt-4o', fallbackModels: ['gpt-4o', 'claude-3-5-sonnet-20241022', 'gemini-2.5-flash', 'deepseek-reasoner', 'meta-llama/Llama-3.3-70B-Instruct-Turbo'] },
  { id: 'sarvam', label: 'Sarvam AI', baseUrl: 'https://api.sarvam.ai/v1', keyHint: 'Sarvam key...', defaultModel: 'sarvam-m', fallbackModels: ['sarvam-m', 'sarvam-30b'] },
  { id: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', keyHint: 'gsk_...', defaultModel: 'llama-3.3-70b-versatile', fallbackModels: ['llama-3.3-70b-versatile', 'meta-llama/llama-4-scout-17b-16e-instruct'] },
  { id: 'together', label: 'Together AI', baseUrl: 'https://api.together.xyz/v1', keyHint: 'tgp_v1_...', defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', fallbackModels: ['meta-llama/Llama-3.3-70B-Instruct-Turbo'] },
  { id: 'mistral', label: 'Mistral AI', baseUrl: 'https://api.mistral.ai/v1', keyHint: 'API key...', defaultModel: 'mistral-large-latest', fallbackModels: ['mistral-large-latest', 'pixtral-large-latest'] },
  { id: 'fireworks', label: 'Fireworks AI', baseUrl: 'https://api.fireworks.ai/inference/v1', keyHint: 'fw_...', defaultModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct', fallbackModels: ['accounts/fireworks/models/llama-v3p3-70b-instruct'] },
  { id: 'cerebras', label: 'Cerebras', baseUrl: 'https://api.cerebras.ai/v1', keyHint: 'csk-...', defaultModel: 'llama-3.3-70b', fallbackModels: ['llama-3.3-70b'] },
  { id: 'perplexity', label: 'Perplexity', baseUrl: 'https://api.perplexity.ai', keyHint: 'pplx-...', defaultModel: 'sonar-pro', fallbackModels: ['sonar-pro', 'sonar'] },
];

export function isLoopbackUrl(baseUrl) {
  try {
    const h = new URL(String(baseUrl ?? '')).hostname.toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
  } catch { return true; }
}

/** Smart API-key prefix detector: identifies NVIDIA NIM (nvapi-*), Groq, Gemini, Claude, OpenRouter, xAI, Hugging Face, Perplexity, Fireworks, Cerebras, OpenAI. */
export function detectKeyProvider(rawKey) {
  const k = String(rawKey ?? '').trim();
  if (!k) return null;
  if (/^nvapi-/i.test(k)) return { kind: 'local', ...CLOUD_PRESETS.find((p) => p.id === 'nvidia') };
  if (/^gsk_/i.test(k)) return { kind: 'local', ...CLOUD_PRESETS.find((p) => p.id === 'groq') };
  if (/^tgp_/i.test(k)) return { kind: 'local', ...CLOUD_PRESETS.find((p) => p.id === 'together') };
  if (/^fw_/i.test(k)) return { kind: 'local', ...CLOUD_PRESETS.find((p) => p.id === 'fireworks') };
  if (/^csk-/i.test(k)) return { kind: 'local', ...CLOUD_PRESETS.find((p) => p.id === 'cerebras') };
  if (/^pplx-/i.test(k)) return { kind: 'local', ...CLOUD_PRESETS.find((p) => p.id === 'perplexity') };
  if (/^AIza[0-9A-Za-z_-]{10,}/.test(k)) return { kind: 'provider', provider: 'gemini', label: 'Google Gemini' };
  if (/^sk-ant-/i.test(k)) return { kind: 'provider', provider: 'anthropic', label: 'Anthropic Claude' };
  if (/^sk-or-/i.test(k)) return { kind: 'provider', provider: 'openrouter', label: 'OpenRouter' };
  if (/^xai-/i.test(k)) return { kind: 'provider', provider: 'xai', label: 'xAI Grok' };
  if (/^hf_/i.test(k)) return { kind: 'provider', provider: 'huggingface', label: 'Hugging Face' };
  if (/^sk-(?:proj-)?[0-9A-Za-z_-]{16,}/.test(k)) return { kind: 'provider', provider: 'openai', label: 'OpenAI' };
  return null;
}
// Requests are fitted to half the window, and the system prompt and tools alone are about 12.6k tokens.
export const MIN_CONTEXT = 32_768;

// The window gg-core gives a model of this size (room for the prompt on small windows).
export const withWindow = (info, contextWindow) => ({ ...info, contextWindow, maxOutputTokens: Math.max(512, Math.min(4096, Math.floor(contextWindow / 4))) });

/** Models Jarvis can run: screens out non-chat models (embeddings, rerankers, image-gen, audio, guardrails, bio)
 *  and detects thinking-capable reasoning models even on custom OpenAI-compatible cloud APIs (NVIDIA NIM, Groq, etc.). */
export const localModels = (probes, windows = new Map()) => probes.filter((p) => p.reachable).flatMap((p) => p.models
  .filter((m) => {
    if (nonChatReason(m.rawId, m.name)) return false;
    return p.endpoint?.custom && p.endpoint?.supportsImages ? true : m.supportsImages && m.supportsTools;
  })
  .map((m) => {
    const thinks = detectThinkingSupport(m);
    const norm = p.endpoint?.custom && p.endpoint?.supportsImages
      ? { ...m, supportsImages: true, supportsTools: true, supportsThinking: thinks, contextWindow: Math.max(m.contextWindow || 0, 131_072) }
      : { ...m, supportsThinking: thinks };
    const info = toModelInfo(norm, p.endpoint);
    return !norm.contextWindowKnown && windows.has(info.id) ? withWindow(info, windows.get(info.id)) : info;
  }));

/** Explain every model returned by a local/custom probe that was filtered out before runtime registration. */
export const rejectedLocalModels = (probe) => {
  if (!probe?.reachable || !Array.isArray(probe.models)) return [];
  const out = [];
  for (const m of probe.models) {
    const nc = nonChatReason(m.rawId, m.name);
    if (nc) { out.push({ id: `local/${probe.endpoint.id}/${m.rawId}`, rawId: m.rawId, name: m.name || m.rawId, category: 'non-chat', reason: nc }); continue; }
    if (!(probe.endpoint?.custom && probe.endpoint?.supportsImages)) {
      if (!m.supportsTools) { out.push({ id: `local/${probe.endpoint.id}/${m.rawId}`, rawId: m.rawId, name: m.name || m.rawId, category: 'no-tools', reason: 'Does not support tool calling' }); continue; }
      if (!m.supportsImages) { out.push({ id: `local/${probe.endpoint.id}/${m.rawId}`, rawId: m.rawId, name: m.name || m.rawId, category: 'no-vision', reason: 'Does not support vision / screenshots' }); continue; }
    }
  }
  return out;
};

const okServer = (s) => s && typeof s === 'object' && typeof s.id === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(s.id)
  && !BUILT_IN.some((b) => b.id === s.id) && typeof s.label === 'string' && typeof s.baseUrl === 'string';

/** Ollama, LM Studio, then the servers the user added (`config.localServers`: { id, label, baseUrl, images, defaultModel }). */
export const serverList = (saved) => [...BUILT_IN, ...(Array.isArray(saved) ? saved : []).filter(okServer).slice(0, MAX_SERVERS).map((s) => ({
  id: s.id, label: s.label, baseUrl: s.baseUrl, kind: 'custom', custom: true,
  // Off means "let the server say" (llama.cpp reports it), not "never".
  ...(s.images === true ? { supportsImages: true } : {}),
  ...(typeof s.defaultModel === 'string' && s.defaultModel.trim() ? { defaultModel: s.defaultModel.trim() } : {}),
}))];

/** The server a local model id runs on, from the list. */
export const serverFor = (servers, modelId) => servers.find((s) => s.id === parseLocalModelId(modelId ?? '')?.endpointId);

/** The address as Jarvis stores it: http(s), no key or query in it, and `/v1` when only the host was given. Else null. */
export function serverUrl(text) {
  let u;
  try { u = new URL(String(text ?? '').trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  const path = u.pathname.replace(/\/+$/, '');
  return `${u.origin}${path || '/v1'}`;
}

/** A new server for `config.localServers`, from the Add a server form. → { server } or { error } in the user's words. */
export function newServer(saved, { label, baseUrl, images } = {}) {
  const list = Array.isArray(saved) ? saved.filter(okServer) : [];
  const name = String(label ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!name) return { error: 'Give the server a name.' };
  const url = serverUrl(baseUrl);
  if (!url) return { error: 'That address doesn\'t look right. It should start with http:// or https://, like http://127.0.0.1:8080/v1' };
  if (list.length >= MAX_SERVERS) return { error: `You can add up to ${MAX_SERVERS} servers. Remove one first.` };
  if (list.some((s) => s.baseUrl === url)) return { error: 'That server is already on the list.' };
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'server';
  const taken = new Set([...BUILT_IN, ...list].map((s) => s.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return { server: { id, label: name, baseUrl: url, images: images === true } };
}

/** Add a new custom API or cleanly update an existing one matching baseUrl/id (never fails when updating an NVIDIA/custom key). */
export function upsertServer(saved, { label, baseUrl, images = true, defaultModel = '' } = {}) {
  const list = Array.isArray(saved) ? saved.filter(okServer) : [];
  const url = serverUrl(baseUrl);
  if (!url) return { error: 'That address doesn\'t look right. It should start with http:// or https://, like https://integrate.api.nvidia.com/v1' };
  const name = String(label ?? '').trim().replace(/\s+/g, ' ').slice(0, 40) || new URL(url).hostname;
  const dm = String(defaultModel ?? '').trim().slice(0, 140);
  const existing = list.find((s) => s.baseUrl === url || s.id === name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''));
  if (existing) {
    const updated = { ...existing, label: name, baseUrl: url, images: images !== false, ...(dm ? { defaultModel: dm } : {}) };
    return { server: updated, updated: true, list: list.map((s) => (s.id === existing.id ? updated : s)) };
  }
  const made = newServer(list, { label: name, baseUrl: url, images: images !== false });
  if (made.error) return made;
  const srv = { ...made.server, ...(dm ? { defaultModel: dm } : {}) };
  return { server: srv, updated: false, list: [...list, srv] };
}

/** The key saved for a server, if it has a real one. */
export async function storedKey(auth, id) {
  const token = (await auth.getCredentials(localAuthStorageKey(id)).catch(() => null))?.accessToken;
  return token && token !== LOCAL_API_KEY_PLACEHOLDER ? token : undefined;
}

const onServer = (id) => (m) => m.provider === 'local' && parseLocalModelId(m.id)?.endpointId === id;

/** Takes a server's models out of the Model menu (after it's removed). */
export const forgetLocal = (id) => clearRuntimeModels(onServer(id));

/**
 * Asks one server what it serves and registers its usable models, leaving other servers' alone. `save`: also store
 * its `local:<id>` credential, with `apiKey` (only when it answered). → { ok, reason, models, all } where `all`
 * counts every chat model, usable or not.
 */
export async function connectLocal(auth, server, { save = false, apiKey, windows, probe = probeEndpoint } = {}) {
  const key = apiKey || await storedKey(auth, server.id);
  const timeoutMs = isLoopbackUrl(server.baseUrl) ? 1500 : 12000;
  const p = await probe(key ? { ...server, apiKey: key } : server, { timeoutMs });
  const rejected = /rejected|401|403|unauthorized|invalid.*key/i.test(p.reason ?? '');
  if (!p.reachable && rejected) return { ok: false, reason: p.reason ?? 'rejected the API key', models: [], all: 0 };

  let models = p.reachable ? localModels([p], windows) : [];
  const preset = CLOUD_PRESETS.find((x) => x.baseUrl === server.baseUrl || x.id === server.id);
  // For custom cloud APIs (AIMLAPI, NVIDIA NIM, Sarvam AI, etc.), directly query /models as well
  // so every single available chat model on the user's API key is extracted even if probeEndpoint missed them.
  if (probe === probeEndpoint && server.custom && (p.reachable || (key && !isLoopbackUrl(server.baseUrl)))) {
    const extra = await fetchOpenAICompatModels(server.baseUrl, key).catch(() => []);
    const seenIds = new Set(models.map((m) => m.id));
    const TEXT_ONLY_RE = /(?:^|\/)(?:llama-3\.[013]|deepseek-(?:chat|reasoner|r1)|sarvam-|sonar(?:-|$)|qwen2\.5-coder|codellama|starcoder|mixtral|phi-3(?:\b|-mini))/i;
    for (const em of extra) {
      if (!em.isChat) continue;
      const fullId = `local/${server.id}/${em.rawId}`;
      if (seenIds.has(fullId)) continue;
      seenIds.add(fullId);
      models.push(toModelInfo({
        endpointId: server.id,
        rawId: em.rawId,
        name: em.name || em.rawId,
        contextWindow: Math.max(em.contextWindow || 0, 131_072),
        contextWindowKnown: true,
        supportsImages: !TEXT_ONLY_RE.test(em.rawId),
        supportsTools: true,
        supportsThinking: em.supportsThinking,
      }, server));
    }
  }
  // If a custom/cloud API provides a manual defaultModel (or is a known cloud preset whose /models endpoint was empty/blocked),
  // register the model directly so ANY OpenAI-compatible API key (NVIDIA NIM, AIMLAPI, Sarvam AI, Perplexity, Azure, custom proxy) works seamlessly!
  const manualIds = [];
  if (server.defaultModel && !models.some((m) => m.id === `local/${server.id}/${server.defaultModel}`)) manualIds.push(server.defaultModel);
  if (!models.length && !manualIds.length && server.custom && (p.reachable || (key && !isLoopbackUrl(server.baseUrl))) && preset?.fallbackModels?.length) {
    manualIds.push(...preset.fallbackModels);
  }
  if (manualIds.length) {
    const TEXT_ONLY_MANUAL_RE = /(?:^|\/)(?:llama-3\.[013]|deepseek-(?:chat|reasoner|r1)|sarvam-|sonar(?:-|$)|qwen2\.5-coder)/i;
    const manualModels = manualIds.map((rawId) => toModelInfo({
      endpointId: server.id, rawId, contextWindow: 131_072, contextWindowKnown: true,
      supportsImages: !TEXT_ONLY_MANUAL_RE.test(rawId), supportsTools: true, supportsThinking: detectThinkingSupport({ rawId }),
    }, server));
    models.unshift(...manualModels);
  }
  if (!p.reachable && !models.length) return { ok: false, reason: p.reason ?? 'not running', models: [], all: 0, rejected: [] };
  clearRuntimeModels(onServer(server.id));
  registerRuntimeModels(models);
  if (save) await auth.setLocalEndpoint(server.id, server.baseUrl, key);
  return { ok: true, models, all: Math.max(p.models?.length ?? 0, models.length), rejected: rejectedLocalModels(p) };
}

/** Refreshes every connected server at once; the models of servers not connected leave the menu. → Map id → result. */
export async function syncLocal(auth, servers, { windows, probe } = {}) {
  const on = [];
  for (const s of servers) if (await auth.hasCredentials(localAuthStorageKey(s.id)).catch(() => false)) on.push(s);
  clearRuntimeModels((m) => m.provider === 'local' && !on.some((s) => onServer(s.id)(m)));
  const results = await Promise.all(on.map((s) => connectLocal(auth, s, { windows, probe }).catch(() => ({ ok: false, models: [], all: 0 }))));
  return new Map(on.map((s, i) => [s.id, results[i]]));
}

/** What to say when a server is connected but none of its models can be used. `short`: one line, for its row. */
export function noModelsNote(server, all, short = false) {
  if (short) return server.id === 'ollama' ? 'None can see images. Try: ollama pull qwen3-vl:8b'
    : server.id === 'lmstudio' ? 'None can see images. Get Qwen3-VL 8B in LM Studio.'
    : all ? 'None marked as seeing images. Re-add to change.' : 'No models served.';
  if (server.id === 'ollama') return "None of Ollama's models can see images. Get one with: ollama pull qwen3-vl:8b";
  if (server.id === 'lmstudio') return all ? 'None of the models in LM Studio can see images. Download a vision model in LM Studio (Qwen3-VL 8B is a good start).' : 'LM Studio has no models yet. Download a vision model in LM Studio (Qwen3-VL 8B is a good start).';
  return all ? `${server.label} didn't say its models can see images. If they can, remove it and add it again with "Its models can see images" on.` : `${server.label} isn't serving any models.`;
}

/** Why a server that's connected isn't answering, in plain words. */
export const downNote = (server, reason) => (/rejected the API key/.test(reason ?? '')
  ? `${server.label} rejected the key. Remove it and add it again with the right key.`
  : `${server.label} isn't running${server.custom ? ` at ${server.baseUrl}` : ''}.`);

/** What to tell the user when a server serves too small a context, else ''. */
// Lite mode (#73) sends far less each time, so half the memory is enough.
export const LITE_MIN_CONTEXT = 16_384;
export const contextNote = (window, server = OLLAMA, lite = false) => {
  const min = lite ? LITE_MIN_CONTEXT : MIN_CONTEXT, need = `${min / 1024}k`;
  if (!window || window >= min) return '';
  const k = Math.round(window / 1024);
  if (server.id === 'ollama') return `Ollama gives this model only ${k}k tokens of memory, too little for me to work well. In Ollama's settings, set Context length to ${need} or more (or start it with OLLAMA_CONTEXT_LENGTH=${min}), then pick the model again.`;
  if (server.id === 'lmstudio') return `LM Studio gives this model only ${k}k tokens of memory (or hasn't loaded it yet), too little for me to work well. In LM Studio, load it with Context Length set to ${need} or more, then pick the model again.`;
  return `${server.label} says this model has only ${k}k tokens of memory (or didn't say), too little for me to work well. Start it with a context of ${need} or more, then pick the model again.`;
};
// A model's size from its name ("qwen3.5:9b", "gemma-4-e4b-it", "llama-3.2-3B-instruct"), in billions; null when the
// name doesn't say. Small (9B or less) is when Lite mode is suggested.
export const modelBillions = (id) => {
  const m = /(?:^|[^a-z0-9.])e?(\d+(?:\.\d+)?)b(?![a-z0-9])/i.exec(String(id ?? ''));
  return m ? Number(m[1]) : null;
};
export const isSmallModel = (id) => { const b = modelBillions(id); return b != null && b <= 9; };
