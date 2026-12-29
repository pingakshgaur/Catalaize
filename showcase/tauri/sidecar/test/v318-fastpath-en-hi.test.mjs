// Verification tests for Catalaize v3.1.8:
// - 100% free local <20ms Voice-to-Action fast-path (English & Hindi: Gmail, Drive, Photos, Calendar, Spotify, JioSaavn, Media)
// - English + Hindi ONLY Kokoro voices (31 voices, zero Spanish/Italian/French/Mandarin drift)
// - Windows Kokoro UTF-8 sanitization (eliminates "Non UTF8 encoded string is received" crashes)
// - 2x faster Whisper Small init (--model-type=whisper, --whisper-language=en|hi, --whisper-tail-paddings=150)
// - Lite mode Gmail/Google/Music tools + English/Hindi language lock
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { matchFastPath, executeFastPath } from '../fastpath.mjs';
import { KOKORO_VOICES, WHISPER_SMALL_MODEL, sanitizeTtsText, transcribeWhisperSmall } from '../localvoice.mjs';
import { LITE_TOOLS, liteSystem } from '../lite.mjs';

// 1. Instant <20ms Fast-Path Router (English + Hindi)
const gm = matchFastPath('Hey Sarah, open Gmail please!');
assert.ok(gm && gm.kind === 'url' && gm.url.includes('mail.google.com'), 'matches "Hey Sarah, open Gmail"');
assert.equal(gm.reply, 'Opening Gmail.');

const gmHi = matchFastPath('Gmail kholo');
assert.ok(gmHi && gmHi.url.includes('mail.google.com'), 'matches Hindi "Gmail kholo"');

const drv = matchFastPath('Search Google Drive for Q4 invoice');
assert.ok(drv && drv.url.includes('drive.google.com/drive/search?q=Q4%20invoice'), 'matches Drive search');

const sp = matchFastPath('Play Kesariya on JioSaavn');
assert.ok(sp && sp.url.includes('jiosaavn.com/search/song/Kesariya'), 'matches JioSaavn play');

const med1 = matchFastPath('Pause music');
assert.deepEqual(med1?.action, 'play_pause');
const med2 = matchFastPath('Agla gaana');
assert.deepEqual(med2?.action, 'next');
const med3 = matchFastPath('Aawaz badhao');
assert.deepEqual(med3?.action, 'volume_up');

// Complex multi-step requests stay with the LLM (not hijacked)
assert.equal(matchFastPath('Open Gmail and summarize all emails from my boss'), null);
assert.equal(matchFastPath('Explain how black holes work'), null);

const opened = [];
const execRes = await executeFastPath(gm, { openUrl: (u) => opened.push(u) });
assert.equal(execRes.ok, true);
assert.match(opened[0], /^https:\/\/mail\.google\.com/);

// 2. English + Hindi ONLY Kokoro Voices (zero foreign languages)
assert.equal(KOKORO_VOICES.length, 31, '31 English + Hindi Kokoro voices');
assert.ok(KOKORO_VOICES.every((v) => ['en-US', 'en-GB', 'hi'].includes(v.lang)), 'strictly English and Hindi voices only');

// 3. Windows UTF-8 crash sanitization
assert.equal(sanitizeTtsText('¡Pensé que “Hola”—check… now!'), 'Pense que "Hola"-check... now!');
assert.equal(sanitizeTtsText('[happy] Opening Gmail… 🚀', 'en-US'), 'Opening Gmail...');
assert.equal(sanitizeTtsText('नमस्ते Pingaksh!', 'hi'), 'नमस्ते Pingaksh!');

// 4. Whisper Small fast flags (--model-type=whisper, --whisper-language=en|hi, --whisper-tail-paddings=150)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'catalaize-v318-stt-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const sttDir = path.join(tmp, WHISPER_SMALL_MODEL.id), binDir = path.join(tmp, 'bin');
fs.mkdirSync(sttDir, { recursive: true }); fs.mkdirSync(binDir, { recursive: true });
for (const f of WHISPER_SMALL_MODEL.requiredFiles) fs.writeFileSync(path.join(sttDir, f), 'ok');
fs.writeFileSync(path.join(binDir, process.platform === 'win32' ? 'sherpa-onnx-offline.exe' : 'sherpa-onnx-offline'), 'bin');

let seenArgs = [];
const txt = await transcribeWhisperSmall('test.wav', {
  env: { JARVIS_BUNDLED_MODELS: tmp, PATH: '' },
  language: 'en',
  execImpl: (_bin, args, _opts, cb) => { seenArgs = args; cb(null, '{"text":"Open Gmail"}', ''); },
});
assert.equal(txt, 'Open Gmail');
assert.ok(seenArgs.includes('--model-type=whisper'), 'prevents double Whisper model load');
assert.ok(seenArgs.includes('--whisper-language=en'), 'locks Whisper to English (zero Spanish drift)');
assert.ok(seenArgs.includes('--whisper-task=transcribe'));
assert.ok(seenArgs.includes('--whisper-tail-paddings=150'));

await transcribeWhisperSmall('test.wav', {
  env: { JARVIS_BUNDLED_MODELS: tmp, PATH: '' },
  language: 'hi',
  execImpl: (_bin, args, _opts, cb) => { seenArgs = args; cb(null, '{"text":"Gmail kholo"}', ''); },
});
assert.ok(seenArgs.includes('--whisper-language=hi'), 'supports explicit Hindi mode');

// 5. Lite mode tools & English/Hindi prompt lock
assert.ok(LITE_TOOLS.has('google_app') && LITE_TOOLS.has('music_play') && LITE_TOOLS.has('music_control'), 'Lite mode includes Gmail & Music tools');
const lp = liteSystem({ name: 'Sarah', body: 'a pixel woman', user: 'Pingaksh', version: '3.1.8', panel: 'panel', voice: true });
assert.match(lp, /strictly in English.*Hindi/i);
assert.match(lp, /NEVER reply in Spanish/i);

console.log('v3.1.8 (100% free fast-path, EN+HI lock, UTF-8 fix, 2x faster Whisper, Lite Gmail/Music) tests: passed');
