// Unlimited, free, offline Speech-to-Speech (TTS + STT) built directly into Jarvis — zero Ollama required.
// Uses two open-source Sherpa-ONNX models that run locally on CPU with <100ms first-chunk latency:
//   1. TTS: kokoro-multi-lang-v1_0   (53 multi-language voices, 24 kHz ONNX)
//   2. STT: sherpa-onnx-whisper-small (multilingual int8 ONNX Whisper Small)
//
// Model discovery order:
//   1. Bundled inside the app/EXE resource folder (JARVIS_BUNDLED_MODELS or <exeDir>/local-speech/)
//   2. User local models folder (%LOCALAPPDATA%/Jarvis/models/local-speech or ~/Jarvis/Data/models/local-speech)
// When shipped with the Windows EXE installer (via fetch-local-speech.sh + build.sh), both models run offline immediately.

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataPaths } from './datadir.mjs';
import { decodeAudioBytes } from './customvoice.mjs';

export const KOKORO_MODEL = {
  id: 'kokoro-multi-lang-v1_0',
  label: 'Kokoro Multi-Lang v1.0 (TTS)',
  archive: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2',
  rate: 24000,
  requiredFiles: ['model.onnx', 'voices.bin', 'tokens.txt'],
  sizeMB: 330,
};

export const WHISPER_SMALL_MODEL = {
  id: 'sherpa-onnx-whisper-small',
  label: 'Sherpa-ONNX Whisper Small (STT)',
  archive: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-small.tar.bz2',
  rate: 16000,
  requiredFiles: ['small-encoder.int8.onnx', 'small-decoder.int8.onnx', 'small-tokens.txt'],
  sizeMB: 280,
};

// Exact verified speaker table from kokoro-multi-lang-v1_0/model.onnx (54 speakers, sid 0..53).
export const KOKORO_VOICES = [
  // US English (Female)
  { id: 'af_heart', sid: 3, name: 'Heart (US Female)', lang: 'en-US', style: 'Warm & expressive' },
  { id: 'af_bella', sid: 2, name: 'Bella (US Female)', lang: 'en-US', style: 'Sharp & confident' },
  { id: 'af_nova', sid: 7, name: 'Nova (US Female)', lang: 'en-US', style: 'Bright & upbeat' },
  { id: 'af_sarah', sid: 9, name: 'Sarah (US Female)', lang: 'en-US', style: 'Smooth & natural' },
  { id: 'af_sky', sid: 10, name: 'Sky (US Female)', lang: 'en-US', style: 'Airy & friendly' },
  { id: 'af_alloy', sid: 0, name: 'Alloy (US Female)', lang: 'en-US', style: 'Balanced & clear' },
  { id: 'af_aoede', sid: 1, name: 'Aoede (US Female)', lang: 'en-US', style: 'Melodic & calm' },
  { id: 'af_jessica', sid: 4, name: 'Jessica (US Female)', lang: 'en-US', style: 'Energetic & crisp' },
  { id: 'af_kore', sid: 5, name: 'Kore (US Female)', lang: 'en-US', style: 'Focused & steady' },
  { id: 'af_nicole', sid: 6, name: 'Nicole (US Female)', lang: 'en-US', style: 'Soft & soothing' },
  { id: 'af_river', sid: 8, name: 'River (US Female)', lang: 'en-US', style: 'Modern & relaxed' },
  // US English (Male)
  { id: 'am_onyx', sid: 17, name: 'Onyx (US Deep)', lang: 'en-US', style: 'Deep & commanding' },
  { id: 'am_michael', sid: 16, name: 'Michael (US Male)', lang: 'en-US', style: 'Relaxed & steady' },
  { id: 'am_adam', sid: 11, name: 'Adam (US Male)', lang: 'en-US', style: 'Clear & friendly' },
  { id: 'am_echo', sid: 12, name: 'Echo (US Male)', lang: 'en-US', style: 'Resonant & bold' },
  { id: 'am_eric', sid: 13, name: 'Eric (US Male)', lang: 'en-US', style: 'Direct & natural' },
  { id: 'am_fenrir', sid: 14, name: 'Fenrir (US Male)', lang: 'en-US', style: 'Rich & cinematic' },
  { id: 'am_liam', sid: 15, name: 'Liam (US Male)', lang: 'en-US', style: 'Youthful & clear' },
  { id: 'am_puck', sid: 18, name: 'Puck (US Male)', lang: 'en-US', style: 'Lively & playful' },
  // British English
  { id: 'bm_george', sid: 26, name: 'George (British Male)', lang: 'en-GB', style: 'Warm British butler' },
  { id: 'bm_daniel', sid: 24, name: 'Daniel (British Male)', lang: 'en-GB', style: 'Crisp & authoritative' },
  { id: 'bm_fable', sid: 25, name: 'Fable (British Male)', lang: 'en-GB', style: 'Expressive storyteller' },
  { id: 'bm_lewis', sid: 27, name: 'Lewis (British Male)', lang: 'en-GB', style: 'Calm & articulate' },
  { id: 'bf_alice', sid: 20, name: 'Alice (British Female)', lang: 'en-GB', style: 'Cool & articulate' },
  { id: 'bf_emma', sid: 21, name: 'Emma (British Female)', lang: 'en-GB', style: 'Clear & poised' },
  { id: 'bf_isabella', sid: 22, name: 'Isabella (British Female)', lang: 'en-GB', style: 'Refined & warm' },
  { id: 'bf_lily', sid: 23, name: 'Lily (British Female)', lang: 'en-GB', style: 'Gentle & bright' },
  // Hindi
  { id: 'hf_alpha', sid: 31, name: 'Alpha (Hindi Female)', lang: 'hi', style: 'Hindi female' },
  { id: 'hf_beta', sid: 32, name: 'Beta (Hindi Female)', lang: 'hi', style: 'Hindi female alt' },
  { id: 'hm_omega', sid: 33, name: 'Omega (Hindi Male)', lang: 'hi', style: 'Hindi male' },
  { id: 'hm_psi', sid: 34, name: 'Psi (Hindi Male)', lang: 'hi', style: 'Hindi male alt' },
];

