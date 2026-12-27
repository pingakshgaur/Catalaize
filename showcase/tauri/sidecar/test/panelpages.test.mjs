// The Enterprise 6-section panel: every sidebar button has its pane and render function, legacy clutter
// (About, What's new, Second brain, Updates off) is removed, and Skills & Routines live cleanly inside Memory & Abilities.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const read = (p) => fs.readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const html = read('../../../panel/index.html'), js = read('../../../panel/panel.js');
const navPages = [...html.matchAll(/data-page="([a-z]+)"/g)].map((x) => x[1]);
const panes = [...html.matchAll(/id="pane-([a-z]+)"/g)].map((x) => x[1]);
const PANES = js.match(/const PANES = \{([^}]+)\}/)[1].split(',').map((x) => x.trim().split(':')[0].trim()).filter(Boolean);
assert.deepEqual(navPages, panes, 'a pane per sidebar button, in order');
assert.deepEqual(PANES, navPages, 'a render function per page, in order');
assert.deepEqual(navPages, ['home', 'appearance', 'speaking', 'model', 'memory', 'general'], 'Enterprise 6-section layout');

// Legacy clutter removed from HTML nav and header.
assert.ok(!/nav-about|pane-about|nav-whatsnew|pane-whatsnew|nav-secondbrain|pane-secondbrain|head-update/.test(html), 'no legacy clutter in panel HTML');
assert.ok(!/aboutPage|function maker|const KEN\b|show\('about'/.test(js), 'no About render code');
// Window controls & live orb status exist in header.
assert.ok(/id="win-min"/.test(html) && /id="win-max"/.test(html) && /id="win-close"/.test(html), 'native window controls present');
assert.ok(/id="orb-pill"/.test(html) && /id="orb-toggle"/.test(html), 'orb status pill and wake/rest toggle present');
// Help links stay in System (generalPage).
assert.match(js, /group\('Help', null, null,[^]*Save diagnostics/);

// Legacy routes fall back cleanly without throwing.
const guard = js.match(/if \(!PANES\[name\]\) name = [^;]+;/)[0];
const show = vm.runInNewContext(`(name) => { ${guard} return name; }`, { PANES: Object.fromEntries(PANES.map((k) => [k, 1])) });
assert.equal(show('about'), 'home');
assert.equal(show('settings'), 'model');
assert.equal(show('home'), 'home');
console.log('panel pages tests: passed');
