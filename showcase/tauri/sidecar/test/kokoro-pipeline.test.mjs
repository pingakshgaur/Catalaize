// Offline Kokoro TTS + Whisper Small STT pipeline regression tests:
// - Verifies Windows \\?\ verbatim path stripping (prevents C++ sherpa-onnx espeak-ng-data/phontab ENOENT!)
// - Verifies --kokoro-dict-dir is passed for Kokoro Multi-Lang v1.0 (model version 2)
// - Verifies exact model.onnx speaker IDs (0..53), speed -> --kokoro-length-scale, voice-matched lexicon, and batching
// - Verifies sidecar.rs, speaker.mjs, sidekick.mjs, and panel.js wiring
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KOKORO_LOOK_VOICES, KOKORO_MODEL, KOKORO_SPEEDS, KOKORO_VOICES, KokoroLocalVoice,
  kokoroLengthScale, kokoroSid, localSpeechStatus, stripWinVerbatim,
} from '../localvoice.mjs';

// 1. Windows verbatim path stripping (\\?\D:\... and \\?\UNC\...).
assert.equal(stripWinVerbatim('\\\\?\\D:\\Pingaksh\\MyApps\\Catalaize\\local-speech'), 'D:\\Pingaksh\\MyApps\\Catalaize\\local-speech');
assert.equal(stripWinVerbatim('\\\\?\\UNC\\server\\share\\models'), '\\\\server\\share\\models');
assert.equal(stripWinVerbatim('/opt/catalaize/local-speech'), '/opt/catalaize/local-speech');

// 2. Verified speaker IDs match kokoro-multi-lang-v1_0/model.onnx speaker_names (English & Hindi only).
assert.ok(KOKORO_VOICES.length >= 30, `expected >= 30 verified EN/HI voices, got ${KOKORO_VOICES.length}`);
assert.equal(new Set(KOKORO_VOICES.map((v) => v.id)).size, KOKORO_VOICES.length, 'voice IDs unique');
assert.equal(new Set(KOKORO_VOICES.map((v) => v.sid)).size, KOKORO_VOICES.length, 'speaker IDs unique');
assert.equal(kokoroSid('af_alloy'), 0);
assert.equal(kokoroSid('af_bella'), 2);
assert.equal(kokoroSid('af_heart'), 3);
assert.equal(kokoroSid('af_nova'), 7);
assert.equal(kokoroSid('af_sarah'), 9);
assert.equal(kokoroSid('am_adam'), 11);
assert.equal(kokoroSid('am_michael'), 16);
assert.equal(kokoroSid('am_onyx'), 17);
assert.equal(kokoroSid('bf_alice'), 20);
assert.equal(kokoroSid('bf_emma'), 21);
assert.equal(kokoroSid('bm_daniel'), 24);
assert.equal(kokoroSid('bm_george'), 26);
assert.equal(kokoroSid('hm_omega'), 33);
assert.equal(kokoroSid('hf_alpha'), 31);
for (const [look, vid] of Object.entries(KOKORO_LOOK_VOICES)) {
  assert.ok(KOKORO_VOICES.some((v) => v.id === vid), `look ${look} maps to valid voice ${vid}`);
}

// 3. Speed -> --kokoro-length-scale conversion (faster = smaller length scale).
assert.equal(kokoroLengthScale(1.0), 1);
assert.equal(kokoroLengthScale(1.25), 0.8);
assert.equal(kokoroLengthScale(0.8), 1.25);
assert.ok(KOKORO_SPEEDS.includes(1.0));

