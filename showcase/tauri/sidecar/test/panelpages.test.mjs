// Catalaize 2.0.0 Enterprise Panel: 6 sidebar sections + [User Name] Profile Control Center + Onboarding wizard,
// NO Maximize button (aspect-ratio locked window), zero legacy clutter.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const read = (p) => fs.readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const html = read('../../../panel/index.html'), js = read('../../../panel/panel.js');
const navPages = [...html.matchAll(/data-page="([a-z]+)"/g)].map((x) => x[1]);
const panes = [...html.matchAll(/id="pane-([a-z]+)"/g)].map((x) => x[1]);
const PANES = js.match(/const PANES = \{([^}]+)\}/)[1].split(',').map((x) => x.trim().split(':')[0].trim()).filter(Boolean);
assert.deepEqual(navPages, ['home', 'appearance', 'speaking', 'model', 'apps', 'memory', 'general', 'updates'], 'Enterprise 8-section sidebar including Connected Apps & Past Updates');
assert.deepEqual(panes, [...navPages, 'profile'], 'each sidebar page plus [User Name] profile pane exists');
assert.deepEqual(PANES, panes, 'a render function per pane, in order');

// Legacy clutter removed from HTML nav and header.
assert.ok(!/nav-about|pane-about|nav-whatsnew|pane-whatsnew|nav-secondbrain|pane-secondbrain|head-update/.test(html), 'no legacy clutter in panel HTML');
assert.ok(!/aboutPage|function maker|const KEN\b|show\('about'/.test(js), 'no About render code');
// Maximize button REMOVED (aspect-ratio locked window), Minimize + Close kept.
assert.ok(/id="win-min"/.test(html) && /id="win-close"/.test(html), 'minimize and close window controls present');
assert.ok(!/id="win-max"/.test(html), 'Maximize button removed (aspect-ratio locked)');
// [User Name] profile button, Onboarding shell, and live orb status present.
assert.ok(/id="profile-btn"/.test(html) && /id="profile-name"/.test(html), '[User Name] profile button present');
assert.ok(/id="onboard-shell"/.test(html), 'interactive Onboarding wizard shell present');
assert.ok(/id="orb-pill"/.test(html) && /id="orb-toggle"/.test(html), 'orb status pill and wake/rest toggle present');
// Help links stay in System (generalPage).
assert.match(js, /group\('Windows Integration & Help', null, null,[^]*Save diagnostics/);

// Legacy routes fall back cleanly without throwing.
const guard = js.match(/if \(!PANES\[name\]\) name = [^;]+;/)[0];
const show = vm.runInNewContext(`(name) => { ${guard} return name; }`, { PANES: Object.fromEntries(PANES.map((k) => [k, 1])) });
assert.equal(show('about'), 'home');
assert.equal(show('settings'), 'model');
assert.equal(show('profile'), 'profile');
assert.equal(show('home'), 'home');
console.log('panel pages tests: passed');