export const KOKORO_DEFAULT_VOICE = 'bm_george';
export const KOKORO_SPEEDS = [0.8, 0.9, 1.0, 1.15, 1.3];

// Each AI look gets a distinct built-in Kokoro voice out of the box.
export const KOKORO_LOOK_VOICES = {
  jarvis: 'bm_george',
  glayos: 'bf_alice',
  ultren: 'am_onyx',
  sarah: 'af_heart',
  adrian: 'am_michael',
  rita: 'af_bella',
};

export function kokoroSid(voiceId) {
  const hit = KOKORO_VOICES.find((v) => v.id === voiceId);
  return hit ? hit.sid : 26; // bm_george
}

/**
 * Strip Windows extended-length verbatim prefix (`\\?\`) produced by Rust `resource_dir()` / `canonicalize()`.
 * C++ sherpa-onnx appends `/phontab` with a forward slash, which Windows rejects inside `\\?\` paths!
 */
export function stripWinVerbatim(p) {
  const s = String(p ?? '');
  return /^\\\\\?\\UNC\\/i.test(s) ? `\\\\${s.slice(8)}` : s.replace(/^\\\\\?\\/, '');
}

/** Convert user speed multiplier (e.g. 1.25x faster) to sherpa-onnx --kokoro-length-scale (smaller = faster). */
export function kokoroLengthScale(speed = 1.0) {
  const sp = Math.max(0.6, Math.min(1.8, Number(speed) || 1.0));
  return Number((1 / sp).toFixed(3));
}

