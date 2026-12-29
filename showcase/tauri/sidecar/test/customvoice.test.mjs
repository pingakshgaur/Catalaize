// Custom Voice APIs (customvoice.mjs), built-in free local Kokoro/Whisper speech (localvoice.mjs),
// speaker.mjs integration, and per-look colors + pixelStyle (10-dither.js). Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { CustomVoice, customVoiceList, decodeAudioBytes, newCustomVoiceApi, speechEndpoint } from '../customvoice.mjs';
import { KOKORO_LOOK_VOICES, KOKORO_MODEL, KOKORO_VOICES, KokoroLocalVoice, WHISPER_SMALL_MODEL, localSpeechStatus, transcribeWhisperSmall } from '../localvoice.mjs';
import { createSpeaker } from '../speaker.mjs';

// ---------- custom voice API validation & streaming ----------
assert.equal(speechEndpoint('https://api.openai.com/v1'), 'https://api.openai.com/v1/audio/speech');
assert.equal(speechEndpoint('https://api.openai.com/v1/audio/speech'), 'https://api.openai.com/v1/audio/speech');
assert.equal(speechEndpoint('http://127.0.0.1:8880'), 'http://127.0.0.1:8880/v1/audio/speech');

const added = newCustomVoiceApi([], { label: 'My Kokoro API', baseUrl: 'http://127.0.0.1:8880', model: 'kokoro', voice: 'bm_george', voices: 'bm_george, af_heart, am_onyx' });
assert.ok(added.api, 'valid custom voice API');
assert.equal(added.api.id, 'my-kokoro-api');
assert.deepEqual(added.api.voices, ['bm_george', 'af_heart', 'am_onyx']);
assert.equal(customVoiceList([added.api]).length, 1);
assert.ok(newCustomVoiceApi([], { label: 'Bad', baseUrl: 'ftp://bad.host' }).error, 'rejects non-http(s)');

// WAV header decoding (mono 24 kHz)
function makeWav(pcm, rate = 24000, channels = 1) {
  const hdr = Buffer.alloc(44);
  hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + pcm.length, 4); hdr.write('WAVE', 8);
  hdr.write('fmt ', 12); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20);
  hdr.writeUInt16LE(channels, 22); hdr.writeUInt32LE(rate, 24);
  hdr.writeUInt32LE(rate * channels * 2, 28); hdr.writeUInt16LE(channels * 2, 32); hdr.writeUInt16LE(16, 34);
  hdr.write('data', 36); hdr.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([hdr, pcm]);
}
const samplePcm = Buffer.from([10, 0, 20, 0, 30, 0, 40, 0]);
const decoded = decodeAudioBytes(makeWav(samplePcm, 22050, 1));
assert.equal(decoded.rate, 22050);
assert.deepEqual(decoded.pcm, samplePcm);

{
  const got = [];
  let ended = false, reqBody = null, authHdr = '';
  const v = new CustomVoice({
    api: added.api,
    key: 'sk-custom-test',
    fetchImpl: async (_url, opts) => {
      authHdr = opts.headers.Authorization;
      reqBody = JSON.parse(opts.body);
      return { ok: true, status: 200, arrayBuffer: async () => makeWav(samplePcm, 24000) };
    },
    onAudio: (pcm, rate) => got.push({ pcm, rate }),
    onEnd: () => { ended = true; },
  }).open();
  v.say('[happy] Hello world.');
  v.end();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(authHdr, 'Bearer sk-custom-test');
  assert.equal(reqBody.input, 'Hello world.', 'strips emotion cue tags');
  assert.equal(reqBody.voice, 'bm_george');
  assert.equal(got.length, 1);
  assert.equal(got[0].rate, 24000);
  assert.equal(ended, true);
}

