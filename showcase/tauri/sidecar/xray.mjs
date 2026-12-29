// Catalaize v3.3.0 — X-Ray Peek (Silent Background Window & Full-Document Mind-Reader)
// + Private Time-Machine Recall (0-VRAM local text-diff memory).
// 100% free, 100% CPU, zero window switching, zero GPU VRAM, skips sensitive apps automatically.
import { execFile } from 'node:child_process';
import { readAnyDocument } from './docscanner.mjs';
import { SAFE, checkRead } from './safety.mjs';
import fs from 'node:fs/promises';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const SENSITIVE_RE = /\b(1password|bitwarden|keepass|lastpass|dashlane|keeper|authenticator|authy|incognito|inprivate|private\s+browsing|keychain|vault|password|netbanking|internet\s+banking|hdfc|icici|sbi\s+online|chase|paypal|stripe\s+dashboard|metamask|phantom\s+wallet)\b/i;

export function isSensitiveWindow(app = '', title = '') {
  return SENSITIVE_RE.test(`${app} ${title}`);
}

/**
 * Pure-JS zero-dependency PDF text extractor (supports uncompressed & FlateDecode streams).
 * Extracts readable text across ALL pages without spawning Python or external binaries.
 */
export function extractPdfTextFromBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return '';
  const latin = buf.toString('latin1');
  const pieces = [];
  const decodePdfString = (s) => s
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\([()\\])/g, '$1')
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));

  const scrapeBlock = (text) => {
    // Match BT ... ET text blocks or direct Tj / TJ operators
    const tjRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
    let m;
    while ((m = tjRe.exec(text)) !== null) {
      const dec = decodePdfString(m[1]).trim();
      if (dec) pieces.push(dec);
    }
    const tjArrRe = /\[([^\]]{1,4000})\]\s*TJ/g;
    while ((m = tjArrRe.exec(text)) !== null) {
      const inner = m[1];
      const strRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      let sm, line = '';
      while ((sm = strRe.exec(inner)) !== null) line += decodePdfString(sm[1]);
      if (line.trim()) pieces.push(line.trim());
    }
  };

  // Scan PDF streams (try zlib inflate for FlateDecode, else raw)
  let pos = 0;
  let streamsChecked = 0;
  while (pos < latin.length && streamsChecked < 400) {
    const startIdx = latin.indexOf('stream', pos);
    if (startIdx < 0) break;
    let bodyStart = startIdx + 6;
    if (latin[bodyStart] === '\r' && latin[bodyStart + 1] === '\n') bodyStart += 2;
    else if (latin[bodyStart] === '\n' || latin[bodyStart] === '\r') bodyStart += 1;
    const endIdx = latin.indexOf('endstream', bodyStart);
    if (endIdx < 0) break;
    streamsChecked++;
    const rawChunk = buf.subarray(bodyStart, endIdx);
    const headerSlice = latin.slice(Math.max(0, startIdx - 260), startIdx);
    if (/FlateDecode/i.test(headerSlice)) {
      try {
        const inflated = zlib.inflateSync(rawChunk);
        scrapeBlock(inflated.toString('latin1'));
      } catch {
        try {
          const inflatedRaw = zlib.inflateRawSync(rawChunk);
          scrapeBlock(inflatedRaw.toString('latin1'));
        } catch {}
      }
    } else {
      scrapeBlock(rawChunk.toString('latin1'));
    }
    pos = endIdx + 9;
  }

  // Fallback for uncompressed simple PDFs outside stream blocks
  if (!pieces.length) scrapeBlock(latin);

  return pieces
    .join(' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u0900-\u097F]+/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Splits a large document into overlapping chunks and runs fast local BM25-lite ranking,
 * returning ONLY the top matching slices (~400-800 tokens instead of 120 pages!).
 */
export function rankDocumentSlices(fullText, query, { chunkChars = 900, maxChunks = 4 } = {}) {
  const clean = String(fullText ?? '').trim();
  if (!clean) return [];
  const chunks = [];
  const step = Math.max(200, chunkChars - 140);
  for (let i = 0; i < clean.length && chunks.length < 240; i += step) {
    const slice = clean.slice(i, i + chunkChars).trim();
    if (slice) chunks.push({ idx: chunks.length + 1, text: slice });
  }
  const qTerms = String(query ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  if (!qTerms.length) return chunks.slice(0, maxChunks);

  const scored = chunks.map((c) => {
    const low = c.text.toLowerCase();
    let score = 0;
    let uniqueHits = 0;
    for (const t of qTerms) {
      let count = 0, at = 0;
      while ((at = low.indexOf(t, at)) >= 0) { count++; at += t.length; }
      if (count > 0) {
        uniqueHits++;
        score += 1 + Math.log(1 + count);
      }
    }
    // Bonus for covering multiple query terms in the same chunk
    score += uniqueHits * 1.5;
    return { ...c, score };
  });
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  const top = scored.filter((s) => s.score > 0).slice(0, maxChunks);
  return top.length ? top : chunks.slice(0, Math.min(2, maxChunks));
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'what', 'about', 'into',
  'your', 'you', 'are', 'was', 'were', 'can', 'could', 'would', 'should', 'tell', 'read',
  'page', 'file', 'document', 'pdf', 'open', 'edge', 'chrome', 'brave', 'window', 'please',
]);

/** Silently lists all open desktop windows without stealing focus or switching tabs. */
export function listBackgroundWindows({ execImpl = execFile, platform = process.platform } = {}) {
  return new Promise((resolve) => {
    if (platform !== 'win32') return resolve([]);
    const ps = 'Get-Process | Where-Object { $_.MainWindowTitle -and $_.MainWindowTitle.Trim().Length -gt 0 } | Select-Object -First 40 ProcessName,MainWindowTitle,Id | ConvertTo-Json -Compress';
    execImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 3500, windowsHide: true, maxBuffer: 512 * 1024 }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      try {
        const parsed = JSON.parse(String(stdout).trim());
        const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
        const safe = arr
          .map((w) => ({
            app: String(w.ProcessName || '').trim(),
            title: String(w.MainWindowTitle || '').trim(),
            pid: Number(w.Id) || 0,
          }))
          .filter((w) => w.title && !isSensitiveWindow(w.app, w.title));
        resolve(safe);
      } catch {
        resolve([]);
      }
    });
  });
}