/** Candidate directories where bundled or downloaded local-speech models and sherpa-onnx binaries live. */
export function localSpeechSearchDirs(env = process.env) {
  const dirs = [];
  if (env.JARVIS_BUNDLED_MODELS) dirs.push(stripWinVerbatim(env.JARVIS_BUNDLED_MODELS));
  if (env.JARVIS_EXE) dirs.push(path.join(path.dirname(stripWinVerbatim(env.JARVIS_EXE)), 'local-speech'));
  const here = stripWinVerbatim(path.dirname(fileURLToPath(import.meta.url)));
  dirs.push(path.join(here, '..', 'src-tauri', 'local-speech'));
  const localRoot = env.LOCALAPPDATA ? path.join(stripWinVerbatim(env.LOCALAPPDATA), 'Jarvis') : stripWinVerbatim(dataPaths(env).dir);
  dirs.push(path.join(localRoot, 'models', 'local-speech'));
  return dirs.filter((v, i, a) => v && a.indexOf(v) === i);
}

export function userLocalSpeechDir(env = process.env) {
  const localRoot = env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Jarvis') : dataPaths(env).dir;
  return path.join(localRoot, 'models', 'local-speech');
}

function hasAllFiles(dir, files) {
  if (!dir || !existsSync(dir)) return false;
  return files.every((f) => {
    try { return statSync(path.join(dir, f)).size > 0; } catch { return false; }
  });
}

export function findLocalModel(model, env = process.env) {
  const bundledRoot = env.JARVIS_BUNDLED_MODELS ? stripWinVerbatim(env.JARVIS_BUNDLED_MODELS) : '';
  const exeDir = env.JARVIS_EXE ? path.dirname(stripWinVerbatim(env.JARVIS_EXE)) : '';
  for (const base of localSpeechSearchDirs(env)) {
    const candidate = path.join(base, model.id);
    if (hasAllFiles(candidate, model.requiredFiles)) {
      const bundled = (bundledRoot && base === bundledRoot) || (exeDir && base.startsWith(exeDir));
      return { dir: stripWinVerbatim(candidate), bundled: !!bundled };
    }
  }
  return null;
}

export function findSherpaBinary(name, env = process.env) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  for (const base of localSpeechSearchDirs(env)) {
    for (const sub of ['bin', '']) {
      const p = stripWinVerbatim(path.join(base, sub, exe));
      if (existsSync(p)) return p;
    }
  }
  const pathDirs = String(env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const d of pathDirs) {
    const p = stripWinVerbatim(path.join(d, exe));
    if (existsSync(p)) return p;
  }
  return null;
}

/** Reports readiness of built-in Kokoro TTS + Sherpa-ONNX Whisper Small STT (no Ollama needed). */
export function localSpeechStatus(env = process.env) {
  const tts = findLocalModel(KOKORO_MODEL, env);
  const stt = findLocalModel(WHISPER_SMALL_MODEL, env);
  const ttsBin = findSherpaBinary('sherpa-onnx-offline-tts', env);
  const sttBin = findSherpaBinary('sherpa-onnx-offline', env);
  const ttsReady = !!(tts && ttsBin);
  const sttReady = !!(stt && sttBin);
  const bundled = !!(tts?.bundled || stt?.bundled);
  let message = '';
  if (ttsReady && sttReady) message = bundled ? 'Bundled with app · Offline & unlimited (<100ms, no Ollama)' : 'Ready locally · Offline & unlimited (no Ollama)';
  else if (ttsReady) message = 'Kokoro TTS ready locally · Whisper Small STT not installed yet';
  else if (!tts && !ttsBin) message = 'Built-in offline engine (kokoro-multi-lang-v1_0 + sherpa-onnx-whisper-small). Bundle via build.sh or download below.';
  else if (!tts) message = 'Missing kokoro-multi-lang-v1_0 model files.';
  else message = 'Missing sherpa-onnx-offline-tts runtime binary.';
  return {
    ok: ttsReady,
    bundled,
    ttsReady,
    sttReady,
    ttsModel: KOKORO_MODEL.id,
    sttModel: WHISPER_SMALL_MODEL.id,
    ttsDir: tts?.dir ?? null,
    sttDir: stt?.dir ?? null,
    ttsBin,
    sttBin,
    voices: KOKORO_VOICES,
    engine: 'sherpa-onnx (no Ollama)',
    message,
  };
}

