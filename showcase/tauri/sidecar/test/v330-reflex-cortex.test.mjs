// Comprehensive verification for Catalaize v3.3.0 — Reflex-Cortex + Claude Code Harness:
// 1. X-Ray Peek (silent background window & full-PDF reading + BM25-lite slice ranking + sensitive app exclusion)
// 2. Private Time-Machine Recall (0-VRAM local text-diff log + search + sensitive app skip)
// 3. Speculative Thought-Ahead Pre-Fetch + Clipboard Alchemist (with secret/API-key scrubbing)
// 4. Multi-Avatar Council (JARVIS · Ultren · Sarah + Verdict parser) & Living AR Whiteboard trigger
// 5. Teach Once, Replay Forever (0-token Visual Macros) & Ghost Hands Approval Queue
// 6. 1-Click AI Memory Import + 2-Tier ~100-token Prefix-Cached Identity Card & On-Demand Deep Vault
// 7. Granular App, Website & Folder Permission Manager (Full / Read-Only / Ask First / Blacklisted + Whitelist mode)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTimeMachine, extractFileHintsFromTitle, extractPdfTextFromBuffer, isSensitiveWindow, rankDocumentSlices, xrayPeek } from '../xray.mjs';
import { classifyClipboard, createSpeculativeEngine } from '../speculative.mjs';
import { buildCouncilPrompt, extractCouncilTopic, isCouncilRequest, isWhiteboardRequest, parseCouncilResponse } from '../council.mjs';
import { createGhostHands, createMacroStore } from '../macros.mjs';
import { AI_MEMORY_EXPORT_PROMPT, createProfileVault, parseImportedMemory } from '../profilevault.mjs';
import { createPermissionManager } from '../permissions.mjs';

const read = (rel) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

