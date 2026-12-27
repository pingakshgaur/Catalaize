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

// Curated subset of Kokoro Multi-Lang v1.0's 53 built-in voices (speaker IDs match voices.bin order).
export const KOKORO_VOICES = [
  { id: 'bm_george', sid: 24, name: 'George (British)', lang: 'en-GB', style: 'Warm British butler' },
  { id: 'bm_daniel', sid: 22, name: 'Daniel (British)', lang: 'en-GB', style: 'Crisp authoritative' },
  { id: 'bf_alice', sid: 18, name: 'Alice (British)', lang: 'en-GB', style: 'Cool & articulate' },
  { id: 'bf_emma', sid: 19, name: 'Emma (British)', lang: 'en-GB', style: 'Clear & poised' },
  { id: 'am_onyx', sid: 15, name: 'Onyx (Deep)', lang: 'en-US', style: 'Deep & commanding' },
  { id: 'am_michael', sid: 14, name: 'Michael (US)', lang: 'en-US', style: 'Relaxed & steady' },
  { id: 'am_adam', sid: 11, name: 'Adam (US)', lang: 'en-US', style: 'Clear & friendly' },
  { id: 'af_heart', sid: 0, name: 'Heart (US)', lang: 'en-US', style: 'Warm & expressive' },
  { id: 'af_bella', sid: 2, name: 'Bella (US)', lang: 'en-US', style: 'Sharp & confident' },
  { id: 'af_nova', sid: 6, name: 'Nova (US)', lang: 'en-US', style: 'Bright & upbeat' },
  { id: 'ef_dora', sid: 28, name: 'Dora (Spanish)', lang: 'es', style: 'Spanish female' },
  { id: 'ff_siwis', sid: 30, name: 'Siwis (French)', lang: 'fr', style: 'French female' },
  { id: 'hf_alpha', sid: 31, name: 'Alpha (Hindi)', lang: 'hi', style: 'Hindi female' },
  { id: 'hm_omega', sid: 33, name: 'Omega (Hindi)', lang: 'hi', style: 'Hindi male' },
  { id: 'jf_alpha', sid: 37, name: 'Alpha (Japanese)', lang: 'ja', style: 'Japanese female' },
  { id: 'zf_xiaobei', sid: 45, name: 'Xiaobei (Mandarin)', lang: 'zh', style: 'Mandarin female' },
];

export const KOKORO_DEFAULT_VOICE = 'bm_george';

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
  return hit ? hit.sid : 24; // bm_george
}

/** Candidate directories where bundled or downloaded local-speech models and sherpa-onnx binaries live. */
export function localSpeechSearchDirs(env = process.env) {
  const dirs = [];
  if (env.JARVIS_BUNDLED_MODELS) dirs.push(env.JARVIS_BUNDLED_MODELS);
  if (env.JARVIS_EXE) dirs.push(path.join(path.dirname(env.JARVIS_EXE), 'local-speech'));
  const here = path.dirname(fileURLToPath(import.meta.url));
  dirs.push(path.join(here, '..', 'src-tauri', 'local-speech'));
  const localRoot = env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Jarvis') : dataPaths(env).dir;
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
  for (const base of localSpeechSearchDirs(env)) {
    const candidate = path.join(base, model.id);
    if (hasAllFiles(candidate, model.requiredFiles)) {
      const bundled = base === env.JARVIS_BUNDLED_MODELS || (env.JARVIS_EXE && base.startsWith(path.dirname(env.JARVIS_EXE)));
      return { dir: candidate, bundled: !!bundled };
    }
  }
  return null;
}

