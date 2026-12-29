// Comprehensive verification for Catalaize v3.2.1:
// 1. Real-Time Zero-Latency Visual Explanation & Scientific Drawing Engine (Black Hole 3D, Photosynthesis,
//    LLM Transformer + Matrix Attention, Time Loop, sin/cos/tan/x^2 XY graphs, Pie/Scatter/Histogram charts)
// 2. Native Pie Chart validation (draw.mjs) & renderer (ink.js)
// 3. Natural Conversational Flow ("Stay-With-Me" Mode) — task vs. conversation split + graceful exit
// 4. Universal Format-Agnostic Document & Spreadsheet Engine (PDF, DOCX, PPTX, XLSX, CSV A1 cells, Sheets TSV)
// 5. Parallel speculative visual pre-compilation + Visual Document Reading Mode scan HUD wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { DrawArgs, checkDraw } from '../draw.mjs';
import {
  compileMathFn,
  createVisualPrecompiler,
  matchInstantVisual,
  sampleMathPlots,
  visualDirectorPrompt,
  wantsVisualExplanation,
} from '../visualengine.mjs';
import {
  createConversationTracker,
  decideConversationFlow,
  isConversationEnd,
  looksMidThought,
} from '../conversation.mjs';
import {
  extractDocxText,
  extractPdfText,
  extractPptxText,
  extractXlsxText,
  formatGridForSheetPaste,
  parseA1,
  readAnyDocument,
  updateCsvDataset,
} from '../docscanner.mjs';

const read = (rel) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

// Helper: build a real minimal ZIP buffer (Store method 0 or Deflate method 8) for testing DOCX/PPTX/XLSX parsers.
function makeZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, contentStr] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.from(contentStr, 'utf8');
    const comp = zlib.deflateRawSync(raw);
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    locals.push(local, comp);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(8, 10); // deflate
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);
    centrals.push(cd);
    offset += local.length + comp.length;
  }
  const cdBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(centrals.length, 8);
  eocd.writeUInt16LE(centrals.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, eocd]);
}

test('v3.2.1 visual engine: safe math compiler & asymptote-clean sin(x), cos(x), tan(x) plots', () => {
  const fn = compileMathFn('2*sin(x) + 1');
  assert.ok(fn);
  assert.ok(Math.abs(fn(0) - 1) < 1e-6);
  assert.ok(Math.abs(fn(Math.PI / 2) - 3) < 1e-5);
  assert.equal(compileMathFn('process.exit(1)'), null, 'rejects non-math code injection');

  const tanPlots = sampleMathPlots('tan(x)', { xMin: -4.5, xMax: 4.5, yClip: 5 });
  assert.ok(tanPlots.length >= 2, 'tan(x) splits across vertical asymptotes instead of vertical spikes');

  const sinScene = matchInstantVisual('Plot sin(x) and cos(x) on an XY plane');
  assert.ok(sinScene);
  const parsed = DrawArgs.parse({ target: 'front', beats: sinScene.beats });
  assert.deepEqual(checkDraw(parsed), [], 'sin/cos XY graph passes full draw schema validation');
});

test('v3.2.1 visual engine: Black Hole, Photosynthesis, LLM, Time Loop & Stat Charts pass schema validation with rich narration', () => {
  const prompts = [
    'Draw a black hole and explain how it works',
    'Explain what is photosynthesis visually',
    'How does an LLM neural network work?',
    'Explain what is a time loop',
    'Show me how matrix multiplication works',
    'Draw a pie chart of Chrome 65, Edge 15, Safari 20',
    'Show me a scatter plot with correlation',
    'Draw a histogram of normal distribution',
  ];
  for (const p of prompts) {
    const t0 = Date.now();
    const sc = matchInstantVisual(p);
    const ms = Date.now() - t0;
    assert.ok(sc, `compiled instant visual for: ${p}`);
    assert.ok(ms < 100, `compiled in <100ms (got ${ms}ms)`);
    assert.ok(sc.narration.length >= 60, `rich spoken narration present for: ${p}`);
    const parsed = DrawArgs.parse({ target: 'front', beats: sc.beats });
    assert.deepEqual(checkDraw(parsed), [], `zero schema errors for: ${p}`);
  }
  // Parallel speculative pre-compiler works mid-sentence
  const pre = createVisualPrecompiler();
  const mid = pre.feedInterim('Explain how a black hole');
  assert.ok(mid && mid.id === 'black-hole');
  const hot = pre.consume('Explain how a black hole functions');
  assert.equal(hot.id, 'black-hole');
  // Arbitrary topic triggers Visual Director directive
  assert.equal(wantsVisualExplanation('Draw a diagram of a jet turbine engine'), true);
  assert.match(visualDirectorPrompt('Sarah'), /REAL-TIME VISUAL DIRECTOR \(Sarah\)/);
});

