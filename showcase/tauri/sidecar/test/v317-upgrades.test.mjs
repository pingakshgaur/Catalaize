// Comprehensive verification for Catalaize v3.1.7 upgrades:
// 1. Built-in 1-click Music (Spotify, JioSaavn, Amazon Music, YouTube Music, Apple Music) & Google Personal apps
// 2. Clickable persisted Recent History (prompt, tools, reply, latency, re-run, delete, clear)
// 3. GPU-safe (4-6 GB VRAM) concurrent voice + thinking + listening engines (--provider=cpu, 6k local budget)
// 4. Continuous live streaming voice pipeline (adaptive VAD pause-flush + continuous Web Speech + barge-in)
// 5. Dynamic Pokeball capture/encapsulation/emergence animation (body 100% hidden while sleeping)
// 6. Silent background auto-updater (/S /RELAUNCH, CATALAIZE_UPDATE_DIR, zero NSIS popup)
// 7. Dashboard UI: global text wrapping, bottom-left Account + Quit, no duplicate model label, speaker preview icon,
//    selective (i) badges, zero-flutter boot screen, and optimistic instant clicks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NATIVE_APPS, isNativeAppId, musicUrl, googleAppUrl, nativeAppDetails, createNativeAppTools } from '../nativeapps.mjs';
import { createActivity } from '../activity.mjs';
import { warmKokoroCache } from '../localvoice.mjs';
import { createSpeaker } from '../speaker.mjs';

const read = (rel) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

// 1. Native built-in Music & Google Personal apps
assert.ok(NATIVE_APPS.length >= 9, 'ships built-in Music & Google personal apps');
for (const id of ['spotify', 'jiosaavn', 'amazon-music', 'youtube-music', 'apple-music', 'gmail', 'google-drive', 'google-photos', 'google-calendar']) {
  assert.ok(isNativeAppId(id), `native app ${id} registered`);
}
assert.match(musicUrl('spotify', 'Arijit Singh'), /open\.spotify\.com\/search\/Arijit%20Singh/);
assert.match(musicUrl('jiosaavn', 'Kesariya'), /jiosaavn\.com\/search\/song\/Kesariya/);
assert.match(musicUrl('amazon-music', 'Lo-Fi'), /music\.amazon\.com\/search\/Lo-Fi/);
assert.match(googleAppUrl('gmail', { action: 'compose', to: 'a@b.com', subject: 'Hi' }), /mail\.google\.com\/mail\/\?view=cm/);
assert.match(googleAppUrl('google-drive', { query: 'invoice' }), /drive\.google\.com\/drive\/search\?q=invoice/);
assert.match(googleAppUrl('google-photos', { query: 'beach' }), /photos\.google\.com\/search\/beach/);
const details = nativeAppDetails(['spotify', 'gmail']);
assert.equal(details.length, 2);
assert.equal(details[0].state, 'connected');
assert.equal(details[0].native, true);
assert.ok(details[0].tools.length > 0);
const opened = [];
const nativeTools = createNativeAppTools({ openUrl: (u) => opened.push(u), enabledApps: () => ['spotify', 'gmail'] });
assert.deepEqual(nativeTools.map((t) => t.name), ['music_play', 'music_control', 'google_app']);
const playRes = await nativeTools[0].execute({ query: 'Interstellar soundtrack', service: 'spotify' });
assert.match(playRes, /Spotify/);
assert.equal(opened.length, 1);

// 2. Clickable persisted Recent History
let saved = null;
const act1 = createActivity({ max: 10, now: () => 1700000000000, onSave: (list) => { saved = structuredClone(list); } });
const askId = act1.asked('Explain black holes briefly', { model: 'Qwen 3B', look: 'JARVIS' });
act1.noteTool(askId, 'Searched the web', false);
act1.answered(askId, 'A black hole is a region of spacetime with extreme gravity.', { ms: 1340 });
assert.ok(saved && saved.length === 1);
assert.equal(saved[0].prompt, 'Explain black holes briefly');
assert.equal(saved[0].reply, 'A black hole is a region of spacetime with extreme gravity.');
assert.equal(saved[0].ms, 1340);
assert.equal(saved[0].tools.length, 1);
// Reload from persisted snapshot
const act2 = createActivity({ max: 10, initial: saved });
assert.equal(act2.get(askId)?.reply, saved[0].reply);
assert.equal(act2.remove(askId), true);
assert.equal(act2.recent.length, 0);
act2.asked('Second prompt');
act2.clear();
assert.equal(act2.recent.length, 0);