// 4. End-to-end KokoroLocalVoice argument & verbatim-path test with a fake local-speech directory.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'catalaize-kokoro-test-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const modelDir = path.join(tmp, KOKORO_MODEL.id);
const binDir = path.join(tmp, 'bin');
fs.mkdirSync(path.join(modelDir, 'espeak-ng-data'), { recursive: true });
fs.mkdirSync(path.join(modelDir, 'dict'), { recursive: true });
fs.mkdirSync(binDir, { recursive: true });
for (const f of ['model.onnx', 'voices.bin', 'tokens.txt', 'lexicon-us-en.txt', 'lexicon-gb-en.txt', 'lexicon-zh.txt']) {
  fs.writeFileSync(path.join(modelDir, f), 'stub');
}
const binExe = path.join(binDir, process.platform === 'win32' ? 'sherpa-onnx-offline-tts.exe' : 'sherpa-onnx-offline-tts');
fs.writeFileSync(binExe, 'stub');

// Simulate Windows Tauri resource_dir() verbatim \\?\ prefix!
const verbatimEnv = { ...process.env, JARVIS_BUNDLED_MODELS: `\\\\?\\${tmp}` };
const st = localSpeechStatus(verbatimEnv);
assert.equal(st.ok, true);
assert.equal(st.bundled, true);
assert.ok(!st.ttsDir.startsWith('\\\\?\\'), 'ttsDir stripped of \\\\?\\ prefix');
assert.ok(!st.ttsBin.startsWith('\\\\?\\'), 'ttsBin stripped of \\\\?\\ prefix');

// Create a minimal valid 24kHz 16-bit mono WAV header + 4 samples for the fake exec to write.
const makeWav = () => {
  const buf = Buffer.alloc(44 + 8);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + 8, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(24000, 24); buf.writeUInt32LE(48000, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(8, 40);
  return buf;
};

const captured = [];
const fakeExec = (file, args, _opts, cb) => {
  captured.push({ file, args });
  const outArg = args.find((a) => a.startsWith('--output-filename='));
  fs.writeFileSync(outArg.slice('--output-filename='.length), makeWav());
  setImmediate(() => cb(null, '', ''));
  return { kill() {} };
};

let audioBytes = 0, ended = false;
await new Promise((resolve, reject) => {
  const v = new KokoroLocalVoice({
    voice: 'bm_george',
    speed: 1.25,
    env: verbatimEnv,
    execImpl: fakeExec,
    onAudio: (pcm, rate) => { assert.equal(rate, 24000); audioBytes += pcm.length; },
    onEnd: () => { ended = true; resolve(); },
    onError: reject,
  });
  v.open();
  v.say('First sentence.');
  v.say('Second sentence.');
  v.say('Third sentence.');
  v.end();
});
assert.equal(ended, true);
assert.equal(audioBytes, 16);
assert.equal(captured.length, 2, 'first sentence starts immediately; queued sentences 2+3 batch into one ONNX call');
assert.ok(!captured[0].file.startsWith('\\\\?\\'), 'exec path has no \\\\?\\ prefix');
assert.ok(captured[0].args.includes('--sid=26'), 'bm_george uses verified sid=26');
assert.ok(captured[0].args.includes('--kokoro-length-scale=0.8'), 'speed 1.25x sets --kokoro-length-scale=0.8');
assert.ok(captured[0].args.some((a) => a.startsWith('--kokoro-dict-dir=') && !a.includes('\\\\?\\')), 'passes --kokoro-dict-dir without \\\\?\\');
assert.ok(captured[0].args.some((a) => a.startsWith('--kokoro-lexicon=') && a.endsWith('lexicon-gb-en.txt') && !a.includes(',')), 'British voice loads only lexicon-gb-en.txt');

// 5. Rust + Sidecar + Panel wiring verification.
const read = (p) => fs.readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
assert.ok(read('../../src-tauri/src/sidecar.rs').includes('strip_prefix(r"\\\\?\\")'), 'sidecar.rs strips \\\\?\\ prefix on Windows');
assert.ok(read('../sidekick.mjs').includes('kokoro_test') && read('../sidekick.mjs').includes('kokorospeed:'), 'sidekick.mjs handles kokoro_test and kokorospeed');
assert.ok(read('../../../panel/panel.js').includes('kokoro_test') && read('../../../panel/panel.js').includes('kokorospeed:'), 'panel.js renders Test Voice & speech speed');

console.log('kokoro pipeline tests: passed');