test('v3.3.0 X-Ray Peek & Time-Machine Recall: background PDF reading, BM25 ranking & sensitive window filtering', async () => {
  assert.equal(isSensitiveWindow('1Password', 'Vault'), true);
  assert.equal(isSensitiveWindow('msedge', 'InPrivate - HDFC NetBanking'), true);
  assert.equal(isSensitiveWindow('msedge', 'python_syntax.pdf - Microsoft Edge'), false);

  assert.deepEqual(extractFileHintsFromTitle('python_syntax.pdf - Microsoft Edge'), ['python_syntax.pdf']);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'catalaize-v330-xray-'));
  try {
    const pdfPath = path.join(tmp, 'python_syntax.pdf');
    fs.writeFileSync(pdfPath, Buffer.from('%PDF-1.4\nBT (Chapter 1 Variables) Tj (Chapter 4 Decorators wrap functions using @wrapper syntax) Tj ET\n%%EOF', 'latin1'));
    const txt = extractPdfTextFromBuffer(fs.readFileSync(pdfPath));
    assert.match(txt, /Decorators wrap functions/);

    const ranked = rankDocumentSlices('Intro text about basics. '.repeat(40) + 'Decorators in Python wrap functions cleanly.', 'python decorators');
    assert.ok(ranked.length >= 1 && /Decorators/i.test(ranked[0].text));

    const res = await xrayPeek({
      query: 'what does it say about decorators',
      extraDirs: [tmp],
      windowsOverride: [
        { app: 'msedge', title: 'python_syntax.pdf - Microsoft Edge', pid: 100 },
        { app: 'steam', title: 'Steam', pid: 101 },
      ],
    });
    assert.ok(res.document && res.document.file === 'python_syntax.pdf');
    assert.match(res.document.slices[0].text, /Decorators/);

    const tm = createTimeMachine({ filePath: path.join(tmp, 'tm.json') });
    assert.equal(tm.record({ app: '1Password', title: 'Master Vault' }), false, 'never records sensitive windows');
    assert.equal(tm.record({ app: 'brave', title: 'pingakshgaur/Catalaize - GitHub', url: 'https://github.com/pingakshgaur/Catalaize' }), true);
    assert.equal(tm.record({ app: 'brave', title: 'pingakshgaur/Catalaize - GitHub', url: 'https://github.com/pingakshgaur/Catalaize' }), false, 'deduplicates identical diffs');
    const hits = tm.recall('github catalaize');
    assert.equal(hits.length, 1);
    assert.match(hits[0].title, /Catalaize/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('v3.3.0 Speculative Thought-Ahead & Clipboard Alchemist (scrubs secrets/keys)', async () => {
  // Never triggers on API keys, JWTs, or private keys
  assert.equal(classifyClipboard('nvapi-1234567890abcdef1234567890abcdef'), null);
  assert.equal(classifyClipboard('AIzaSyA123456789012345678901234567890123'), null);
  assert.equal(classifyClipboard('-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----'), null);

  // Correctly classifies stack traces, CSV tables, URLs, math, and foreign text
  const errCard = classifyClipboard('TypeError: Cannot read properties of undefined at sidekick.mjs:42');
  assert.equal(errCard?.category, 'code_error');
  assert.equal(errCard?.icon, '🔧');
  assert.equal(classifyClipboard('Name,Score,Rank\nAlice,98,1\nBob,92,2')?.category, 'table_data');
  assert.equal(classifyClipboard('https://github.com/pingakshgaur/Catalaize')?.category, 'url');
  assert.equal(classifyClipboard('नमस्ते दोस्त, आज का प्लान क्या है?')?.category, 'foreign_text');

  // Speculative pre-fetch warms context mid-sentence
  let preheated = null;
  const spec = createSpeculativeEngine({
    onPreheat: (x) => { preheated = x; },
    peekImpl: async () => ({ windowCount: 2, windows: [{ app: 'msedge', title: 'python.pdf' }], document: { file: 'python.pdf', kind: 'pdf', totalChars: 500, slices: [{ idx: 1, text: 'Decorators info' }] } }),
  });
  spec.feedInterim('Hey Jarvis read my python pdf in Edge');
  await new Promise((r) => setTimeout(r, 220));
  assert.ok(preheated && preheated.kind === 'xray');
  const hot = await spec.consumeHotContext('Hey Jarvis read my python pdf in Edge about decorators');
  assert.ok(hot && /python\.pdf/.test(hot.summary));
});

test('v3.3.0 Multi-Avatar Council, Visual Macros (0-token) & Ghost Hands Approval Queue', async () => {
  assert.equal(isCouncilRequest('Hey Jarvis, call a council on learning Rust vs Go'), true);
  assert.equal(extractCouncilTopic('Hey Jarvis, call a council on learning Rust vs Go'), 'learning Rust vs Go');
  assert.equal(isWhiteboardRequest('Visually explain how DNS works on screen'), true);
  const cp = buildCouncilPrompt('Rust vs Go', 'Pingaksh');
  assert.match(cp.system, /jarvis.*ultren.*sarah.*verdict/i);
  const parsed = parseCouncilResponse('{"jarvis":"Pick Go for quick backend shipping.","ultren":"Go lacks Rust memory guarantees.","sarah":"Use Rust for native core and Go for fast services.","verdict":"Start with Rust for Catalaize native helpers."}');
  assert.equal(parsed.turns.length, 3);
  assert.match(parsed.verdict, /Rust/);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'catalaize-v330-mac-'));
  try {
    const store = createMacroStore({ filePath: path.join(tmp, 'macros.json') });
    assert.ok(store.list().length >= 2, 'ships helpful starter 0-token macros');
    store.startRecording('Evening Study');
    store.recordStep({ kind: 'url', target: 'https://youtube.com', label: 'Open YouTube' });
    store.recordStep({ kind: 'url', target: 'https://github.com', label: 'Open GitHub' });
    const saved = store.stopRecording();
    assert.equal(saved.saved, true);
    const cmd = store.matchCommand('Run my evening study macro');
    assert.equal(cmd?.kind, 'run_macro');
    const opened = [];
    const execRes = await store.executeMacro(cmd.macro, { openUrl: (u) => opened.push(u) });
    assert.equal(execRes.ok, true);
    assert.equal(opened.length, 2);

    const emitted = [];
    let executedItem = null;
    const gh = createGhostHands({ emit: (m) => emitted.push(m), onExecute: async (it) => { executedItem = it; return { ok: true }; } });
    const item = gh.stage({ title: 'Send Gmail Draft', summary: 'To: friend@example.com', kind: 'url', payload: { url: 'https://mail.google.com' } });
    assert.equal(emitted[0]?.kind, 'ghost_pill');
    const dec = await gh.decide(item.id, true);
    assert.equal(dec.approved, true);
    assert.equal(executedItem?.id, item.id);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('v3.3.0 1-Click AI Memory Import Profile Vault (~100-token Identity Card) & Granular Permissions', () => {
  assert.match(AI_MEMORY_EXPORT_PROMPT, /\[Style\][\s\S]*\[Skills & Tools\][\s\S]*\[Projects & Goals\]/);
  const parsed = parseImportedMemory(`
[Style]
- Concise, direct, prefers English and Hindi
- Password: supersecretpassword123
[Skills & Tools]
- JavaScript, Node.js, Tauri, Ollama RTX 3050
[Projects & Goals]
- Building Catalaize AI desktop assistant
  `);
  assert.equal(parsed.sections.style.length, 1, 'automatically scrubs password lines');
  assert.equal(parsed.sections.projects.length, 1);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'catalaize-v330-vp-'));
  try {
    const vault = createProfileVault({ filePath: path.join(tmp, 'vault.json') });
    const imp = vault.importMemory('[Style]\n- Concise and direct\n[Projects & Goals]\n- Building Catalaize desktop AI\n[Skills & Tools]\n- JavaScript and Python');
    assert.equal(imp.ok, true);
    const card = vault.identityCard({ name: 'Pingaksh', role: 'AI Builder' });
    assert.ok(card.length > 20 && card.length <= 420, 'compact prefix-cached Identity Card stays under ~100 tokens');
    assert.equal(vault.queryDeepSlice('open spotify'), '', '0 tokens pulled from Deep Vault on unrelated command');
    assert.match(vault.queryDeepSlice('help me pitch my Catalaize project'), /Catalaize desktop AI/);

    // Granular App, Website & Folder Permission Manager
    const perm = createPermissionManager({ filePath: path.join(tmp, 'perms.json') });
    assert.equal(perm.evaluate({ kind: 'app', target: '1Password', actionKind: 'read' }).allowed, false, 'built-in 1Password blacklisted');
    assert.equal(perm.evaluate({ kind: 'site', target: 'https://netbanking.hdfcbank.com', actionKind: 'read' }).allowed, false, 'banking sites blacklisted');
    assert.equal(perm.evaluate({ kind: 'site', target: 'https://mail.google.com', actionKind: 'act' }).needAsk, true, 'Gmail asks before acting');
    assert.equal(perm.evaluate({ kind: 'site', target: 'https://mail.google.com', actionKind: 'read' }).needAsk, false, 'Gmail readable cleanly');

    perm.upsertRule({ kind: 'app', pattern: 'notion', label: 'Notion', level: 'read' });
    assert.equal(perm.evaluate({ kind: 'app', target: 'notion', actionKind: 'read' }).allowed, true);
    assert.equal(perm.evaluate({ kind: 'app', target: 'notion', actionKind: 'act' }).allowed, false, 'Read-Only blocks writes/clicks');

    // Strict Whitelist mode blocks unknown apps while allowing whitelisted ones
    perm.setMode('whitelist');
    assert.equal(perm.evaluate({ kind: 'app', target: 'unknown-random-app', actionKind: 'read' }).allowed, false);
    assert.equal(perm.evaluate({ kind: 'app', target: 'spotify', actionKind: 'act' }).allowed, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('v3.3.0 UI & backend wiring: Reflex-Cortex tab, Permissions tab, AI Memory Import & overlay pills', () => {
  const sk = read('../sidekick.mjs');
  const host = read('../../../jarvis/host.js');
  const panel = read('../../../panel/panel.js');
  const css = read('../../../jarvis/overlay.css');

  assert.match(sk, /name:\s*'xray_peek'/);
  assert.match(sk, /name:\s*'time_machine_recall'/);
  assert.match(sk, /name:\s*'ghost_stage'/);
  assert.match(sk, /permissions\.evaluate\(/);
  assert.match(sk, /runCouncilDebate\(/);
  assert.match(host, /showAlchemistPill/);
  assert.match(host, /showGhostPill/);
  assert.match(host, /handleCouncilEvent/);
  assert.match(css, /\.council-card\b/);
  assert.match(panel, /1-Click Import Memory from Any AI/);
  assert.match(panel, /Reflex-Cortex/);
  assert.match(panel, /Add App, Website or Folder Rule/);
});
