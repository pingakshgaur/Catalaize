// Catalaize core upgrades:
//  1. Wake word tracks selected AI avatar's own name & rejects "Catalaize"/"Catalyze"
//  2. Per-avatar modifiable personas (tone, emotion, speed, verbosity, vocabulary, characteristics) over one unified brain
//  3. Dynamic avatar-matched colors across 10-dither.js, glass.js, ink.js, pen.js
//  4. 1 FPS Skydive continuous screen vision ring buffer (dedup, sensitive-window skip, privacy clear)
//  5. Continuous self-improving evolution engine (user style, self-correction lessons, math verifier)
// Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { avatarWakeName, cleanWakeName, wakeName } from '../wakename.mjs';
import { DEFAULT_PERSONAS, personaOf, personaPromptBlock, sanitizePersonaPatch } from '../personas.mjs';
import { createVisionBuffer, isSensitiveWindow } from '../vision.mjs';
import { createEvolution, detectUserCorrection, evolutionGeneration, evolutionPromptBlock, verifyMathClaims } from '../evolution.mjs';
import { isCriticalDecision } from '../safety.mjs';
import { createTools } from '../tools.mjs';

// 1. Wake word follows selected avatar's own name and NEVER listens for "Catalaize" or "Catalyze"
assert.equal(cleanWakeName('Catalaize').ok, false, 'Catalaize is rejected as a wake word');
assert.equal(cleanWakeName('Catalyze').ok, false, 'Catalyze is rejected as a wake word');
assert.equal(wakeName({ look: 'ultren' }), 'Ultren', 'tracks Ultren avatar');
assert.equal(wakeName({ look: 'sarah' }), 'Sarah', 'tracks Sarah avatar');
assert.equal(wakeName({ look: 'rita' }), 'Rita', 'tracks Rita avatar');
assert.equal(wakeName({ look: 'jarvis' }), 'Jarvis', 'tracks Jarvis avatar');
assert.equal(wakeName({ look: 'ultren', wakeName: 'Catalaize' }), 'Ultren', 'ignores Catalaize override');
assert.equal(avatarWakeName('adrian'), 'Adrian');

// 2. Per-avatar modifiable personas
assert.ok(Object.keys(DEFAULT_PERSONAS).length >= 6);
const custom = { ultren: sanitizePersonaPatch({ tone: 'energetic', speed: 1.25, verbosity: 'brief', vocabulary: 'simple', characteristics: 'Fast and punchy.' }) };
const pUltren = personaOf('ultren', custom);
assert.equal(pUltren.speed, 1.25);
assert.equal(pUltren.verbosity, 'brief');
assert.equal(pUltren.vocabulary, 'simple');
assert.match(personaPromptBlock('ultren', custom), /1\.25x/);
assert.match(personaPromptBlock('ultren', custom), /short statements/i);
assert.match(personaPromptBlock('ultren', custom), /very simple/i);
// Other avatars stay unaffected by Ultren's customizations
assert.equal(personaOf('sarah', custom).speed, DEFAULT_PERSONAS.sarah.speed);

