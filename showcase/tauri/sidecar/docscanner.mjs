// Catalaize v3.2.1 — Universal Format-Agnostic Document & Spreadsheet Engine.
// Reads PDF, DOCX (Word), PPTX (PowerPoint), XLSX (Excel), CSV/TSV, Markdown, JSON, TXT, Code,
// and coordinates Visual Document Reading Mode (live scan HUD + human-like page scrolling +
// hybrid CPU text + Vision on chart/diagram pages) plus fast Sheet/CSV cell filling!
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const SUPPORTED_DOC_EXTS = new Set([
  '.pdf', '.docx', '.pptx', '.xlsx', '.csv', '.tsv', '.md', '.markdown', '.txt', '.json', '.xml', '.html', '.yaml', '.yml', '.py', '.js', '.mjs', '.ts', '.log',
]);

/** Pure-JS PDF text extractor (supports FlateDecode + raw text streams across ALL pages). */
export function extractPdfText(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return '';
  const latin = buf.toString('latin1');
  const pieces = [];
  const decodeStr = (s) => s
    .replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t')
    .replace(/\\([()\\])/g, '$1')
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
  const scrape = (txt) => {
    const tj = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
    let m;
    while ((m = tj.exec(txt)) !== null) { const d = decodeStr(m[1]).trim(); if (d) pieces.push(d); }
    const tja = /\[([^\]]{1,4000})\]\s*TJ/g;
    while ((m = tja.exec(txt)) !== null) {
      const sr = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      let sm, line = '';
      while ((sm = sr.exec(m[1])) !== null) line += decodeStr(sm[1]);
      if (line.trim()) pieces.push(line.trim());
    }
  };
  let pos = 0, n = 0;
  while (pos < latin.length && n < 500) {
    const a = latin.indexOf('stream', pos);
    if (a < 0) break;
    let b = a + 6;
    if (latin[b] === '\r' && latin[b + 1] === '\n') b += 2;
    else if (latin[b] === '\n' || latin[b] === '\r') b += 1;
    const c = latin.indexOf('endstream', b);
    if (c < 0) break;
    n++;
    const raw = buf.subarray(b, c);
    const hdr = latin.slice(Math.max(0, a - 260), a);
    if (/FlateDecode/i.test(hdr)) {
      try { scrape(zlib.inflateSync(raw).toString('latin1')); }
      catch { try { scrape(zlib.inflateRawSync(raw).toString('latin1')); } catch {} }
    } else scrape(raw.toString('latin1'));
    pos = c + 9;
  }
  if (!pieces.length) scrape(latin);
  return pieces.join(' ').replace(/[^\x09\x0A\x0D\x20-\x7E\u0900-\u097F]+/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
}

/** Pure-JS minimal ZIP central-directory reader for OOXML files (.docx, .pptx, .xlsx) — zero external deps! */
export function readZipEntries(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) return new Map();
  // Find End of Central Directory (0x06054b50)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return new Map();
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  let p = cdOffset;
  const end = Math.min(buf.length, cdOffset + cdSize);
  while (p + 46 <= end && buf.readUInt32LE(p) === 0x02014b50) {
    const compMethod = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    p += 46 + nameLen + extraLen + commentLen;
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) continue;
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    if (dataStart + compSize > buf.length || compSize > 20 * 1024 * 1024) continue;
    const slice = buf.subarray(dataStart, dataStart + compSize);
    try {
      const content = compMethod === 0 ? slice : compMethod === 8 ? zlib.inflateRawSync(slice, { maxOutputLength: 16 * 1024 * 1024 }) : null;
      if (content) entries.set(name, content);
    } catch {}
  }
  return entries;
}