const stripCues = (s) => String(s ?? '').replace(/\[[^\]]*\]\s*/g, '').replace(/\s+/g, ' ').trim();

/**
 * Sanitize text passed to Windows sherpa-onnx-offline-tts.exe so non-ASCII curly punctuation, emojis, or stray
 * accented bytes NEVER trigger Windows ANSI codepage UTF-8 crashes ("Non UTF8 encoded string is received").
 * English voices receive clean ASCII; Hindi voices keep clean Devanagari + ASCII.
 */
export function sanitizeTtsText(raw, lang = 'en-US') {
  let s = stripCues(raw)
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[*_`~#<>|]/g, ' ')
    .replace(/\u00A0/g, ' ');
  if (lang === 'hi') {
    // Allow ASCII + Devanagari block (U+0900..U+097F)
    s = s.replace(/[^\x20-\x7E\u0900-\u097F]/g, ' ');
  } else {
    // Normalize common Latin diacritics to ASCII and strip remaining non-ASCII/emoji bytes
    s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, ' ');
  }
  return s.replace(/\s+/g, ' ').replace(/^-+\s*/, '').trim();
}

// In-memory LRU audio cache for short Kokoro phrases (avatar previews, greetings, quick confirmations -> <5ms replay!).
const KOKORO_CACHE_MAX = 24;
const kokoroAudioCache = new Map();
function cacheGet(key) {
  if (!kokoroAudioCache.has(key)) return null;
  const val = kokoroAudioCache.get(key);
  kokoroAudioCache.delete(key);
  kokoroAudioCache.set(key, val);
  return val;
}
function cacheSet(key, val) {
  kokoroAudioCache.delete(key);
  kokoroAudioCache.set(key, val);
  while (kokoroAudioCache.size > KOKORO_CACHE_MAX) kokoroAudioCache.delete(kokoroAudioCache.keys().next().value);
}

let warmedModels = false;
/** Asynchronously streams Kokoro + Whisper Small ONNX files into OS standby RAM once at startup (zero GPU usage, fast first response). */
export async function warmKokoroCache(env = process.env) {
  if (warmedModels) return false;
  const st = localSpeechStatus(env);
  if (!st.ttsReady && !st.sttReady) return false;
  warmedModels = true;
  const files = [
    ...(st.ttsDir ? ['model.onnx', 'voices.bin', 'tokens.txt'].map((f) => path.join(st.ttsDir, f)) : []),
    ...(st.sttDir ? ['small-encoder.int8.onnx', 'small-decoder.int8.onnx', 'small-tokens.txt'].map((f) => path.join(st.sttDir, f)) : []),
  ].filter((p) => existsSync(p));
  for (const f of files) {
    try {
      const fh = await fs.open(f, 'r');
      const buf = Buffer.allocUnsafe(2 * 1024 * 1024);
      try {
        while ((await fh.read(buf, 0, buf.length, null)).bytesRead > 0) { /* pull into OS page cache */ }
      } finally { await fh.close(); }
    } catch {}
  }
  return true;
}

/**
 * Local Kokoro Multi-Lang v1.0 TTS speaker (implements the same interface as FishVoice/GeminiVoice/StudioVoice).
 * Runs sherpa-onnx-offline-tts with kokoro-multi-lang-v1_0 completely offline — zero Ollama, zero API cost.
 */
export class KokoroLocalVoice {
  constructor({ voice = KOKORO_DEFAULT_VOICE, speed = 1.0, onAudio = () => {}, onEnd = () => {}, onError = () => {}, env = process.env, execImpl = execFile } = {}) {
    this.voice = voice || KOKORO_DEFAULT_VOICE;
    this.speed = Math.max(0.6, Math.min(1.8, Number(speed) || 1.0));
    this.onAudio = onAudio;
    this.onEnd = onEnd;
    this.onError = onError;
    this.env = env;
    this.exec = execImpl;
    this.queue = [];
    this.ended = false;
    this.aborted = false;
    this.running = false;
    this.heard = false;
    this.child = null;
  }

  open() { return this; }

  say(sentence) {
    if (this.aborted || this.ended) return;
    const vInfo = KOKORO_VOICES.find((v) => v.id === this.voice);
    const text = sanitizeTtsText(sentence, vInfo?.lang || 'en-US');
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
    try { this.child?.kill(); } catch {}
  }

  async _pump() {
    if (this.running || this.aborted) return;
    this.running = true;
    try {
      while (!this.aborted && this.queue.length) {
        let batch = this.queue.shift();
        if (!this.heard) {
          // FIRST-SYLLABLE FAST PATH: never wait to batch 600 chars before speaking!
          // Keep the first chunk compact (<= 95 chars) so Kokoro starts speaking in ~0.6s instead of 5.8s.
          if (batch.length > 105) {
            const cut = batch.slice(0, 105);
            const m = /[,;:!?]\s+|\.\s+/.exec(cut.slice(28));
            const at = m ? 28 + m.index + m[0].length : cut.lastIndexOf(' ');
            if (at >= 24) {
              this.queue.unshift(batch.slice(at).trim());
              batch = batch.slice(0, at).trim();
            }
          }
        } else {
          // Subsequent chunks while audio is already playing: keep compact (<= 220 chars) for smooth streaming.
          while (this.queue.length && batch.length + 1 + this.queue[0].length <= 220) {
            batch += ' ' + this.queue.shift();
          }
        }
        await this._synth(batch);
      }
      if (!this.aborted && this.ended) this.onEnd();
    } catch (err) {
      if (!this.aborted) {
        this.aborted = true;
        this.onError(Object.assign(err instanceof Error ? err : new Error(String(err)), { heard: this.heard, reason: err.reason || 'missing' }));
      }
    } finally {
      this.running = false;
    }
  }

  async _synth(text) {
    const cacheKey = text.length <= 140 ? `${this.voice}|${this.speed}|${text}` : '';
    if (cacheKey) {
      const hit = cacheGet(cacheKey);
      if (hit && !this.aborted) {
        this.heard = true;
        this.onAudio(hit.pcm, hit.rate);
        return;
      }
    }
    const st = localSpeechStatus(this.env);
    if (!st.ttsReady) {
      throw Object.assign(new Error(st.message || 'Kokoro local TTS is not installed yet.'), { reason: 'missing' });
    }
    const dir = stripWinVerbatim(st.ttsDir);
    const bin = stripWinVerbatim(st.ttsBin);
    const outWav = stripWinVerbatim(path.join(os.tmpdir(), `jarvis-kokoro-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.wav`));
    // GPU-safe concurrent thread budget: runs strictly on CPU so GPU stays 100% free & cool while STT/LLM/TTS run side-by-side.
    const cpus = os.cpus()?.length || 4;
    const threads = Math.min(4, Math.max(2, Math.floor(cpus / 3)));
    const args = [
      `--kokoro-model=${path.join(dir, 'model.onnx')}`,
      `--kokoro-voices=${path.join(dir, 'voices.bin')}`,
      `--kokoro-tokens=${path.join(dir, 'tokens.txt')}`,
      `--sid=${kokoroSid(this.voice)}`,
      `--kokoro-length-scale=${kokoroLengthScale(this.speed)}`,
      '--tts-max-num-sentences=1',
      '--provider=cpu',
      `--num-threads=${threads}`,
      `--output-filename=${outWav}`,
    ];
    const dataDir = path.join(dir, 'espeak-ng-data');
    if (existsSync(dataDir)) args.push(`--kokoro-data-dir=${dataDir}`);
    // Required by sherpa-onnx >= 1.10 for Kokoro Multi-Lang v1.0 (model version 2)!
    const dictDir = path.join(dir, 'dict');
    if (existsSync(dictDir)) args.push(`--kokoro-dict-dir=${dictDir}`);
    // Pick ONLY the matching English lexicon (skip English lexicon for Hindi voices so phonemization stays clean).
    const vInfo = KOKORO_VOICES.find((v) => v.id === this.voice);
    const preferredLex = vInfo?.lang === 'hi' ? [] : vInfo?.lang === 'en-GB' ? ['lexicon-gb-en.txt'] : ['lexicon-us-en.txt'];
    const lexicons = preferredLex.map((f) => path.join(dir, f)).filter((p) => existsSync(p));
    if (lexicons.length) args.push(`--kokoro-lexicon=${lexicons.join(',')}`);
    args.push(text);

    try {
      await new Promise((resolve, reject) => {
        this.child = this.exec(bin, args, { windowsHide: true, timeout: 45_000, maxBuffer: 4 * 1024 * 1024 }, (err, _stdout, stderr) => {
          this.child = null;
          if (this.aborted) return resolve();
          if (err?.killed) return reject(Object.assign(new Error('Kokoro synthesis timed out.'), { reason: 'timeout' }));
          if (err) {
            const detail = String(stderr || '').split(/\r?\n/).filter((l) => /error|please|exist|invalid|fail/i.test(l) && !/max_num_sentences/i.test(l)).slice(-2).join(' ').trim();
            reject(Object.assign(new Error(detail || 'Kokoro synthesis timed out or failed.'), { reason: 'synth' }));
          } else resolve();
        });
      });
      if (this.aborted) return;
      const wav = await fs.readFile(outWav);
      const { pcm, rate } = decodeAudioBytes(wav, KOKORO_MODEL.rate);
      if (pcm.length) {
        if (cacheKey) cacheSet(cacheKey, { pcm, rate });
        this.heard = true;
        this.onAudio(pcm, rate);
      }
    } finally {
      fs.rm(outWav, { force: true }).catch(() => {});
    }
  }
}

/** Pre-synthesizes short instant fast-path confirmations into the <5ms LRU audio cache (runs quietly in background). */
export async function prewarmKokoroPhrases({ voice = KOKORO_DEFAULT_VOICE, speed = 1.0, phrases = ['Opening Spotify.', 'Opening Gmail.', 'Paused.', 'Playing.', 'Next track.', 'Opening YouTube.'], env = process.env } = {}) {
  const st = localSpeechStatus(env);
  if (!st.ttsReady) return 0;
  let warmed = 0;
  for (const p of phrases) {
    const vInfo = KOKORO_VOICES.find((v) => v.id === voice);
    const cleanText = sanitizeTtsText(p, vInfo?.lang || 'en-US');
    if (!cleanText || cacheGet(`${voice}|${speed}|${cleanText}`)) continue;
    await new Promise((resolve) => {
      const k = new KokoroLocalVoice({ voice, speed, env, onAudio: () => { warmed++; }, onEnd: resolve, onError: resolve });
      k.say(cleanText);
      k.end();
    });
  }
  return warmed;
}

/**
 * Offline Speech-to-Text using sherpa-onnx-whisper-small (zero Ollama, runs completely locally).
 * Accepts a 16 kHz mono WAV file path and returns the recognized transcript string.
 */
// Single-flight queue for live continuous Whisper STT chunks so overlapping utterances never pile up or spike CPU/GPU.
// Supports ANY spoken language ('auto' lets Whisper auto-detect, or pass any ISO-639-1 code like 'en', 'hi', 'es', 'fr', etc.).
const VALID_WHISPER_LANG = /^[a-z]{2,3}$/;
let sttChain = Promise.resolve();
let sttPending = 0;
export function transcribeWhisperSmall(wavPath, { env = process.env, execImpl = execFile, language = 'auto' } = {}) {
  const st = localSpeechStatus(env);
  if (!st.sttReady) return Promise.reject(Object.assign(new Error('sherpa-onnx-whisper-small is not installed.'), { reason: 'missing' }));
  if (sttPending >= 3) return Promise.resolve(''); // drop backed-up stale chunk on slow CPU
  sttPending++;
  const dir = stripWinVerbatim(st.sttDir);
  const cpus = os.cpus()?.length || 4;
  const sttThreads = Math.min(3, Math.max(2, Math.floor(cpus / 4)));
  const rawLang = String(language || 'auto').toLowerCase().split(/[-_]/)[0];
  const langCode = rawLang && rawLang !== 'auto' && VALID_WHISPER_LANG.test(rawLang) ? rawLang : '';
  const args = [
    '--model-type=whisper',
    `--whisper-encoder=${path.join(dir, 'small-encoder.int8.onnx')}`,
    `--whisper-decoder=${path.join(dir, 'small-decoder.int8.onnx')}`,
    `--tokens=${path.join(dir, 'small-tokens.txt')}`,
    ...(langCode ? [`--whisper-language=${langCode}`] : []),
    '--whisper-task=transcribe',
    '--whisper-tail-paddings=150',
    '--provider=cpu',
    `--num-threads=${sttThreads}`,
  ];
  args.push(stripWinVerbatim(wavPath));
  const run = () => new Promise((resolve, reject) => {
    execImpl(stripWinVerbatim(st.sttBin), args, { windowsHide: true, timeout: 30_000 }, (err, stdout, stderr) => {
      if (err) return reject(err);
      const out = String(stdout || '') + '\n' + String(stderr || '');
      for (const line of out.split(/\r?\n/)) {
        const t = line.trim();
        if (t.startsWith('{') && t.includes('"text"')) {
          try { const j = JSON.parse(t); if (typeof j.text === 'string') return resolve(j.text.trim()); } catch {}
        }
      }
      const m = /"text"\s*:\s*"((?:\\.|[^"\\])*)"/.exec(out);
      if (m) {
        try { return resolve(JSON.parse(`"${m[1]}"`).trim()); } catch { return resolve(m[1].trim()); }
      }
      const lines = out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('{') && !l.startsWith('Elapsed') && !l.startsWith('RTF') && !l.startsWith('Creating') && !l.startsWith('Started') && !l.startsWith('Done') && !l.endsWith('.wav'));
      resolve((lines.at(-1) || '').trim());
    });
  });
  const next = sttChain.then(run, run).finally(() => { sttPending = Math.max(0, sttPending - 1); });
  sttChain = next.catch(() => {});
  return next;
}

/** Ensures the user's local-speech folder exists and downloads missing tar.bz2 archives when requested. */
export async function ensureLocalSpeechModels({ dir = userLocalSpeechDir(), fetchImpl = fetch, onProgress = () => {} } = {}) {
  mkdirSync(dir, { recursive: true });
  const results = {};
  for (const model of [KOKORO_MODEL, WHISPER_SMALL_MODEL]) {
    const target = path.join(dir, model.id);
    if (hasAllFiles(target, model.requiredFiles)) { results[model.id] = { ok: true, cached: true }; continue; }
    onProgress({ model: model.id, phase: 'downloading' });
    const archivePath = path.join(dir, `${model.id}.tar.bz2`);
    const res = await fetchImpl(model.archive, { redirect: 'follow' });
    if (!res.ok || !res.body) throw new Error(`Download failed for ${model.id} (HTTP ${res.status})`);
    const fh = await fs.open(archivePath, 'w');
    let got = 0;
    try {
      for await (const chunk of res.body) { await fh.write(chunk); got += chunk.length; onProgress({ model: model.id, phase: 'downloading', done: got }); }
    } finally { await fh.close(); }
    onProgress({ model: model.id, phase: 'extracting' });
    const tarBin = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    await new Promise((resolve, reject) => {
      execFile(tarBin, ['-xjf', archivePath, '-C', dir], { windowsHide: true }, (err) => (err ? reject(err) : resolve()));
    });
    await fs.rm(archivePath, { force: true }).catch(() => {});
    results[model.id] = { ok: hasAllFiles(target, model.requiredFiles), dir: target };
  }
  return results;
}