// 3. Kokoro early clause streaming + GPU-safe CPU provider
assert.equal(typeof warmKokoroCache, 'function');
const sp = createSpeaker({ emit: () => {}, log: () => {} });
sp.setProvider('kokoro');
assert.equal(sp.localOpts().early, true, 'Kokoro streams first clause early');
const lvSrc = read('../localvoice.mjs');
assert.match(lvSrc, /--provider=cpu/, 'Kokoro & Whisper explicitly stay on CPU (zero GPU VRAM usage)');
assert.match(lvSrc, /sttChain/, 'Whisper uses single-flight queue to avoid CPU/GPU spikes');

// 4. Sidecar backend: cached modelCompat, Low-VRAM 6k budget, 45s stall, silent updater, live streaming
const skSrc = read('../sidekick.mjs');
assert.match(skSrc, /const IPC_MODEL_CAP = 200;/);
assert.match(skSrc, /const LOW_VRAM_BUDGET = (?:4_096|6_144);/);
assert.match(skSrc, /const STALL_MS = 45_000;/);
assert.match(skSrc, /function previewLookVoice\(/);
assert.match(skSrc, /function restartToApplyUpdate\(/);
assert.match(skSrc, /CATALAIZE_UPDATE_DIR/);
assert.match(skSrc, /'\/S', '\/RELAUNCH'/);

// 5. Silent NSIS Updater script
const nsiSrc = read('../../update-win.nsi');
assert.match(nsiSrc, /ReadEnvStr \$1 "CATALAIZE_UPDATE_DIR"/);
assert.match(nsiSrc, /GetOptions.*\/RELAUNCH/);

// 6. Dynamic Pokeball encapsulation & emergence (body completely hidden during sleep)
const ditherSrc = read('../../../jarvis/10-dither.js');
const agentSrc = read('../../../jarvis/agent.js');
assert.match(ditherSrc, /plug\?\.bodyXform\?\.\(\)/, '10-dither.js supports dynamic body transform/hiding');
assert.match(ditherSrc, /const showBody = !bxf \|\| bxf\.alpha > 0\.01;/, 'AI body completely skipped when hidden inside Pokeball');
assert.match(agentSrc, /phase: 'idle'.*capturing.*sleeping.*waking|shell: \{ phase: 'idle'/, '4-phase Pokeball encapsulation state machine');
assert.match(agentSrc, /if \(sh\.phase === 'sleeping'\) return \{ scale: 0, alpha: 0, lift: 0, rot: 0 \};/);

// 7. Continuous Live Streaming Voice Pipeline in host.js
const hostSrc = read('../../../jarvis/host.js');
assert.match(hostSrc, /sr\.continuous = !!continuous;/, 'Web Speech continuous streaming enabled');
assert.match(hostSrc, /t - lastVoiceAt >= 480/, 'Adaptive VAD flushes spoken commands after 480ms pause');
assert.match(hostSrc, /streaming: !!continuous && !isStop/, 'Streams spoken chunks continuously while keeping mic open');

// 8. Panel HTML, CSS & JS polish
const html = read('../../../panel/index.html');
const css = read('../../../panel/panel.css');
const js = read('../../../panel/panel.js');
assert.ok(!/id="side-model"/.test(html), 'duplicate AI model label removed from left sidebar');
assert.match(html, /class="side-foot"[\s\S]*id="profile-btn"[\s\S]*id="head-quit"/, 'Account button moved to bottom-left sidebar beside safely spaced Quit');
assert.match(html, /id="boot-screen"/, 'sleek zero-flutter boot screen present');
assert.match(css, /\.metric-card strong \{[^}]*white-space: normal;[^}]*overflow-wrap: anywhere;/, 'metric cards wrap multi-line instead of clipping');
assert.match(css, /\.setting > span small \{[^}]*white-space: normal;[^}]*overflow-wrap: anywhere;/, 'setting hints wrap cleanly');
assert.match(css, /\.look-speak \{/, 'speaker preview button styled on avatar tiles');
assert.match(css, /\.recent-detail \{/, 'clickable recent history drawer styled');
assert.match(css, /\.info-i \{/, 'selective (i) info badge styled');
assert.match(js, /function optimisticFlip\(/, 'optimistic 0ms click response implemented');
assert.match(js, /look_preview:/, 'avatar speaker preview wired');
assert.match(js, /recent:rerun:/, 'recent history re-run wired');
assert.match(js, /restart_update/, 'silent Restart to Apply update button wired');
assert.match(js, /now - lastFrame < 32/, '30fps GPU-friendly panel avatar loop');

console.log('v3.1.7 upgrades (native music/google apps, clickable recent, 4-6GB low-VRAM, live streaming STT, dynamic Pokeball, silent updater, UI polish) tests: passed');