const decodeXml = (s) => String(s || '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");

/** Extracts clean text from a Word (.docx) buffer. */
export function extractDocxText(buf) {
  const entries = readZipEntries(buf);
  const doc = entries.get('word/document.xml');
  if (!doc) return '';
  const xml = doc.toString('utf8');
  const paras = xml.split(/<\/w:p>/i).map((chunk) => {
    const runs = [...chunk.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/gi)].map((m) => decodeXml(m[1]));
    return runs.join('');
  }).filter((l) => l.trim());
  return paras.join('\n');
}

/** Extracts slide-by-slide text from a PowerPoint (.pptx) buffer. */
export function extractPptxText(buf) {
  const entries = readZipEntries(buf);
  const slides = [...entries.keys()]
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  const out = [];
  for (const s of slides) {
    const num = s.match(/\d+/)[0];
    const xml = entries.get(s).toString('utf8');
    const runs = [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/gi)].map((m) => decodeXml(m[1]).trim()).filter(Boolean);
    if (runs.length) out.push(`Slide ${num}: ${runs.join(' · ')}`);
  }
  return out.join('\n');
}

/** Extracts sheet-by-sheet cell tables from an Excel (.xlsx) buffer. */
export function extractXlsxText(buf) {
  const entries = readZipEntries(buf);
  const shared = [];
  const ss = entries.get('xl/sharedStrings.xml');
  if (ss) {
    const xml = ss.toString('utf8');
    for (const m of xml.matchAll(/<si[^>]*>([\s\S]*?)<\/si>/gi)) {
      const parts = [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/gi)].map((t) => decodeXml(t[1]));
      shared.push(parts.join(''));
    }
  }
  const sheets = [...entries.keys()]
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  const out = [];
  for (const sk of sheets) {
    const num = sk.match(/\d+/)[0];
    const xml = entries.get(sk).toString('utf8');
    const rows = [];
    for (const rm of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/gi)) {
      const cells = [];
      for (const cm of rm[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/gi)) {
        const attrs = cm[1], body = cm[2];
        const isShared = /\bt="s"/.test(attrs);
        const isInline = /\bt="inlineStr"/.test(attrs);
        let val = '';
        if (isInline) {
          val = [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/gi)].map((t) => decodeXml(t[1])).join('');
        } else {
          const vm = /<v[^>]*>([\s\S]*?)<\/v>/i.exec(body);
          if (vm) val = isShared ? (shared[Number(vm[1])] ?? '') : decodeXml(vm[1]);
        }
        const refM = /\br="([A-Za-z]{1,3})\d+"/.exec(attrs);
        if (refM) {
          let colIdx = 0;
          for (const ch of refM[1].toUpperCase()) colIdx = colIdx * 26 + (ch.charCodeAt(0) - 64);
          colIdx = Math.min(200, colIdx - 1);
          while (cells.length < colIdx) cells.push('');
          cells[colIdx] = val.trim();
        } else {
          cells.push(val.trim());
        }
      }
      if (cells.some(Boolean)) rows.push(cells.join('\t'));
    }
    if (rows.length) out.push(`Sheet ${num} (${rows.length} rows):\n${rows.slice(0, 120).join('\n')}`);
  }
  return out.join('\n\n');
}