export function findSherpaBinary(name, env = process.env) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  for (const base of localSpeechSearchDirs(env)) {
    for (const sub of ['bin', '']) {
      const p = path.join(base, sub, exe);
      if (existsSync(p)) return p;
    }
  }
  const pathDirs = String(env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const d of pathDirs) {
    const p = path.join(d, exe);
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
 * Local Kokoro Multi-Lang v1.0 TTS speaker (implements the same interface as FishVoice/GeminiVoice/StudioVoice).
 * Runs sherpa-onnx-offline-tts with kokoro-multi-lang-v1_0 completely offline — zero Ollama, zero API cost.
 */
export class KokoroLocalVoice {
  constructor({ voice = KOKORO_DEFAULT_VOICE, onAudio = () => {}, onEnd = () => {}, onError = () => {}, env = process.env, execImpl = execFile } = {}) {
    this.voice = voice || KOKORO_DEFAULT_VOICE;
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
    try { this.child?.kill(); } catch {}
  }

  async _pump() {
    if (this.running || this.aborted) return;
    this.running = true;
    try {
      while (!this.aborted && this.queue.length) {
        const text = this.queue.shift();
        await this._synth(text);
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
    const st = localSpeechStatus(this.env);
    if (!st.ttsReady) {
      throw Object.assign(new Error(st.message || 'Kokoro local TTS is not installed yet.'), { reason: 'missing' });
    }
    const dir = st.ttsDir;
    const outWav = path.join(os.tmpdir(), `jarvis-kokoro-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.wav`);
    const args = [
      `--kokoro-model=${path.join(dir, 'model.onnx')}`,
      `--kokoro-voices=${path.join(dir, 'voices.bin')}`,
      `--kokoro-tokens=${path.join(dir, 'tokens.txt')}`,
      `--sid=${kokoroSid(this.voice)}`,
      '--num-threads=4',
      `--output-filename=${outWav}`,
    ];
    const dataDir = path.join(dir, 'espeak-ng-data');
    if (existsSync(dataDir)) args.push(`--kokoro-data-dir=${dataDir}`);
    const lexicons = ['lexicon-us-en.txt', 'lexicon-gb-en.txt', 'lexicon-zh.txt']
      .map((f) => path.join(dir, f)).filter((p) => existsSync(p));
    if (lexicons.length) args.push(`--kokoro-lexicon=${lexicons.join(',')}`);
    args.push(text);

    try {
      await new Promise((resolve, reject) => {
        this.child = this.exec(st.ttsBin, args, { windowsHide: true, timeout: 30_000 }, (err) => {
          this.child = null;
          if (err) reject(err);
          else resolve();
        });
      });
      if (this.aborted) return;
      const wav = await fs.readFile(outWav);
      const { pcm, rate } = decodeAudioBytes(wav, KOKORO_MODEL.rate);
      if (pcm.length) {
        this.heard = true;
        this.onAudio(pcm, rate);
      }
    } finally {
      fs.rm(outWav, { force: true }).catch(() => {});
    }
  }
}

/**
 * Offline Speech-to-Text using sherpa-onnx-whisper-small (zero Ollama, runs completely locally).
 * Accepts a 16 kHz mono WAV file path and returns the recognized transcript string.
 */
export function transcribeWhisperSmall(wavPath, { env = process.env, execImpl = execFile, language = '' } = {}) {
  const st = localSpeechStatus(env);
  if (!st.sttReady) return Promise.reject(Object.assign(new Error('sherpa-onnx-whisper-small is not installed.'), { reason: 'missing' }));
  const dir = st.sttDir;
  const args = [
    `--whisper-encoder=${path.join(dir, 'small-encoder.int8.onnx')}`,
    `--whisper-decoder=${path.join(dir, 'small-decoder.int8.onnx')}`,
    `--tokens=${path.join(dir, 'small-tokens.txt')}`,
    '--num-threads=4',
  ];
  if (language && language !== 'auto') args.push(`--whisper-language=${language.split('-')[0]}`);
  args.push(wavPath);
  return new Promise((resolve, reject) => {
    execImpl(st.sttBin, args, { windowsHide: true, timeout: 30_000 }, (err, stdout, stderr) => {
      if (err) return reject(err);
      const out = String(stdout || '') + '\n' + String(stderr || '');
      const m = /"text"\s*:\s*"([^"]*)"/.exec(out);
      if (m) return resolve(m[1].trim());
      const lines = out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('{') && !l.startsWith('Elapsed') && !l.startsWith('RTF') && !l.startsWith('Creating') && !l.startsWith('Started') && !l.startsWith('Done') && !l.endsWith('.wav'));
      resolve((lines.at(-1) || '').trim());
    });
  });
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
    await new Promise((resolve, reject) => {
      execFile('tar', ['-xjf', archivePath, '-C', dir], { windowsHide: true }, (err) => (err ? reject(err) : resolve()));
    });
    await fs.rm(archivePath, { force: true }).catch(() => {});
    results[model.id] = { ok: hasAllFiles(target, model.requiredFiles), dir: target };
  }
  return results;
}
