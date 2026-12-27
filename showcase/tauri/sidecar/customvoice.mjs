// Custom Voice / Speaking APIs: lets the user add and remove any OpenAI-compatible TTS / Live Speech API
// (OpenAI /v1/audio/speech, Groq, Together, ElevenLabs proxy, Kokoro-FastAPI, Speaches, LocalAI, etc.)
// with their own API key, endpoint URL, model, and voice selection. Keys are stored via secrets.mjs, never in config.

export const MAX_CUSTOM_VOICE_APIS = 12;
export const CUSTOM_VOICE_RATE = 24000;

export const customVoiceSecretKey = (id) => `custom-voice-${String(id ?? '').replace(/[^a-z0-9-]/gi, '')}`;

const okEntry = (x) => x && typeof x === 'object'
  && typeof x.id === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(x.id)
  && typeof x.label === 'string' && typeof x.baseUrl === 'string';

export function customVoiceUrl(text) {
  let u;
  try { u = new URL(String(text ?? '').trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  return u.toString().replace(/\/+$/, '');
}

/** Resolves a TTS speech endpoint from a base URL or full `/audio/speech` URL. */
export function speechEndpoint(baseUrl) {
  const clean = String(baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (/\/audio\/speech$/i.test(clean) || /\/tts$/i.test(clean)) return clean;
  if (/\/v1$/i.test(clean)) return `${clean}/audio/speech`;
  return `${clean}/v1/audio/speech`;
}

export function customVoiceList(saved) {
  return (Array.isArray(saved) ? saved : []).filter(okEntry).slice(0, MAX_CUSTOM_VOICE_APIS).map((x) => ({
    id: x.id,
    label: x.label,
    baseUrl: x.baseUrl,
    model: typeof x.model === 'string' && x.model.trim() ? x.model.trim() : 'tts-1',
    voice: typeof x.voice === 'string' && x.voice.trim() ? x.voice.trim() : 'alloy',
    voices: Array.isArray(x.voices) ? x.voices.filter((v) => typeof v === 'string' && v.trim()).slice(0, 40) : [],
    sttUrl: typeof x.sttUrl === 'string' ? x.sttUrl : '',
  }));
}

export function newCustomVoiceApi(saved, { label, baseUrl, model, voice, voices, sttUrl } = {}) {
  const list = customVoiceList(saved);
  const name = String(label ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!name) return { error: 'Give this voice API a name.' };
  const url = customVoiceUrl(baseUrl);
  if (!url) return { error: 'Enter a valid http:// or https:// endpoint URL.' };
  if (list.length >= MAX_CUSTOM_VOICE_APIS) return { error: `You can add up to ${MAX_CUSTOM_VOICE_APIS} custom voice APIs. Remove one first.` };
  if (list.some((x) => x.baseUrl === url && x.label.toLowerCase() === name.toLowerCase())) return { error: 'That voice API is already saved.' };
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'voice-api';
  const taken = new Set(list.map((x) => x.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  const cleanVoices = (typeof voices === 'string' ? voices.split(',') : Array.isArray(voices) ? voices : [])
    .map((v) => String(v ?? '').trim()).filter(Boolean).slice(0, 40);
  const cleanStt = sttUrl ? customVoiceUrl(sttUrl) : '';
  if (sttUrl && !cleanStt) return { error: 'The optional live/STT URL must start with http:// or https://.' };
  const pickVoice = String(voice ?? '').trim() || cleanVoices[0] || 'alloy';
  if (pickVoice && !cleanVoices.includes(pickVoice)) cleanVoices.unshift(pickVoice);
  return {
    api: {
      id,
      label: name,
      baseUrl: url,
      model: String(model ?? '').trim().slice(0, 80) || 'tts-1',
      voice: pickVoice.slice(0, 80),
      voices: cleanVoices,
      ...(cleanStt ? { sttUrl: cleanStt } : {}),
    },
  };
}

/** Strips RIFF/WAVE header if the endpoint returned WAV instead of raw PCM, returning { pcm, rate }. */
export function decodeAudioBytes(buf, fallbackRate = CUSTOM_VOICE_RATE) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  if (buf.length >= 44 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
    let offset = 12, rate = fallbackRate, channels = 1;
    while (offset + 8 <= buf.length) {
      const id = buf.toString('ascii', offset, offset + 4);
      const size = buf.readUInt32LE(offset + 4);
      if (id === 'fmt ' && offset + 24 <= buf.length) {
        channels = buf.readUInt16LE(offset + 10) || 1;
        rate = buf.readUInt32LE(offset + 12) || fallbackRate;
      } else if (id === 'data') {
        const raw = buf.subarray(offset + 8, Math.min(buf.length, offset + 8 + size));
        return { pcm: channels === 2 ? stereoToMono(raw) : raw, rate };
      }
      offset += 8 + size + (size & 1);
    }
  }
  return { pcm: buf, rate: fallbackRate };
}

function stereoToMono(buf) {
  const frames = Math.floor(buf.length / 4);
  const out = Buffer.allocUnsafe(frames * 2);
  for (let i = 0; i < frames; i++) {
    const l = buf.readInt16LE(i * 4), r = buf.readInt16LE(i * 4 + 2);
    out.writeInt16LE((l + r) >> 1, i * 2);
  }
  return out;
}

const stripCues = (s) => String(s ?? '').replace(/\[[^\]]*\]\s*/g, '').replace(/\s+/g, ' ').trim();

/**
 * Streaming OpenAI-compatible custom TTS client matching FishVoice/GeminiVoice/StudioVoice lifecycle.
 * Sends each sentence to POST <baseUrl>/v1/audio/speech (or exact URL) with response_format: 'pcm' (or wav fallback).
 */
export class CustomVoice {
  constructor({ api, key = '', voice, model, onAudio = () => {}, onEnd = () => {}, onError = () => {}, fetchImpl = fetch } = {}) {
    this.api = api;
    this.key = key || '';
    this.voice = voice || api?.voice || 'alloy';
    this.model = model || api?.model || 'tts-1';
    this.onAudio = onAudio;
    this.onEnd = onEnd;
    this.onError = onError;
    this.fetch = fetchImpl;
    this.queue = [];
    this.ended = false;
    this.aborted = false;
    this.running = false;
    this.heard = false;
    this.ctl = null;
  }

  open() { return this; }

  say(sentence) {
    if (this.aborted || this.ended) return;
    const text = stripCues(sentence);
    if (!text) return;
    this.queue.push(text);
    this._pump();
  }

  end() {
    if (this.aborted || this.ended) return;
    this.ended = true;
    this._pump();
  }

  abort() {
    if (this.aborted) return;
    this.aborted = true;
    this.queue.length = 0;
    try { this.ctl?.abort(); } catch {}
  }

  async _pump() {
    if (this.running || this.aborted) return;
    this.running = true;
    try {
      while (!this.aborted && this.queue.length) {
        const text = this.queue.shift();
        await this._speakOne(text);
      }
      if (!this.aborted && this.ended) this.onEnd();
    } catch (err) {
      if (!this.aborted) {
        this.aborted = true;
        this.onError(Object.assign(err instanceof Error ? err : new Error(String(err)), { heard: this.heard }));
      }
    } finally {
      this.running = false;
    }
  }

  async _speakOne(text) {
    const endpoint = speechEndpoint(this.api?.baseUrl);
    if (!endpoint) throw new Error('Custom voice API has no endpoint URL.');
    this.ctl = new AbortController();
    const headers = { 'Content-Type': 'application/json' };
    if (this.key) headers.Authorization = `Bearer ${this.key}`;
    const res = await this.fetch(endpoint, {
      method: 'POST',
      headers,
      signal: this.ctl.signal,
      body: JSON.stringify({
        model: this.model,
        voice: this.voice,
        input: text,
        response_format: 'pcm',
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      const reason = res.status === 401 || res.status === 403 ? 'key' : 'error';
      throw Object.assign(new Error(`${this.api?.label || 'Custom voice'}: HTTP ${res.status}${detail ? ` (${detail.slice(0, 120)})` : ''}`), { status: res.status, reason });
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    if (this.aborted || !bytes.length) return;
    const { pcm, rate } = decodeAudioBytes(bytes, CUSTOM_VOICE_RATE);
    if (!pcm.length) return;
    this.heard = true;
    this.onAudio(pcm, rate);
  }
}