// ---------- built-in offline Kokoro v1.0 + Sherpa-ONNX Whisper Small (zero Ollama) ----------
assert.equal(KOKORO_MODEL.id, 'kokoro-multi-lang-v1_0');
assert.equal(WHISPER_SMALL_MODEL.id, 'sherpa-onnx-whisper-small');
assert.ok(KOKORO_VOICES.length >= 10);
for (const look of ['jarvis', 'glayos', 'ultren', 'sarah', 'adrian', 'rita']) {
  assert.ok(KOKORO_VOICES.some((v) => v.id === KOKORO_LOOK_VOICES[look]), `kokoro default voice for ${look}`);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-local-speech-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const ttsDir = path.join(tmp, KOKORO_MODEL.id);
const sttDir = path.join(tmp, WHISPER_SMALL_MODEL.id);
const binDir = path.join(tmp, 'bin');
fs.mkdirSync(ttsDir, { recursive: true });
fs.mkdirSync(sttDir, { recursive: true });
fs.mkdirSync(binDir, { recursive: true });
for (const f of KOKORO_MODEL.requiredFiles) fs.writeFileSync(path.join(ttsDir, f), 'ok');
for (const f of WHISPER_SMALL_MODEL.requiredFiles) fs.writeFileSync(path.join(sttDir, f), 'ok');
const ext = process.platform === 'win32' ? '.exe' : '';
fs.writeFileSync(path.join(binDir, `sherpa-onnx-offline-tts${ext}`), 'bin');
fs.writeFileSync(path.join(binDir, `sherpa-onnx-offline${ext}`), 'bin');

const st = localSpeechStatus({ JARVIS_BUNDLED_MODELS: tmp, PATH: '' });
assert.equal(st.ok, true);
assert.equal(st.bundled, true);
assert.equal(st.ttsReady, true);
assert.equal(st.sttReady, true);
assert.match(st.message, /no Ollama/i);

{
  let gotAudio = 0, done = false;
  const kv = new KokoroLocalVoice({
    voice: 'bm_george',
    env: { JARVIS_BUNDLED_MODELS: tmp, PATH: '' },
    execImpl: (_bin, args, _opts, cb) => {
      const outArg = args.find((a) => a.startsWith('--output-filename='));
      fs.writeFileSync(outArg.slice('--output-filename='.length), makeWav(samplePcm, 24000));
      cb(null, '', '');
    },
    onAudio: () => { gotAudio++; },
    onEnd: () => { done = true; },
  }).open();
  kv.say('Testing local kokoro voice.');
  kv.end();
  for (let i = 0; i < 40 && !done; i++) await new Promise((r) => setTimeout(r, 25));
  assert.equal(gotAudio, 1);
  assert.equal(done, true);
}

{
  const transcript = await transcribeWhisperSmall('fake.wav', {
    env: { JARVIS_BUNDLED_MODELS: tmp, PATH: '' },
    execImpl: (_bin, args, _opts, cb) => {
      assert.ok(args.some((a) => a.includes('small-encoder.int8.onnx')));
      cb(null, '{"text": "Jarvis hide my screen"}', '');
    },
  });
  assert.equal(transcript, 'Jarvis hide my screen');
}

// ---------- speaker.mjs kokoro & custom provider switching ----------
{
  const emitted = [];
  const sp = createSpeaker({
    emit: (m) => emitted.push(m),
    kokoroStatusFn: () => st,
    KokoroVoiceImpl: class {
      constructor({ onAudio, onEnd }) { this.onAudio = onAudio; this.onEnd = onEnd; }
      open() { return this; }
      say() { this.onAudio(samplePcm, 24000); }
      end() { this.onEnd(); }
      abort() {}
    },
    CustomVoiceImpl: class {
      constructor({ onAudio, onEnd }) { this.onAudio = onAudio; this.onEnd = onEnd; }
      open() { return this; }
      say() { this.onAudio(samplePcm, 24000); }
      end() { this.onEnd(); }
      abort() {}
    },
  });
  sp.setProvider('kokoro');
  assert.equal(sp.provider, 'kokoro');
  assert.equal(sp.on, true);
  const k = sp.start();
  k.say('Hello locally.'); k.end();
  assert.ok(emitted.some((e) => e.kind === 'speech' && e.pcm));

  sp.setProvider('custom');
  assert.equal(sp.provider, 'custom');
  assert.equal(sp.on, false, 'custom requires an API to be configured');
  sp.setCustomApi(added.api, 'secret');
  assert.equal(sp.on, true);
  const c = sp.start();
  c.say('Hello custom.'); c.end();
  assert.ok(emitted.filter((e) => e.kind === 'speech' && e.pcm).length >= 2);
}

// ---------- 10-dither.js per-look colors & pixelStyle (squares vs dots) ----------
{
  const ctx = vm.createContext({
    Jarvis: { register() {}, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), rand: () => 0.5, lerp: (a, b, t) => a + (b - a) * t },
    window: {},
    document: { documentElement: { style: { setProperty() {} } } },
  });
  vm.runInContext(fs.readFileSync(new URL('../../../jarvis/10-dither.js', import.meta.url), 'utf8'), ctx);
  const P = ctx.Jarvis.LOOK_PALETTES, T = ctx.Jarvis.LOOK_THEME;
  assert.ok(P.jarvis && P.ultren && P.glayos && P.sarah && P.adrian && P.rita, 'every look has its own palette');
  // Jarvis is yellow (high R, high G, low B); Ultren is blue (low R, high B).
  assert.ok(P.jarvis[3][0] > 220 && P.jarvis[3][1] > 180 && P.jarvis[3][2] < 100, 'JARVIS palette is yellow/gold');
  assert.ok(P.ultren[3][2] > 220 && P.ultren[3][0] < 160, 'Ultren palette is electric blue');
  assert.equal(new Set(Object.values(T).map((x) => x.accent)).size, 6, 'every look has a distinct accent color');
}

console.log('customvoice, localvoice & look-color tests: passed');
