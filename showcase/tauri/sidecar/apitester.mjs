// Live API key tester & full-model discovery across Gemini, AIMLAPI, NVIDIA NIM,
// Sarvam AI, OpenAI, Anthropic, OpenRouter, xAI, Groq, and any OpenAI-compatible API.
import { CLOUD_PRESETS, detectKeyProvider, serverUrl } from './local.mjs';
import { detectThinkingSupport, nonChatReason } from './modelcompat.mjs';

const BUILTIN_URLS = {
  openai: { label: 'OpenAI', url: 'https://api.openai.com/v1/models', style: 'bearer' },
  anthropic: { label: 'Anthropic Claude', url: 'https://api.anthropic.com/v1/models', style: 'anthropic' },
  gemini: { label: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/models', style: 'gemini' },
  openrouter: { label: 'OpenRouter', url: 'https://openrouter.ai/api/v1/models', style: 'bearer' },
  xai: { label: 'xAI Grok', url: 'https://api.x.ai/v1/models', style: 'bearer' },
  huggingface: { label: 'Hugging Face', url: 'https://router.huggingface.co/v1/models', style: 'bearer' },
  deepseek: { label: 'DeepSeek', url: 'https://api.deepseek.com/v1/models', style: 'bearer' },
  moonshot: { label: 'Moonshot Kimi', url: 'https://api.moonshot.ai/v1/models', style: 'bearer' },
  glm: { label: 'Zhipu GLM', url: 'https://open.bigmodel.cn/api/paas/v4/models', style: 'bearer' },
};

function parseModelList(body) {
  if (!body) return [];
  const raw = Array.isArray(body) ? body
    : Array.isArray(body.data) ? body.data
      : Array.isArray(body.models) ? body.models
        : [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (!item) continue;
    const rawId = typeof item === 'string' ? item : String(item.id ?? item.name ?? '').trim();
    if (!rawId) continue;
    const cleanId = rawId.replace(/^models\//, '');
    if (seen.has(cleanId)) continue;
    seen.add(cleanId);
    const name = typeof item === 'object' ? String(item.displayName ?? item.name ?? cleanId).replace(/^models\//, '') : cleanId;
    const methods = Array.isArray(item?.supportedGenerationMethods) ? item.supportedGenerationMethods : null;
    const isGenerate = !methods || methods.includes('generateContent');
    const ctx = Number(item?.context_length ?? item?.context_window ?? item?.inputTokenLimit ?? 0) || 131_072;
    const maxOut = Number(item?.max_output_tokens ?? item?.outputTokenLimit ?? 0) || 8_192;
    out.push({
      id: cleanId,
      rawId: cleanId,
      name,
      contextWindow: ctx,
      maxOutputTokens: maxOut,
      isGenerate,
      isChat: isGenerate && !nonChatReason(cleanId, name),
      supportsThinking: detectThinkingSupport({ id: cleanId, rawId: cleanId, name }),
    });
  }
  return out;
}

/**
 * Probes any API key + provider/Base URL live and reports validity, latency, and all discovered models.
 */
export async function testApiKey({ provider = 'auto', key = '', baseUrl = '', label = '', fetchFn = globalThis.fetch, timeoutMs = 12_000 } = {}) {
  const cleanKey = String(key ?? '').trim();
  const cleanUrl = String(baseUrl ?? '').trim();
  let targetProvider = String(provider || 'auto').trim().toLowerCase();
  let targetUrl = '';
  let style = 'bearer';
  let providerLabel = String(label ?? '').trim();

  const preset = CLOUD_PRESETS.find((p) => p.id === targetProvider || (cleanUrl && p.baseUrl === serverUrl(cleanUrl)));
  if (preset) {
    targetUrl = `${(serverUrl(cleanUrl) || preset.baseUrl).replace(/\/+$/, '')}/models`;
    providerLabel = providerLabel || preset.label;
    targetProvider = preset.id;
  } else if (cleanUrl) {
    const norm = serverUrl(cleanUrl);
    if (!norm) {
      return { ok: false, status: 0, ms: 0, provider: targetProvider, providerLabel: providerLabel || 'Custom API', totalModels: 0, chatModels: 0, models: [], sample: [], message: 'Invalid Base URL — must start with http:// or https://' };
    }
    targetUrl = /\/models$/i.test(norm) ? norm : `${norm}/models`;
    providerLabel = providerLabel || new URL(norm).hostname;
  } else {
    if (targetProvider === 'auto' && cleanKey) {
      const hit = detectKeyProvider(cleanKey);
      if (hit?.kind === 'provider') targetProvider = hit.provider;
      else if (hit?.kind === 'local') {
        targetProvider = hit.id;
        targetUrl = `${hit.baseUrl.replace(/\/+$/, '')}/models`;
        providerLabel = providerLabel || hit.label;
      }
    }
    if (!targetUrl && BUILTIN_URLS[targetProvider]) {
      const b = BUILTIN_URLS[targetProvider];
      targetUrl = b.url;
      style = b.style;
      providerLabel = providerLabel || b.label;
    }
  }

  if (!targetUrl) {
    return {
      ok: false, status: 0, ms: 0, provider: targetProvider, providerLabel: providerLabel || 'API',
      totalModels: 0, chatModels: 0, models: [], sample: [],
      message: 'Pick a provider preset or enter a Base URL before testing this key.',
    };
  }
  if (!cleanKey && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(targetUrl)) {
    return {
      ok: false, status: 0, ms: 0, provider: targetProvider, providerLabel,
      totalModels: 0, chatModels: 0, models: [], sample: [],
      message: `Paste your ${providerLabel} API key first to test it.`,
    };
  }

  const headers = { Accept: 'application/json' };
  let fetchUrl = targetUrl;
  if (style === 'gemini') {
    const sep = fetchUrl.includes('?') ? '&' : '?';
    fetchUrl = `${fetchUrl}${sep}key=${encodeURIComponent(cleanKey)}&pageSize=100`;
  } else if (style === 'anthropic') {
    headers['x-api-key'] = cleanKey;
    headers['anthropic-version'] = '2023-06-01';
  } else if (cleanKey) {
    headers.Authorization = `Bearer ${cleanKey}`;
  }

  const t0 = Date.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetchFn(fetchUrl, { method: 'GET', headers, signal: ac.signal });
    const ms = Date.now() - t0;
    const text = await res.text().catch(() => '');
    let body = null;
    try { body = JSON.parse(text); } catch {}

    if (res.status === 401 || res.status === 403) {
      const apiErr = body?.error?.message || body?.message || '';
      return {
        ok: false, status: res.status, ms, provider: targetProvider, providerLabel,
        totalModels: 0, chatModels: 0, models: [], sample: [],
        message: `${providerLabel} rejected this API key (HTTP ${res.status})${apiErr ? `: ${String(apiErr).slice(0, 120)}` : ''}.`,
      };
    }
    if (!res.ok) {
      const apiErr = body?.error?.message || body?.message || '';
      return {
        ok: false, status: res.status, ms, provider: targetProvider, providerLabel,
        totalModels: 0, chatModels: 0, models: [], sample: [],
        message: `${providerLabel} returned HTTP ${res.status}${apiErr ? `: ${String(apiErr).slice(0, 120)}` : ''}.`,
      };
    }

    const models = parseModelList(body);
    const chatModels = models.filter((m) => m.isChat);
    const sample = (chatModels.length ? chatModels : models).slice(0, 6).map((m) => m.id);
    return {
      ok: true,
      status: res.status,
      ms,
      provider: targetProvider,
      providerLabel,
      totalModels: models.length,
      chatModels: chatModels.length,
      models,
      sample,
      message: models.length
        ? `${providerLabel} key is valid (${ms} ms) — found ${models.length} models (${chatModels.length} chat-ready).`
        : `${providerLabel} key responded OK (${ms} ms), but returned 0 models from /models. You can enter a Model ID manually.`,
    };
  } catch (e) {
    const ms = Date.now() - t0;
    const why = e?.name === 'AbortError' ? `timed out after ${Math.round(timeoutMs / 1000)}s` : String(e?.message || e).slice(0, 120);
    return {
      ok: false, status: 0, ms, provider: targetProvider, providerLabel,
      totalModels: 0, chatModels: 0, models: [], sample: [],
      message: `Could not reach ${providerLabel}: ${why}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches ALL live models available on a user's Google Gemini API key so Catalaize is not
 * restricted to gg-core's small hardcoded Gemini list.
 */
export async function discoverGeminiModels(apiKey, { fetchFn = globalThis.fetch, authStorageKeys = ['gemini-api'], timeoutMs = 12_000 } = {}) {
  const key = String(apiKey ?? '').trim();
  if (!key) return [];
  const all = [];
  let pageToken = '';
  for (let page = 0; page < 3; page++) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}&pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetchFn(url, { headers: { Accept: 'application/json' }, signal: ac.signal });
      if (!res.ok) break;
      const body = await res.json().catch(() => null);
      if (!body || !Array.isArray(body.models)) break;
      for (const m of body.models) {
        const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        if (!methods.includes('generateContent')) continue;
        const id = String(m.name || '').replace(/^models\//, '').trim();
        if (!id || nonChatReason(id, m.displayName)) continue;
        const name = String(m.displayName || id).trim();
        const thinks = detectThinkingSupport({ id, name }) || /gemini-2\.5|gemini-3|thinking/i.test(id);
        const isGemma = /^gemma-/i.test(id);
        all.push({
          id,
          name,
          provider: 'gemini',
          contextWindow: Number(m.inputTokenLimit) || 1_048_576,
          maxOutputTokens: Number(m.outputTokenLimit) || 8_192,
          supportsThinking: thinks,
          supportsImages: !isGemma || /gemma-3/i.test(id),
          supportsVideo: !isGemma,
          supportsTools: !isGemma,
          costTier: /pro/i.test(id) ? 'medium' : 'low',
          maxThinkingLevel: thinks ? 'high' : 'low',
          authStorageKeys,
        });
      }
      pageToken = body.nextPageToken || '';
      if (!pageToken) break;
    } catch {
      break;
    } finally {
      clearTimeout(timer);
    }
  }
  return all;
}

/**
 * Fetches ALL models directly from any OpenAI-compatible endpoint (AIMLAPI, NVIDIA NIM, Sarvam AI, etc.)
 * as a robust fallback/supplement to gg-core's probeEndpoint, ensuring no available models are missed.
 */
export async function fetchOpenAICompatModels(baseUrl, apiKey, { fetchFn = globalThis.fetch, timeoutMs = 12_000 } = {}) {
  const norm = serverUrl(baseUrl);
  if (!norm) return [];
  const url = /\/models$/i.test(norm) ? norm : `${norm}/models`;
  const headers = { Accept: 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { headers, signal: ac.signal });
    if (!res.ok) return [];
    const body = await res.json().catch(() => null);
    return parseModelList(body);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
