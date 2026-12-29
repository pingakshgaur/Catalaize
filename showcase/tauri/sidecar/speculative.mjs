// Catalaize v3.3.0 — Layer 1: Speculative "Thought-Ahead" Shadow-Stream + Clipboard Alchemist.
// Runs 100% on CPU (0 GPU VRAM, 0 LLM tokens) WHILE the user is still speaking or copying text,
// so context is hot in RAM before the user even finishes their sentence.
import { xrayPeek } from './xray.mjs';

const SECRET_CLIP_RE = /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|nvapi-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{12,}\.eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{10,})/;
function hasCreditCard(text) {
  const matches = String(text || '').match(/\b(?:\d[ -]?){13,19}\b/g);
  if (!matches) return false;
  for (const m of matches) {
    const digits = m.replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) continue;
    let sum = 0, alt = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let n = digits.charCodeAt(i) - 48;
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n; alt = !alt;
    }
    if (sum % 10 === 0) return true;
  }
  return false;
}

const CODE_ERR_RE = /\b(Traceback \(most recent call last\)|SyntaxError|TypeError|ReferenceError|NullPointerException|UnhandledPromiseRejection|ERR_[A-Z0-9_]+|Exception in thread|panic:|Segmentation fault|at\s+\S+\.(?:js|mjs|ts|py|rs|java|cpp):\d+|EXIT=-?\d+)\b/;
const MATH_RE = /(?:^|\s)(?:solve|integral|derivative|d\/dx|lim|∑|√|\d+\s*[\^*/+-]\s*\d+\s*=|\b[a-z]\s*\^\s*\d+\s*[+-])/i;
const FOREIGN_RE = /[\u0900-\u097F\u0600-\u06FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0400-\u04FF]/;

/**
 * Pure-CPU Clipboard Alchemist classifier.
 * Never surfaces secrets/keys/cards. Returns a smart morph suggestion or null.
 */
export function classifyClipboard(rawText) {
  const text = String(rawText ?? '').trim();
  if (text.length < 14 || text.length > 16_000) return null;
  if (SECRET_CLIP_RE.test(text) || hasCreditCard(text)) return null;

  const preview = text.replace(/\s+/g, ' ').slice(0, 72) + (text.length > 72 ? '…' : '');

  // 1. Code error / stack trace
  if (CODE_ERR_RE.test(text)) {
    return {
      category: 'code_error',
      icon: '🔧',
      title: 'Error Detected',
      preview,
      actions: [
        { label: 'Fix error', prompt: `Fix this error concisely and explain the root cause:\n\n${text.slice(0, 3500)}` },
        { label: 'Explain', prompt: `Explain what this error means in plain English:\n\n${text.slice(0, 3500)}` },
      ],
    };
  }

  // 2. Structured table / CSV / JSON array
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const looksCsv = lines.length >= 3 && lines.slice(0, 4).every((l) => (l.match(/,/g) || []).length >= 2);
  const looksTsv = lines.length >= 3 && lines.slice(0, 4).every((l) => (l.match(/\t/g) || []).length >= 2);
  const looksJson = (text.startsWith('{') && text.endsWith('}')) || (text.startsWith('[') && text.endsWith(']'));
  if (looksCsv || looksTsv || (looksJson && text.length > 60)) {
    return {
      category: 'table_data',
      icon: '📊',
      title: looksJson ? 'JSON Data' : 'Table / CSV Data',
      preview,
      actions: [
        { label: 'Summarize', prompt: `Summarize the key insights from this data cleanly:\n\n${text.slice(0, 3500)}` },
        { label: 'Format table', prompt: `Clean and format this data into a readable markdown table:\n\n${text.slice(0, 3500)}` },
      ],
    };
  }

  // 3. URL / Link
  if (/^https?:\/\/\S+$/i.test(text)) {
    return {
      category: 'url',
      icon: '🔗',
      title: 'Web Link Copied',
      preview,
      actions: [
        { label: 'TL;DR', prompt: `Fetch and give me a crisp 3-bullet TL;DR of ${text}` },
        { label: 'Key facts', prompt: `Extract the most important facts from ${text}` },
      ],
    };
  }

  // 4. Math / Equation
  if (text.length <= 240 && MATH_RE.test(text)) {
    return {
      category: 'math',
      icon: '∑',
      title: 'Math Expression',
      preview,
      actions: [
        { label: 'Solve', prompt: `Solve this step-by-step and double-check the final answer:\n${text}` },
      ],
    };
  }

  // 5. Foreign / non-Latin script text
  if (FOREIGN_RE.test(text)) {
    return {
      category: 'foreign_text',
      icon: '🌐',
      title: 'Multilingual Text',
      preview,
      actions: [
        { label: 'Translate', prompt: `Translate this cleanly into natural English:\n\n${text.slice(0, 2500)}` },
        { label: 'Explain', prompt: `Explain what this text means in English:\n\n${text.slice(0, 2500)}` },
      ],
    };
  }

  // 6. Long prose block
  if (text.length >= 260) {
    return {
      category: 'long_text',
      icon: '✨',
      title: 'Long Text Copied',
      preview,
      actions: [
        { label: 'Summarize', prompt: `Give me a crisp 3-bullet summary of this text:\n\n${text.slice(0, 3500)}` },
        { label: 'Action items', prompt: `Extract any action items or next steps from this text:\n\n${text.slice(0, 3500)}` },
      ],
    };
  }

  return null;
}

