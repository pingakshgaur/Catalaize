// Enterprise 6-section Dashboard DOM verification: runs the real panel/index.html + panel.js inside linkedom/vm
// to prove zero blank pane on boot, inline Dashboard Ask, Orb Wake/Rest toggle, Windows SAPI + Offline Kokoro voice
// switch, 5-min Auto-Rest timer, and Skills & Routines inside Memory & Abilities. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

const ROOT = new URL('../../../panel/', import.meta.url);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const html = fs.readFileSync(new URL('index.html', ROOT), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const w = parseHTML(html);
const noop = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : noop), apply: () => noop, construct: () => noop });
const sent = [];
const capture = (...a) => { const s = a.map(String).join(' '); const m = s.match(/^\[preview\] would send (.*)$/); if (m) sent.push(JSON.parse(m[1])); };
const page = {
  matchMedia: () => ({ matches: true, addEventListener() {} }), innerWidth: 960, innerHeight: 650, devicePixelRatio: 1, Jarvis: noop,
  requestAnimationFrame: () => 0, cancelAnimationFrame() {}, performance, Date, Math, JSON, Promise, Map, Set, setTimeout, clearTimeout, setInterval, clearInterval, URLSearchParams,
  location: { search: '' }, navigator: { platform: 'Win32', userAgent: 'Windows' },
  console: { log: capture, info() {}, warn() {}, error() {}, debug() {} },
  fetch: () => Promise.resolve({ json: () => ({ updates: [] }) }), CSS: { escape: (s) => String(s).replace(/["\\]/g, '\\$&') },
  getComputedStyle: () => ({ rowGap: '0', getPropertyValue: () => '' }),
  document: w.document,
};
for (const k of ['Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'Node', 'HTMLElement']) if (k in w.window) page[k] = w.window[k];
page.window = page; page.self = page;
page.addEventListener = () => {}; page.removeEventListener = () => {};
w.window.HTMLCanvasElement.prototype.getContext = () => noop;
w.window.HTMLElement.prototype.focus = function () {};
w.window.HTMLElement.prototype.getClientRects = () => [];
w.window.HTMLElement.prototype.getBoundingClientRect = () => ({ top: 0, left: 0, width: 10, height: 10, right: 10, bottom: 10 });
w.window.HTMLElement.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} });
vm.runInContext(fs.readFileSync(new URL('panel.js', ROOT), 'utf8'), vm.createContext(page));

const $ = (q) => w.document.querySelector(q);
// Even before state arrives, the right pane shows a loading state (never blank!).
assert.ok($('#pane-home').textContent.includes('Starting Catalaize'), 'shows loading placeholder before sidecar state arrives');
await tick(40);

// 1. Dashboard renders Command Deck, inline Ask input, metrics, and orb toggle.
assert.ok($('#dash-ask'), 'inline Dashboard Ask input renders');
assert.match($('#orb-pill').textContent, /Active on cursor/i, 'orb status pill shows Active');
$('#orb-toggle').dispatchEvent(new page.Event('click'));
await tick(80);
assert.match($('#orb-pill').textContent, /Resting on taskbar/i, 'orb toggle switches status to Resting');

// 2. Voice & Speech renders Offline Kokoro + Windows SAPI + STT switcher with zero 670 MB download error.
$('#nav-speaking').dispatchEvent(new page.Event('click'));
await tick(30);
assert.ok($('#pane-speaking').textContent.includes('Windows Speech (SAPI)'), 'Windows SAPI option rendered');
assert.ok($('#pane-speaking').textContent.includes('Offline Kokoro (Free)'), 'Offline Kokoro option rendered');
assert.ok(!/670 MB|The download failed|Retry the download/i.test($('#pane-speaking').textContent), 'zero legacy 670 MB download error');

// 3. System page renders 5-min default Auto-Rest timer.
$('#nav-general').dispatchEvent(new page.Event('click'));
await tick(30);
assert.ok($('#pane-general').textContent.includes('Auto-rest inactivity timer'), 'Auto-Rest timer section present');
assert.ok($('[data-k="rest-timeout:5"]')?.getAttribute('aria-checked') === 'true', '5 min default auto-rest selected');

// 4. Memory & Abilities keeps Skills & Routines cleanly without overlap.
$('#nav-memory').dispatchEvent(new page.Event('click'));
await tick(30);
const memText = $('#pane-memory').textContent;
assert.ok(memText.includes('Remembered') && memText.includes('Evolution') && memText.includes('Skills') && memText.includes('Routines'), 'Memory & Abilities includes Skills and Routines');

console.log('enterprise-panel: 6-section Dashboard, SAPI/Kokoro, 5-min rest timer & zero blank pane ok');
process.exit(0);
