// Comprehensive verification for Catalaize v3.3.1 – v3.3.3:
// 1. 20 Techy Aesthetic 256x256 Profile Avatars (avatars.js) + Custom Image Upload support
// 2. Continuous Passive Living User Dossier (Name, Age, Profession, City, Timezone, Emotions, Style, Aesthetics, Choices, Interests, Likes/Dislikes + secret scrubbing)
// 3. Claude Code Harness: Real-Time Mid-Turn Steering & Compaction Cascade
// 4. Instant Single-Frame Screen Capture (<200ms upfront) vs. Explicit Whole-Document Cursor Scroll Mode
// 5. Voice Echo-Loop Kill Switch (isEchoBlocked + 12s instant_visual dedupe) & draw.mjs nested card unwrap
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DrawArgs, checkDraw } from '../draw.mjs';
import { createUserDossier } from '../userdossier.mjs';
import { detectMidTurnSteer, runCompactionCascade } from '../steering.mjs';

const read = (rel) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

test('v3.3.4 12 Studio Techy 256x256 Profile Avatars exist on disk with 1:1 square CSS lock', () => {
  const src = read('../../../panel/avatars.js');
  const css = read('../../../panel/panel.css');
  const ctx = {};
  vm.runInNewContext(src, ctx);
  const api = ctx.CatalaizeAvatars;
  assert.ok(api && Array.isArray(api.PRESETS));
  assert.equal(api.PRESETS.length, 12, '12 studio-rendered 256x256 profile pictures');
  const list = api.list();
  const ids = new Set(list.map((x) => x.id));
  assert.equal(ids.size, 12, 'all 12 avatar IDs are unique');
  for (const av of list) {
    assert.match(av.src, /^avatars\/[a-z0-9-]+\.jpg$/);
    const buf = fs.readFileSync(fileURLToPath(new URL(`../../../panel/${av.src}`, import.meta.url)));
    assert.equal(buf[0], 0xff, `${av.id} valid JPEG SOI`);
    assert.equal(buf[1], 0xd8, `${av.id} valid JPEG SOI`);
    assert.ok(buf.length > 4000 && buf.length < 40000, `${av.id} optimized 256x256 JPEG size`);
  }
  assert.equal(api.renderAvatarDataUri('cyber-core'), 'avatars/apex-catalyst.jpg', 'legacy avatarId falls back cleanly');
  assert.match(css, /\.avatar-tile\s*\{[^}]*aspect-ratio:\s*1\s*\/\s*1/);
  assert.match(css, /\.avatar-tile img\s*\{[^}]*width:\s*100%[^}]*height:\s*100%/);
});

test('v3.3.2 Continuous Passive Living User Dossier extracts structured details & scrubs secrets', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'catalaize-v332-dos-'));
  try {
    const d = createUserDossier({ filePath: path.join(tmp, 'dossier.json') });
    assert.equal(d.observeTurn('My name is Pingaksh and I am 21 years old. I am a software engineer and I live in Pune.'), true);
    assert.equal(d.observeTurn('I really love pixel dots and zero bloat dark mode. I prefer free local Ollama models on my RTX 3050.'), true);
    assert.equal(d.observeTurn('Explain how black holes work visually, this is super cool!'), true);
    assert.equal(d.observeTurn('My password is supersecretpassword123'), false, 'never saves secrets or passwords');

    const snap = d.snapshot();
    assert.equal(snap.identity.name, 'Pingaksh');
    assert.equal(snap.identity.age, '21');
    assert.match(snap.identity.profession, /software engineer/i);
    assert.equal(snap.identity.city, 'Pune');
    assert.ok(snap.emotions.includes('excited'));
    assert.ok(snap.aesthetics.some((x) => /pixel|dark|zero-bloat/i.test(x)));
    assert.ok(snap.interests.some((x) => /Astrophysics|AI/i.test(x)));
    assert.ok(snap.choices.length >= 1);
    assert.ok(snap.digest.length > 20 && snap.digest.length <= 320);

    // Reload from disk preserves every passive detail
    const d2 = createUserDossier({ filePath: path.join(tmp, 'dossier.json') });
    assert.equal(d2.snapshot().identity.city, 'Pune');
    assert.equal(d2.removeTag('emotions', 0), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('v3.3.3 Mid-Turn Steering, Compaction Cascade & draw.mjs nested card unwrap', () => {
  assert.equal(detectMidTurnSteer('Wait, send it to Rahul instead', { isBusy: false }), null);
  const st = detectMidTurnSteer('Wait, send it to Rahul instead', { isBusy: true });
  assert.ok(st && st.steered && st.directive === 'send it to Rahul instead');

  const msgs = Array.from({ length: 12 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'tool',
    content: i % 2 === 1 ? `Header line ${i}\n` + 'x'.repeat(1200) : `User prompt ${i}`,
  }));
  const cmp = runCompactionCascade(msgs, { keepRecentMessages: 6, maxOldToolChars: 240 });
  assert.ok(cmp.compactedCount >= 3 && cmp.savedChars > 2500);
  assert.match(msgs[1].content, /^\[Compacted earlier tool output/);
  assert.ok(msgs[11].content.length > 1000, 'recent turns stay untouched');

  // Nested Gemini card format unwraps cleanly on first try (zero 16s retries!)
  const parsed = DrawArgs.parse({
    target: 'screen',
    beats: [{ kind: 'card', card: { heading: 'RDBMS Foundations', text: 'ACID properties and relational keys.' }, say: 'Here are the RDBMS foundations.' }],
  });
  assert.deepEqual(checkDraw(parsed), []);
});

test('v3.3.3 wiring: instant single-frame capture, whole-doc cursor scroll, echo gate & zero-bloat Account Hub', () => {
  const sk = read('../sidekick.mjs');
  const host = read('../../../jarvis/host.js');
  const panel = read('../../../panel/panel.js');

  assert.match(sk, /const wantsWholeDoc =/);
  assert.match(sk, /const wantsScreenLook =/);
  assert.match(sk, /do: 'scroll', x: cx, y: cy, global: true/);
  assert.match(sk, /vis\.id === lastVisId && Date\.now\(\) - lastVisAt < 12_000/);
  assert.match(sk, /userDossier\.observeTurn\(turnWords\)/);
  assert.match(sk, /runCompactionCascade\(session\.messages/);
  assert.match(sk, /detectMidTurnSteer\(spoken/);
  assert.match(host, /const isEchoBlocked =/);
  assert.match(panel, /Profile Picture \(12 Studio 256×256 Avatars\)/);
  assert.match(panel, /\['dossier', 'Living Dossier'\]/);
  assert.match(panel, /\['vault', 'AI Memory Vault'\]/);

  // v3.3.5 regression guards: voice+text never snaps back to text-only, mic mute never silences AI voice, Gemini-clean sheet schema
  assert.doesNotMatch(sk, /config\.micMuted\s*=\s*!config\.micMuted;\s*config\.aiMuted\s*=/);
  assert.match(sk, /const wasMuted = mode === 'voice' && !!config\.aiMuted;/);
  assert.match(sk, /if \(mode === 'voice'\) config\.aiMuted = false;/);
  assert.match(sk, /replies:\s*config\.replies === 'voice' && speech\.on \? 'voice' : 'text'/);
  assert.doesNotMatch(sk, /cells:\s*z\.record\(/);
});