/** Extracts candidate filenames (PDF, TXT, MD, DOCX, PY, JS, CSV, JSON) from open window titles. */
export function extractFileHintsFromTitle(title = '') {
  const hints = [];
  const t = String(title || '');
  // Match explicit filenames with extensions inside browser/editor titles (e.g. "python_syntax.pdf - Microsoft Edge")
  const extRe = /([A-Za-z0-9 _().-]{1,120}\.(?:pdf|txt|md|markdown|py|js|mjs|ts|json|csv|html|xml|log|yaml|yml|docx))/gi;
  let m;
  while ((m = extRe.exec(t)) !== null) {
    const cleanName = m[1].trim().replace(/^[-–—|\s]+/, '');
    if (cleanName) hints.push(cleanName);
  }
  return [...new Set(hints)];
}

/** Locates a matching local file across common user directories without full-disk crawling. */
export async function locateLocalFile(fileHint, { home = os.homedir(), extraDirs = [] } = {}) {
  const hint = String(fileHint || '').trim();
  if (!hint) return null;
  // Direct absolute path
  if (path.isAbsolute(hint) && existsSync(hint)) return hint;
  const targetLow = path.basename(hint).toLowerCase();
  const stemLow = targetLow.replace(/\.[^.]+$/, '');
  const roots = [...new Set([
    ...extraDirs,
    path.join(home, 'Downloads'),
    path.join(home, 'Documents'),
    path.join(home, 'Desktop'),
    path.join(home, 'Jarvis'),
  ])].filter((d) => d && existsSync(d));

  let fuzzyHit = null;
  for (const dir of roots) {
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      if (ent.isFile()) {
        const low = ent.name.toLowerCase();
        if (low === targetLow) return path.join(dir, ent.name);
        if (!fuzzyHit && stemLow.length >= 4 && low.includes(stemLow)) fuzzyHit = path.join(dir, ent.name);
      } else if (ent.isDirectory() && !ent.name.startsWith('.') && ent.name !== 'node_modules') {
        // 1-level shallow scan inside Desktop/Documents subfolders
        let sub;
        try { sub = await fs.readdir(path.join(dir, ent.name), { withFileTypes: true }); } catch { continue; }
        for (const s of sub) {
          if (!s.isFile()) continue;
          const low = s.name.toLowerCase();
          if (low === targetLow) return path.join(dir, ent.name, s.name);
          if (!fuzzyHit && stemLow.length >= 4 && low.includes(stemLow)) fuzzyHit = path.join(dir, ent.name, s.name);
        }
      }
    }
  }
  return fuzzyHit;
}

/** Reads a local PDF, DOCX, PPTX, XLSX, or text/code document (up to 15 MB) and returns extracted plain text. */
export async function readDocumentText(filePath, { home = os.homedir(), canRead = null } = {}) {
  const allowed = typeof canRead === 'function' ? canRead(filePath) : (checkRead(filePath, home).level === SAFE);
  if (!allowed) return { ok: false, error: 'Blocked by safety policy.' };
  const st = await fs.stat(filePath);
  if (st.size > 15 * 1024 * 1024) return { ok: false, error: 'Document exceeds 15 MB safety cap.' };
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.pdf') {
    const buf = await fs.readFile(filePath);
    const text = extractPdfTextFromBuffer(buf);
    return { ok: !!text, text, chars: text.length, kind: 'pdf' };
  }
  if (ext === '.docx' || ext === '.pptx' || ext === '.xlsx') {
    const res = await readAnyDocument(filePath, { maxChars: 60_000 }).catch(() => null);
    return res?.ok ? { ok: true, text: res.text, chars: res.totalChars, kind: res.kind } : { ok: false, error: res?.error || 'Could not extract document.' };
  }
  const text = await fs.readFile(filePath, 'utf8');
  return { ok: true, text, chars: text.length, kind: ext.slice(1) || 'text' };
}

