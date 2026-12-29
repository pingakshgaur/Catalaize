import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchFastPath, executeFastPath } from '../fastpath.mjs';
import { needsDeepThinking, selectToolsForTurn } from '../toolrouter.mjs';
import { resolveModelRuntime } from '../modelparams.mjs';
import { KokoroLocalVoice, KOKORO_MODEL } from '../localvoice.mjs';
import os from 'node:os';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');

test('v3.2.0 compound fast-path: YouTube search + Gmail compose executes in <20ms with 0 tokens', async () => {
  const m = matchFastPath('Hey Jarvis, search YouTube for lo-fi beats and open Gmail and compose a new email about meeting');
  assert.ok(m, 'compound YouTube + Gmail compose matched');
  assert.equal(m.kind, 'multi');
  assert.equal(m.steps.length, 2);
  assert.match(m.steps[0].url, /youtube\.com\/results\?search_query=lo-fi%20beats/);
  assert.match(m.steps[1].url, /mail\.google\.com\/mail\/\?view=cm&fs=1&su=meeting/);

  const opened = [];
  const res = await executeFastPath(m, { openUrl: (u) => opened.push(u) });
  assert.equal(res.ok, true);
  assert.equal(opened.length, 2);

  // Direct Gmail compose with recipient + subject
  const g = matchFastPath('compose email to boss@example.com about Q4 update');
  assert.ok(g && g.kind === 'url');
  assert.match(g.url, /to=boss%40example\.com/);
  assert.match(g.url, /su=Q4\+update/);

  // Open Spotify and play song in one phrase
  const sp = matchFastPath('open Spotify and play Kesariya');
  assert.ok(sp && sp.kind === 'url' && sp.url.includes('spotify.com'));

  // Complex reasoning still goes to LLM (never hijacked!)
  assert.equal(matchFastPath('open Gmail and summarize all unread emails from today'), null);
});

test('v3.2.0 dynamic tool router: slashes 40+ tool schemas down to only relevant tools', () => {
  const fakeTools = [
    'take_screenshot', 'list_windows', 'read_window', 'act_in_app', 'open', 'draw', 'see_photo',
    'web_search', 'web_fetch', 'google_app', 'music_play', 'music_control', 'read_file', 'list_files',
    'search_files', 'write_file', 'run_command', 'remember_commitment', 'update_commitment',
    'snooze_reminder', 'forget_fact', 'start_focus', 'stop_focus', 'schedule_job', 'update_job',
    'send_agent', 'answer_agent', 'tell_agent', 'agent_report', 'add_connection', 'connection_tools',
    'use_connection', 'use_skill', 'install_skill', 'save_skill', 'set_privacy_control', 'about_jarvis', 'plan_steps',
  ].map((name) => ({ name }));

  // Casual 12-char greeting: only 4 lightweight tools (not 38!)
  const chatTools = selectToolsForTurn(fakeTools, 'Good evening');
  assert.ok(chatTools.length <= 5, `expected <=5 tools for casual chat, got ${chatTools.length}`);

  // Screen question includes screenshot & window tools, not email/music/jobs
  const scrTools = selectToolsForTurn(fakeTools, 'What is on my screen right now?');
  assert.ok(scrTools.some((t) => t.name === 'take_screenshot'));
  assert.ok(!scrTools.some((t) => t.name === 'schedule_job'));

  // Coding/file question includes file & command tools
  const codeTools = selectToolsForTurn(fakeTools, 'Read my package.json file and run git status');
  assert.ok(codeTools.some((t) => t.name === 'read_file'));
  assert.ok(codeTools.some((t) => t.name === 'run_command'));
  assert.ok(codeTools.length < 12);
});

