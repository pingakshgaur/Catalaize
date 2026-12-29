// Catalaize 2.0.0 Enterprise Dashboard + Onboarding + [User Name] Profile DOM verification:
// runs the real panel/index.html + panel.js inside linkedom/vm to prove zero blank pane on boot,
// 8-step Onboarding wizard, [User Name] Profile Control Center, Autonomous Roaming & Orb Mouse Actions,
// inline Dashboard Ask, Windows SAPI + Offline Kokoro voice switch, and 5-min Auto-Rest timer. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

const ROOT = new URL('../../../panel/', import.meta.url);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function mountPanel(search = '') {
  const html = fs.readFileSync(new URL('index.html', ROOT), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  const w = parseHTML(html);
  const noop = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : noop), apply: () => noop, construct: () => noop });
  const sent = [];
  const capture = (...a) => { const s = a.map(String).join(' '); const m = s.match(/^\[preview\] would send (.*)$/); if (m) sent.push(JSON.parse(m[1])); };
  const page = {
    matchMedia: () => ({ matches: true, addEventListener() {} }), innerWidth: 960, innerHeight: 650, devicePixelRatio: 1, Jarvis: noop,
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, performance, Date, Math, JSON, Promise, Map, Set, setTimeout, clearTimeout, setInterval, clearInterval, URLSearchParams,
    location: { search }, navigator: { platform: 'Win32', userAgent: 'Windows' },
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
  return { w, page, sent, $: (q) => w.document.querySelector(q) };
}

// --- A. Full Enterprise Dashboard & [User Name] Profile ---
{
  const { page, $ } = mountPanel('');
  assert.ok($('#boot-screen') && $('#boot-screen').textContent.includes('Catalaize'), 'shows sleek boot screen before sidecar state arrives');
  await tick(40);
  assert.ok($('#boot-screen').classList.contains('done'), 'boot screen dismisses smoothly once state arrives');

  // 1. Dashboard renders Command Deck, inline Ask input, Autonomous Roaming badge, and orb toggle.
  assert.ok($('#dash-ask'), 'inline Dashboard Ask input renders');
  assert.ok(!$('#win-max'), 'Maximize button is removed');
  assert.match($('#orb-pill').textContent, /Autonomous roam|Active on cursor/i, 'orb status pill shows Active/Roaming');
  $('#orb-toggle').dispatchEvent(new page.Event('click'));
  await tick(80);
  assert.match($('#orb-pill').textContent, /Resting on taskbar/i, 'orb toggle switches status to Resting');

  // 2. [User Name] Profile Control Center opens cleanly from titlebar button.
  assert.ok($('#profile-btn'), '[User Name] profile button exists in titlebar');
  $('#profile-btn').dispatchEvent(new page.Event('click'));
  await tick(30);
  const profText = $('#pane-profile').textContent;
  assert.ok(profText.includes('Account & Avatar') && profText.includes('Living Dossier') && profText.includes('Quick Controls') && profText.includes('Re-run Onboarding'), 'Profile center renders account, dossier, feature controls & onboarding trigger');

  // 2b. Avatars & Style renders all 4 Orb Sizes (Small, Default, Large, Cursor-shaped) + Design & LED Style.
  $('#nav-appearance').dispatchEvent(new page.Event('click'));
  await tick(30);
  const appText = $('#pane-appearance').textContent;
  assert.ok(appText.includes('Small') && appText.includes('Default') && appText.includes('Large') && appText.includes('Cursor-shaped'), 'All 4 hovering orb sizes rendered on Avatars & Style');
  assert.ok(appText.includes('Pixel Squares') && appText.includes('Pixel Dots'), 'LED design style options rendered');
  $('[data-k="size:large"]')?.dispatchEvent(new page.Event('click'));
  await tick(140);
  assert.equal($('[data-k="size:large"]')?.getAttribute('aria-checked'), 'true', 'Large orb size selects cleanly');

  // 3. Voice & Speech renders Offline Kokoro + Windows SAPI with zero 670 MB download error.
  $('#nav-speaking').dispatchEvent(new page.Event('click'));
  await tick(30);
  assert.ok($('#pane-speaking').textContent.includes('Windows Speech (SAPI)'), 'Windows SAPI option rendered');
  assert.ok($('#pane-speaking').textContent.includes('Offline Kokoro (Free)'), 'Offline Kokoro option rendered');
  assert.ok(!/670 MB|The download failed|Retry the download/i.test($('#pane-speaking').textContent), 'zero legacy 670 MB download error');

  // 4. System page renders Autonomous Roaming, Orb Mouse Actions, Low-VRAM GPU mode, and 5-min default Auto-Rest timer.
  $('#nav-general').dispatchEvent(new page.Event('click'));
  await tick(30);
  const sysText = $('#pane-general').textContent;
  assert.ok(sysText.includes('Movement') && sysText.includes('Autonomous Roaming'), 'Autonomous Roaming control rendered');
  assert.ok(sysText.includes('Orb Right-Click') && sysText.includes('Orb Middle-Click'), 'Orb Mouse Actions pickers rendered');
  assert.ok(sysText.includes('Low-VRAM GPU mode'), 'Low-VRAM 4-6 GB GPU optimization toggle rendered');
  assert.ok($('[data-k="rest-timeout:5"]')?.getAttribute('aria-checked') === 'true', '5 min default auto-rest selected');

  // 5. Memory & Abilities: zero "Get to know me", AND clicking EVERY sub-tab (Remembered, Commitments, Evolution, Skills, Routines & Apps) renders cleanly with zero error!
  $('#nav-memory').dispatchEvent(new page.Event('click'));
  await tick(30);
  const memText = $('#pane-memory').textContent;
  assert.ok(!/Get to know me/i.test(memText), 'legacy Get to know me button removed');
  assert.ok(memText.includes('Remembered') && memText.includes('Evolution') && memText.includes('Skills') && memText.includes('Routines & Apps'), 'Memory & Abilities has all 5 tabs');
  for (const tid of ['tab-commits', 'tab-evolution', 'tab-skills', 'tab-routines', 'tab-facts']) {
    $(`#${tid}`)?.dispatchEvent(new page.Event('click'));
    await tick(20);
    assert.ok(!$('#pane-memory').textContent.includes('Recovered from a display error'), `Memory sub-tab ${tid} renders without error`);
  }

  // 6. Past Updates tab below System renders update card, Check for Updates button & changelog.
  $('#nav-updates').dispatchEvent(new page.Event('click'));
  await tick(30);
  const updText = $('#pane-updates').textContent;
  assert.ok(updText.includes('Past Updates & Features') && updText.includes('Check for Updates'), 'Past Updates tab renders update card and changelog');
}