test('v3.2.1 Stay-With-Me Conversational Flow: smart task vs conversation split + pause detection', () => {
  // Quick one-shot command closes cleanly
  const quick = decideConversationFlow({ userText: 'Open Spotify', aiReply: 'Opening Spotify.', fastPath: { tool: 'Opened Spotify' }, byVoice: true });
  assert.equal(quick.stay, false);

  // Gmail Compose fast-path stays warmly open for dictation!
  const email = decideConversationFlow({ userText: 'Write a mail to my friend', aiReply: 'Opening Gmail compose.', fastPath: { tool: 'Gmail Compose' }, byVoice: true });
  assert.equal(email.stay, true);
  assert.equal(email.topic, 'gmail_compose');
  assert.ok(email.windowSecs >= 12);

  // Ongoing teaching/explaining or AI follow-up question stays open
  const q = decideConversationFlow({ userText: 'Help me debug this', aiReply: 'Sure, which file has the error?', byVoice: true });
  assert.equal(q.stay, true);

  // Natural exit detection & mid-thought pause detection
  assert.equal(isConversationEnd('Thanks, that is all!'), true);
  assert.equal(isConversationEnd('Okay thanks'), true);
  assert.equal(isConversationEnd('Write an email about my internship'), false);
  assert.equal(looksMidThought('Okay start writing about...'), true);
  assert.equal(looksMidThought('Open Spotify'), false);

  const tracker = createConversationTracker();
  tracker.update(email);
  assert.equal(tracker.isActive(), true);
  assert.match(tracker.contextHint(), /gmail_compose/);
  tracker.end();
  assert.equal(tracker.isActive(), false);
});

test('v3.2.1 Universal Document & Spreadsheet Engine: PDF, DOCX, PPTX, XLSX, CSV A1 cells & Sheets TSV', async () => {
  // PDF extraction
  const fakePdf = Buffer.from('%PDF-1.4\nBT (Python Decorators Explained) Tj [(Functions ) (wrap functions)] TJ ET\n%%EOF', 'latin1');
  const pdfTxt = extractPdfText(fakePdf);
  assert.match(pdfTxt, /Python Decorators Explained/);
  assert.match(pdfTxt, /Functions wrap functions/);

  // DOCX extraction
  const docxZip = makeZip({
    'word/document.xml': '<w:document><w:body><w:p><w:r><w:t>Internship Report 2026</w:t></w:r></w:p><w:p><w:r><w:t>Built Catalaize AI</w:t></w:r></w:p></w:body></w:document>',
  });
  assert.match(extractDocxText(docxZip), /Internship Report 2026[\s\S]*Built Catalaize AI/);

  // PPTX extraction
  const pptxZip = makeZip({
    'ppt/slides/slide1.xml': '<p:sld><a:t>Q4 Roadmap</a:t><a:t>Zero-Lag Engine</a:t></p:sld>',
    'ppt/slides/slide2.xml': '<p:sld><a:t>Revenue +42%</a:t></p:sld>',
  });
  const pptxTxt = extractPptxText(pptxZip);
  assert.match(pptxTxt, /Slide 1: Q4 Roadmap · Zero-Lag Engine/);
  assert.match(pptxTxt, /Slide 2: Revenue \+42%/);

  // XLSX extraction
  const xlsxZip = makeZip({
    'xl/sharedStrings.xml': '<sst><si><t>Name</t></si><si><t>Score</t></si><si><t>Pingaksh</t></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>98</v></c></row></sheetData></worksheet>',
  });
  const xlsxTxt = extractXlsxText(xlsxZip);
  assert.match(xlsxTxt, /Name\tScore/);
  assert.match(xlsxTxt, /Pingaksh\t98/);

  // CSV A1 cell update & append + Sheets TSV paste formatter
  assert.deepEqual(parseA1('B3'), { row: 2, col: 1 });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalaize-v321-'));
  try {
    const csvPath = path.join(tmpDir, 'grades.csv');
    fs.writeFileSync(csvPath, 'Name,Score\nAlice,90\n', 'utf8');
    const upd = await updateCsvDataset(csvPath, { cells: { B2: 95 }, appendRows: [['Bob', 88]] });
    assert.equal(upd.ok, true);
    assert.equal(upd.totalRows, 3);
    const readBack = await readAnyDocument(csvPath);
    assert.equal(readBack.ok, true);
    assert.match(readBack.text, /Alice\t95/);
    assert.match(readBack.text, /Bob\t88/);
    assert.equal(formatGridForSheetPaste([['A', 'B'], [1, 2]]), 'A\tB\n1\t2');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v3.2.1 full UI & backend wiring: pie chart, doc scan HUD, Stay-With-Me, and byVoice fix', () => {
  const inkSrc = read('../../../jarvis/ink.js');
  const hostSrc = read('../../../jarvis/host.js');
  const cssSrc = read('../../../jarvis/overlay.css');
  const skSrc = read('../sidekick.mjs');
  const panelSrc = read('../../../panel/panel.js');

  assert.match(inkSrc, /async function drawPie\(/);
  assert.match(hostSrc, /local_stt_interim/);
  assert.match(hostSrc, /scheduleConvoListen/);
  assert.match(hostSrc, /handleDocScan/);
  assert.match(cssSrc, /\.doc-scan-box\b/);
  assert.match(skSrc, /name:\s*'read_any_document'/);
  assert.match(skSrc, /name:\s*'scan_document'/);
  assert.match(skSrc, /name:\s*'fill_sheet_cells'/);
  assert.match(skSrc, /visualPrecompiler\.feedInterim/);
  assert.match(skSrc, /enqueue\([^)]*spoken[^)]*, \{ byVoice: true, interrupt: true \}\)/);
  assert.match(panelSrc, /Natural conversational flow/);
});