/**
 * X-Ray Peek: silently inspects background windows & reads matching open PDFs/docs
 * WITHOUT switching windows or burning tokens on unrelated pages.
 */
export async function xrayPeek({ query = '', appHint = '', fileHint = '', home = os.homedir(), extraDirs = [], windowsOverride = null, canRead = null } = {}) {
  const windows = windowsOverride ?? await listBackgroundWindows();
  const qLow = `${query} ${appHint} ${fileHint}`.toLowerCase();

  // Pick candidate windows matching hint or containing document extensions
  const scoredWins = windows.map((w) => {
    const hay = `${w.app} ${w.title}`.toLowerCase();
    let score = 0;
    const hints = extractFileHintsFromTitle(w.title);
    if (hints.length) score += 4;
    if (/\.pdf\b|pdf/i.test(w.title)) score += 3;
    if (appHint && hay.includes(appHint.toLowerCase())) score += 5;
    for (const word of qLow.split(/\s+/).filter((x) => x.length >= 3 && !STOP_WORDS.has(x))) {
      if (hay.includes(word)) score += 2;
    }
    return { ...w, hints, score };
  }).sort((a, b) => b.score - a.score);

  const candidateHints = [
    ...(fileHint ? [fileHint] : []),
    ...scoredWins.flatMap((w) => w.hints),
  ];

  // Try locating and reading the top matching document
  let document = null;
  for (const h of [...new Set(candidateHints)].slice(0, 5)) {
    const found = await locateLocalFile(h, { home, extraDirs });
    if (!found) continue;
    const read = await readDocumentText(found, { home, canRead }).catch(() => null);
    if (read?.ok && read.text) {
      const slices = rankDocumentSlices(read.text, query, { chunkChars: 850, maxChunks: 4 });
      document = {
        file: path.basename(found),
        path: found,
        kind: read.kind,
        totalChars: read.chars,
        slices,
      };
      break;
    }
  }

  return {
    windowCount: windows.length,
    windows: scoredWins.slice(0, 12).map(({ app, title, hints }) => ({ app, title, hints })),
    document,
  };
}

// =========================================================================
// Private Time-Machine Recall (0-VRAM Text-Diff Activity Memory)
// =========================================================================
export function createTimeMachine({ filePath, maxEntries = 500, now = () => Date.now() } = {}) {
  let entries = [];
  let lastSig = '';
  let dirty = false;
  let saveTimer = null;

  if (filePath && existsSync(filePath)) {
    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf8'));
      if (Array.isArray(raw?.entries)) entries = raw.entries.slice(-maxEntries);
    } catch {}
  }

  const flush = () => {
    if (!dirty || !filePath) return;
    dirty = false;
    try {
      mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
      writeFileSync(filePath, JSON.stringify({ version: 1, entries: entries.slice(-maxEntries) }, null, 2), { mode: 0o600 });
    } catch {}
  };
  const scheduleSave = () => {
    dirty = true;
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; flush(); }, 4000);
    saveTimer.unref?.();
  };

  /** Records a lightweight text-diff entry ONLY when the window/title/snippet actually changed. */
  function record({ app = '', title = '', snippet = '', url = '', kind = 'window' } = {}) {
    const a = String(app || '').trim().slice(0, 60);
    const t = String(title || '').trim().slice(0, 180);
    const s = String(snippet || '').trim().slice(0, 220);
    const u = String(url || '').trim().slice(0, 240);
    if (!t && !u && !s) return false;
    if (isSensitiveWindow(a, `${t} ${s} ${u}`)) return false;
    const sig = `${a}|${t}|${u}`;
    if (sig === lastSig) return false;
    lastSig = sig;
    entries.push({ at: now(), kind, app: a, title: t, ...(s ? { snippet: s } : {}), ...(u ? { url: u } : {}) });
    if (entries.length > maxEntries) entries = entries.slice(-maxEntries);
    scheduleSave();
    return true;
  }

  /** Searches Time-Machine entries by keywords & optional time window. */
  function recall(query = '', { sinceHours = 24, limit = 8 } = {}) {
    const cutoff = now() - Math.max(1, Number(sinceHours) || 24) * 3_600_000;
    const qTerms = String(query || '')
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
    const pool = entries.filter((e) => e.at >= cutoff);
    if (!qTerms.length) return pool.slice(-limit).reverse();
    const scored = pool.map((e) => {
      const hay = `${e.app} ${e.title} ${e.snippet || ''} ${e.url || ''}`.toLowerCase();
      let score = 0;
      for (const term of qTerms) if (hay.includes(term)) score += 2;
      // Slight recency tie-breaker
      return { e, score };
    }).filter((x) => x.score > 0);
    scored.sort((a, b) => b.score - a.score || b.e.at - a.e.at);
    return scored.slice(0, limit).map((x) => x.e);
  }

  function clear() {
    entries = [];
    lastSig = '';
    dirty = true;
    flush();
  }

  return {
    record,
    recall,
    clear,
    flush,
    count: () => entries.length,
    recent: (n = 12) => entries.slice(-n).reverse(),
  };
}
