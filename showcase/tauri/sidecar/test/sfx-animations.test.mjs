// Verifies that every synthesized SFX in showcase/jarvis/sfx.js executes cleanly on a mock Web Audio graph,
// and that EVERY animation SFX name invoked across agent.js, 10-dither.js, host.js, ink.js, and panel.js
// exists in sfx.js (zero broken or silent sound names!). Run: node test/sfx-animations.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const read = (p) => fs.readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

// Minimal Web Audio mock that verifies oscillators, gains, filters, and buffers wire without throwing.
let voicesCreated = 0;
function makeAudioContext() {
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect() {}, start() { voicesCreated++; }, stop() {}, setPeriodicWave() {}, type: 'sine', frequency: param(), gain: param(), Q: param(), buffer: null });
  return {
    state: 'running',
    sampleRate: 44100,
    currentTime: 10,
    destination: {},
    resume: () => Promise.resolve(),
    createBiquadFilter: node,
    createGain: node,
    createOscillator: node,
    createBufferSource: node,
    createPeriodicWave: () => ({}),
    createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len) }),
  };
}

const win = { Jarvis: {}, JARVIS_AUTOSOUND: true, __TAURI__: { core: {} } };
const ctx = {
  window: win,
  localStorage: { getItem: () => 'on', setItem() {} },
  AudioContext: function () { return makeAudioContext(); },
  Float32Array, Math, Object, Array, Number, String, Promise,
  addEventListener() {}, removeEventListener() {},
};
vm.runInNewContext(read('../../../jarvis/sfx.js'), ctx);

const names = new Set(win.Jarvis.sfx.names);
const REQUIRED = [
  'keychunk', 'clickpulse', 'combo', 'combo_max', 'roam_glide', 'park_sleep', 'wake_hop', 'ring_pulse',
  'badge_on', 'badge_off', 'badge_mode', 'menu_open', 'menu_close', 'menu_pick',
  'size_small', 'size_default', 'size_large', 'size_cursor', 'style_squares', 'style_dots',
  'look_switch', 'tab_switch', 'step_next', 'step_back', 'launch_fanfare', 'hologram_3d',
];
for (const n of REQUIRED) assert.ok(names.has(n), `required animation SFX "${n}" is synthesized in sfx.js`);

// Synthesize every single sound in sfx.js and verify voices are scheduled cleanly.
for (const n of names) {
  const before = voicesCreated;
  win.Jarvis.sfx.play(n, n === 'combo' ? 5 : 1);
  assert.ok(voicesCreated > before, `SFX "${n}" synthesizes at least one audio voice`);
}

// Static audit: every hardcoded SFX call across our animation files must resolve to a real sound in sfx.js!
const SOURCES = [
  ['agent.js', read('../../../jarvis/agent.js')],
  ['10-dither.js', read('../../../jarvis/10-dither.js')],
  ['host.js', read('../../../jarvis/host.js')],
  ['ink.js', read('../../../jarvis/ink.js')],
  ['panel.js', read('../../../panel/panel.js')],
];
const PAT = /\b(?:k\.S|sfx\.play|playSfx|sfx)\(\s*'([a-z0-9_]+)'/g;
for (const [file, src] of SOURCES) {
  for (const m of src.matchAll(PAT)) {
    assert.ok(names.has(m[1]), `${file}: SFX "${m[1]}" must exist in sfx.js`);
  }
}
console.log(`sfx-animations tests: ${names.size} synthesized sounds verified & all animation call sites matched ok`);