/** Parses CSV/TSV safely (handles quoted fields with embedded commas). */
export function parseDelimited(text, sep = ',') {
  const rows = [];
  let row = [], cell = '', inQ = false;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cell += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export function serializeCsv(rows, sep = ',') {
  return rows.map((r) => r.map((v) => {
    const s = String(v ?? '');
    return s.includes(sep) || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(sep)).join('\n') + '\n';
}

/** Converts A1 cell notation ("B3") into 0-based { row, col }. */
export function parseA1(ref) {
  const m = /^([A-Za-z]{1,3})(\d+)$/.exec(String(ref || '').trim());
  if (!m) return null;
  const row = Number(m[2]) - 1;
  let col = 0;
  for (const ch of m[1].toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
  col -= 1;
  if (row < 0 || row > 50_000 || col < 0 || col > 200) return null;
  return { row, col };
}

/**
 * Universal Format-Agnostic Document Reader:
 * Reads PDF, DOCX, PPTX, XLSX, CSV, TSV, Markdown, JSON, TXT, or Code cleanly on pure CPU.
 */
export async function readAnyDocument(filePath, { maxChars = 24_000 } = {}) {
  if (!filePath || !existsSync(filePath)) return { ok: false, error: 'File not found.' };
  const st = await fs.stat(filePath);
  if (st.size > 20 * 1024 * 1024) return { ok: false, error: 'File exceeds 20 MB safety limit.' };
  const ext = path.extname(filePath).toLowerCase();
  let text = '', kind = ext.slice(1) || 'text';
  if (ext === '.pdf') text = extractPdfText(await fs.readFile(filePath));
  else if (ext === '.docx') text = extractDocxText(await fs.readFile(filePath));
  else if (ext === '.pptx') text = extractPptxText(await fs.readFile(filePath));
  else if (ext === '.xlsx') text = extractXlsxText(await fs.readFile(filePath));
  else if (ext === '.csv' || ext === '.tsv') {
    const raw = await fs.readFile(filePath, 'utf8');
    const rows = parseDelimited(raw, ext === '.tsv' ? '\t' : ',');
    text = `Dataset (${rows.length} rows × ${Math.max(0, ...rows.map((r) => r.length))} cols):\n` + rows.slice(0, 150).map((r) => r.join('\t')).join('\n');
  } else {
    text = await fs.readFile(filePath, 'utf8');
  }
  const truncated = text.length > maxChars;
  return {
    ok: true,
    file: path.basename(filePath),
    path: filePath,
    kind,
    totalChars: text.length,
    truncated,
    text: truncated ? `${text.slice(0, maxChars)}\n… [truncated ${text.length - maxChars} chars]` : text,
  };
}

/**
 * Updates specific A1 cells or appends rows inside a local CSV/TSV file, OR formats a TSV block
 * ready for instant paste into Google Sheets / Microsoft Excel without clicking cell-by-cell!
 */
export async function updateCsvDataset(filePath, { cells = {}, appendRows = [] } = {}) {
  const sep = path.extname(filePath).toLowerCase() === '.tsv' ? '\t' : ',';
  const rows = existsSync(filePath) ? parseDelimited(await fs.readFile(filePath, 'utf8'), sep) : [];
  let updated = 0;
  for (const [ref, val] of Object.entries(cells || {})) {
    const pos = parseA1(ref);
    if (!pos) continue;
    while (rows.length <= pos.row) rows.push([]);
    while (rows[pos.row].length <= pos.col) rows[pos.row].push('');
    rows[pos.row][pos.col] = String(val ?? '');
    updated++;
  }
  for (const r of appendRows || []) {
    if (Array.isArray(r)) { rows.push(r.map((v) => String(v ?? ''))); updated++; }
  }
  await fs.writeFile(filePath, serializeCsv(rows, sep), 'utf8');
  return { ok: true, file: path.basename(filePath), updated, totalRows: rows.length };
}

/** Formats a 2D array into tab-separated text so pasting into Google Sheets or Excel fills an entire grid in 1 keystroke! */
export function formatGridForSheetPaste(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map((r) => (Array.isArray(r) ? r : [r]).map((v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t'))
    .join('\n');
}

/** Copies text to Windows clipboard cleanly (used for instant multi-cell Google Sheets / Excel paste). */
export function copyToClipboardWin(text, { execImpl = execFile } = {}) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(false);
    const payload = String(text ?? '');
    if (!payload) return resolve(false);
    const child = execImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::InputEncoding = [System.Text.Encoding]::UTF8; $t = [Console]::In.ReadToEnd(); if ($t.Length -gt 0) { Set-Clipboard -Value $t }'], { timeout: 3000, windowsHide: true }, (err) => resolve(!err));
    try { child.stdin?.end(payload); } catch { resolve(false); }
  });
}