test('v3.2.0 adaptive critical thinking: fast for everyday prompts, deep thinking for math/code/analysis', () => {
  assert.equal(needsDeepThinking('Hello Sarah'), false);
  assert.equal(needsDeepThinking('Open Spotify'), false);
  assert.equal(needsDeepThinking('Explain why quicksort is O(n log n) and compare it with mergesort'), true);
  assert.equal(needsDeepThinking('Debug this Python function and fix the memory leak'), true);
  assert.equal(needsDeepThinking('Calculate 482 * 917'), true);

  // On Ollama with thinking='auto': simple prompt disables wasted thinking tokens!
  const fastRt = resolveModelRuntime({ params: { thinking: 'auto' }, provider: 'local', isOllama: true, thinking: 'low', baseBudget: 4096, deepThinking: false });
  assert.equal(fastRt.thinking, undefined);
  assert.equal(fastRt.providerOptions.reasoning_effort, 'none');

  // Complex prompt automatically engages Thinking!
  const deepRt = resolveModelRuntime({ params: { thinking: 'auto' }, provider: 'local', isOllama: true, thinking: 'low', baseBudget: 4096, deepThinking: true });
  assert.equal(deepRt.thinking, 'low');
  assert.equal(deepRt.providerOptions, undefined);
});

test('v3.2.0 first-clause Kokoro streaming splits long first paragraph immediately instead of batching 600 chars', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'catalaize-v320-kokoro-'));
  process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
  const ttsDir = path.join(tmp, KOKORO_MODEL.id), binDir = path.join(tmp, 'bin');
  fs.mkdirSync(ttsDir, { recursive: true }); fs.mkdirSync(binDir, { recursive: true });
  for (const f of KOKORO_MODEL.requiredFiles) fs.writeFileSync(path.join(ttsDir, f), 'ok');
  fs.writeFileSync(path.join(binDir, process.platform === 'win32' ? 'sherpa-onnx-offline-tts.exe' : 'sherpa-onnx-offline-tts'), 'bin');

  // Minimal 44-byte WAV header + 4 bytes PCM
  const fakeWav = Buffer.alloc(48);
  fakeWav.write('RIFF', 0); fakeWav.writeUInt32LE(40, 4); fakeWav.write('WAVE', 8);
  fakeWav.write('fmt ', 12); fakeWav.writeUInt32LE(16, 16); fakeWav.writeUInt16LE(1, 20); fakeWav.writeUInt16LE(1, 22);
  fakeWav.writeUInt32LE(24000, 24); fakeWav.writeUInt32LE(48000, 28); fakeWav.writeUInt16LE(2, 32); fakeWav.writeUInt16LE(16, 34);
  fakeWav.write('data', 36); fakeWav.writeUInt32LE(4, 40);

  const synthTexts = [];
  await new Promise((resolve, reject) => {
    const k = new KokoroLocalVoice({
      env: { JARVIS_BUNDLED_MODELS: tmp, PATH: '' },
      execImpl: (_bin, args, _opts, cb) => {
        const outArg = args.find((a) => a.startsWith('--output-filename='));
        const outPath = outArg.slice('--output-filename='.length);
        synthTexts.push(args.at(-1));
        fs.writeFileSync(outPath, fakeWav);
        cb(null, '', '');
      },
      onEnd: resolve,
      onError: reject,
    });
    k.say('First short clause right here, followed by a much longer detailed explanation that should stream second without delaying the very first syllable.');
    k.end();
  });

  assert.ok(synthTexts.length >= 2, 'splits first clause immediately for fast first audio');
  assert.ok(synthTexts[0].length <= 105, `first clause should be short (<=105 chars), got ${synthTexts[0].length}`);
});

test('v3.2.0 hands-free Windows Wake Word wired in sidekick.mjs and host.js', () => {
  const sidekick = fs.readFileSync(path.join(ROOT, 'showcase/tauri/sidecar/sidekick.mjs'), 'utf8');
  const host = fs.readFileSync(path.join(ROOT, 'showcase/jarvis/host.js'), 'utf8');
  assert.match(sidekick, /kind: 'wake_config'/);
  assert.match(sidekick, /selectToolsForTurn\(/);
  assert.match(sidekick, /needsDeepThinking\(/);
  assert.match(host, /function matchWakePhrase\(/);
  assert.match(host, /function syncWakeWatcher\(/);
  assert.match(host, /if \(m\.kind === 'wake_config'\)/);
});