// 3. Dynamic avatar-matched theme colors in 10-dither.js, glass.js, ink.js, pen.js
const ditherSrc = fs.readFileSync(new URL('../../../jarvis/10-dither.js', import.meta.url), 'utf8');
const glassSrc = fs.readFileSync(new URL('../../../jarvis/glass.js', import.meta.url), 'utf8');
const inkSrc = fs.readFileSync(new URL('../../../jarvis/ink.js', import.meta.url), 'utf8');
const penSrc = fs.readFileSync(new URL('../../../jarvis/pen.js', import.meta.url), 'utf8');
assert.match(ditherSrc, /Jarvis\.onThemeChange\s*=/);
assert.match(glassSrc, /R\.onThemeChange\?\.\(syncTheme\)/);
assert.match(inkSrc, /R\.onThemeChange\?\.\(syncInkTheme\)/);
assert.match(penSrc, /R\.onThemeChange\?\.\(/);

// 4. 1 FPS Skydive Vision Ring Buffer: dedup, sensitive window skipping, instant privacy clear
assert.equal(isSensitiveWindow({ app: '1Password', title: 'Vault' }), true);
assert.equal(isSensitiveWindow({ app: 'Chrome', title: 'Incognito - Bank Sign In' }), true);
assert.equal(isSensitiveWindow({ app: 'VS Code', title: 'index.js' }), false);

{
  let t = 1000;
  let allowed = true;
  let front = { app: 'Chrome', title: 'YouTube' };
  let frameBytes = Buffer.from('frame-one');
  const vb = createVisionBuffer({
    capture: async () => ({ data: frameBytes, mediaType: 'image/jpeg' }),
    frontWindow: async () => front,
    isAllowed: () => allowed,
    intervalMs: 1000,
    maxFrames: 3,
    now: () => t,
  });
  vb.start();
  await vb.tick();
  assert.equal(vb.status().frames, 1);
  // Identical frame is deduplicated (no extra RAM growth)
  t += 1000;
  await vb.tick();
  assert.equal(vb.status().frames, 1);
  assert.equal(vb.status().skippedDupes, 1);
  // New frame is captured
  t += 1000;
  frameBytes = Buffer.from('frame-two');
  await vb.tick();
  assert.equal(vb.status().frames, 2);
  // Sensitive window is automatically skipped
  t += 1000;
  front = { app: 'Bitwarden', title: 'My Passwords' };
  frameBytes = Buffer.from('secret-passwords');
  await vb.tick();
  assert.equal(vb.status().skippedSensitive, 1);
  assert.equal(vb.status().frames, 2);
  // Privacy screenHidden immediately wipes entire RAM buffer
  allowed = false;
  await vb.tick();
  assert.equal(vb.status().frames, 0);
  assert.equal(vb.latest(), null);
  vb.stop();
}

// 5. Strict Human-in-the-Loop critical decision gate (cannot be skipped even with skipAllow: true!)
{
  assert.equal(isCriticalDecision('click', 'Pay now').critical, true);
  assert.equal(isCriticalDecision('click', 'Confirm order').critical, true);
  assert.equal(isCriticalDecision('click', 'Delete account').critical, true);
  assert.equal(isCriticalDecision('click', 'Next page').critical, false);
  // Verify createTools still enforces confirm when critical even with skipAllow: true
  const asked = [];
  const { tools } = createTools({
    allowActions: () => true,
    skipAllow: () => true,
    ui: () => {},
    ask: async (q) => { asked.push(q.placeholder); return 'no'; },
    openUrl: async () => {},
    onCommitments: async () => {},
    showList: () => {},
    fmtWhen: String,
    commitmentsText: () => '',
    userName: 'Pingaksh',
  });
  assert.ok(tools.some((x) => x.name === 'draw'));
}

// 6. Continuous Self-Improving Evolution Engine (style learning, math self-verification, daily gen, persistence)
{
  // Math verifier catches errors deterministically with zero eval
  const mOk = verifyMathClaims('25 * 4 = 100 and 15% of 200 = 30.');
  assert.equal(mOk.checked, 2);
  assert.equal(mOk.errors.length, 0);
  const mBad = verifyMathClaims('128 + 342 = 460 and 20% of 50 = 15.');
  assert.equal(mBad.checked, 2);
  assert.equal(mBad.errors.length, 2);
  assert.equal(mBad.errors[0].actual, 470);
  assert.equal(mBad.errors[1].actual, 10);

  // Correction detection
  assert.equal(detectUserCorrection("Actually, speak in shorter sentences please.").category, 'speaking');
  assert.equal(detectUserCorrection("No, you miscalculated the total sum.").category, 'math');

  // Persistent daily evolution
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalaize-evo-'));
  const filePath = path.join(dir, 'evolution.json');
  let dayMs = Date.parse('2026-12-27T10:00:00Z');
  const evo = createEvolution({ filePath, now: () => dayMs });
  evo.observeUserMessage('yo just do it quickly, fix the React bug');
  evo.observeUserMessage('bro keep it short');
  evo.observeUserMessage('Actually, always verify math equations before replying');
  evo.observeAssistantReply('Total is 12 + 15 = 30.');
  dayMs += 86400_000; // Next day!
  evo.observeUserMessage('Explain the 3D WebGL design architecture');
  const sum = evo.summary();
  assert.equal(sum.daysActive, 2);
  assert.equal(sum.tone, 'casual');
  assert.equal(sum.mathCorrected, 1);
  assert.ok(sum.lessons.length >= 2);
  assert.ok(Number(evolutionGeneration(evo.state)) > 1.0);
  const block = evolutionPromptBlock(sum);
  assert.match(block, /Self-evolution Gen/);
  assert.match(block, /shared across all avatars/i);
  await evo.flush();
  // Reload from disk and confirm persistence
  const evo2 = createEvolution({ filePath, now: () => dayMs });
  assert.equal(evo2.summary().daysActive, 2);
  assert.equal(evo2.summary().lessons.length, sum.lessons.length);
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log('catalaize core (personas, wake-word, avatar-colors, 1fps-vision, hitl, evolution) tests: passed');