const DOC_TRIGGER_RE = /\b(pdf|document|doc|edge|chrome|brave|background|report|notes|file|python|slide|sheet|page|book|chapter|manual|read\s+(?:out|that|my|the))\b/i;
const RECALL_TRIGGER_RE = /\b(earlier|before|around\s+\d|what\s+was\s+(?:that|i)|remember\s+what|history|time\s*machine|glanced\s+at|watching|reading\s+earlier|yesterday|this\s+morning)\b/i;

/**
 * Layer 1 Speculative "Thought-Ahead" Engine.
 * Ingests live interim speech chunks BEFORE the user finishes speaking and pre-fetches
 * X-Ray background documents or Time-Machine recall hits into a 15-second hot RAM cache.
 */
export function createSpeculativeEngine({ timeMachine = null, home, onPreheat = null, peekImpl = xrayPeek } = {}) {
  let lastRaw = '';
  let hot = null; // { kind, query, at, data, summary }
  let inflight = null;
  let timer = null;

  const formatPeek = (res) => {
    const lines = [];
    if (res.document) {
      lines.push(`[X-Ray Background Document: ${res.document.file} (${res.document.kind}, ${res.document.totalChars} chars)]`);
      for (const s of res.document.slices) {
        lines.push(`--- Excerpt #${s.idx} ---\n${s.text}`);
      }
    }
    if (res.windows?.length) {
      lines.push(`[Open Windows (no focus change): ${res.windows.slice(0, 8).map((w) => `${w.app}: ${w.title}`).join(' | ')}]`);
    }
    return lines.join('\n');
  };

  async function runSpeculation(text) {
    const t = String(text || '').trim();
    if (t.length < 8) return null;
    if (DOC_TRIGGER_RE.test(t)) {
      const data = await peekImpl({ query: t, home }).catch(() => null);
      if (data && (data.document || data.windows?.length)) {
        hot = { kind: 'xray', query: t, at: Date.now(), data, summary: formatPeek(data) };
        onPreheat?.({ kind: 'xray', label: data.document ? `X-Ray hot: ${data.document.file}` : `X-Ray: ${data.windowCount} windows` });
        return hot;
      }
    } else if (timeMachine && RECALL_TRIGGER_RE.test(t)) {
      const hits = timeMachine.recall(t, { sinceHours: 48, limit: 6 });
      if (hits.length) {
        const summary = '[Time-Machine Recall (local text-diff log)]\n' + hits.map((h) => `- ${new Date(h.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} [${h.app}] ${h.title}${h.url ? ` (${h.url})` : ''}`).join('\n');
        hot = { kind: 'recall', query: t, at: Date.now(), data: hits, summary };
        onPreheat?.({ kind: 'recall', label: `Time-Machine hot: ${hits.length} matches` });
        return hot;
      }
    }
    return null;
  }

  /** Called continuously on every interim speech transcript while the user is still talking. */
  function feedInterim(partialText) {
    const t = String(partialText || '').trim();
    if (t.length < 8 || t === lastRaw) return;
    lastRaw = t;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const p = runSpeculation(t).finally(() => { if (inflight === p) inflight = null; });
      inflight = p;
    }, 160);
    timer.unref?.();
  }

  /** Consumes pre-warmed context when the final spoken sentence arrives (0ms if already hot!). */
  async function consumeHotContext(finalText) {
    clearTimeout(timer);
    if (inflight) await Promise.race([inflight, new Promise((r) => setTimeout(r, 250))]);
    const t = String(finalText || '').trim();
    if (hot && Date.now() - hot.at <= 15_000) {
      const stillMatches = hot.kind === 'xray' ? DOC_TRIGGER_RE.test(t) : RECALL_TRIGGER_RE.test(t);
      const out = stillMatches ? hot : null;
      hot = null;
      if (out) return out;
    }
    // Quick on-demand check if user typed instead of speaking interim words
    if (DOC_TRIGGER_RE.test(t) && /\b(background|edge|chrome|brave|pdf|open\s+window|without\s+switching|read\s+(?:out|my|the))\b/i.test(t)) {
      return await runSpeculation(t);
    }
    if (timeMachine && RECALL_TRIGGER_RE.test(t)) {
      return await runSpeculation(t);
    }
    return null;
  }

  function clear() {
    clearTimeout(timer);
    hot = null;
    lastRaw = '';
  }

  return { feedInterim, consumeHotContext, clear, peekHot: () => hot };
}