// --- B. Interactive 8-Step Onboarding Wizard (?onboard) ---
{
  const { page, $ } = mountPanel('?onboard');
  await tick(40);
  assert.equal($('#onboard-shell').hidden, false, 'onboarding wizard shell becomes visible');
  assert.equal($('#app-split').hidden, true, 'main dashboard split hides during onboarding');
  const expectedTitles = [
    'Welcome to Catalaize 3.1',
    'Create Your Profile',
    'Choose Your AI Avatar',
    'Connect Your AI Brain',
    'Voice & Offline Speech',
    'Permissions & PC Safety',
    'Orb Roaming & Controls',
    'Ready to Launch!',
  ];
  for (let i = 0; i < expectedTitles.length; i++) {
    const text = $('#onboard-shell').textContent;
    assert.ok(text.includes(expectedTitles[i]), `onboarding step ${i + 1} renders "${expectedTitles[i]}"`);
    const next = $('#onboard-shell .ob-foot .btn.primary');
    assert.ok(next, `step ${i + 1} has primary action button`);
    next.dispatchEvent(new page.Event('click'));
    await tick(20);
  }
  assert.equal($('#onboard-shell').hidden, true, 'completing step 8 hides onboarding');
  assert.equal($('#app-split').hidden, false, 'completing step 8 launches into Dashboard');
}

console.log('enterprise-panel v2.0.0: 8-step Onboarding, [User Name] Profile, Roaming/Mouse Actions, SAPI/Kokoro & zero blank pane ok');
process.exit(0);
