// Continuous Self-Improving AI Ecosystem for Catalaize (evolution.mjs).
// Learns locally over time (zero cloud telemetry, stored atomically in DATA_DIR/evolution.json):
//   - Adapts to the user's style of speaking, writing, thinking, and decision-making
//   - Extracts and retains self-correction lessons from user feedback & task outcomes
//   - Deterministically verifies mathematical calculations (no eval) to self-correct math mistakes
//   - Tracks daily growth & evolution generation so Catalaize becomes sharper every day across ALL AI avatars
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const VERSION = 1;
const MAX_LESSONS = 40;

const DOMAIN_PATTERNS = [
  ['coding', /\b(code|bug|api|git|react|python|rust|javascript|typescript|node|sql|server|deploy|compile|function|script)\b/i],
  ['math', /\b(math|calc|calculate|equation|algebra|integral|derivative|matrix|percent|geometry|formula|probability)\b/i],
  ['design', /\b(design|ui|ux|color|theme|animation|pixel|3d|2d|layout|font|figma|visual|diagram)\b/i],
  ['writing', /\b(write|email|draft|essay|blog|summary|outline|copy|document|notes|report)\b/i],
  ['automation', /\b(automate|workflow|schedule|click|browser|hotkey|shortcut|pc|computer|file|folder)\b/i],
  ['research', /\b(research|compare|analyze|study|explain|how does|why does|benchmark|paper)\b/i],
];

const CORRECTION_RE = /^(?:no[,\s]+|actually[,\s]+|wrong[,\s]*|not quite[,\s]*|that'?s wrong|you (?:got|missed|miscalculated|forgot)|next time\b|always remember\b|don'?t\s+(?:ever\s+)?|stop\s+(?:doing|saying)\b|please\s+(?:be more|be less|speak|answer|keep)\b)/i;

export function emptyEvolution(today = dayKey()) {
  return {
    version: VERSION,
    enabled: true,
    createdDay: today,
    lastActiveDay: today,
    daysActive: 1,
    interactions: 0,
    mathVerified: 0,
    mathCorrected: 0,
    tasksSucceeded: 0,
    tasksRetried: 0,
    userProfile: {
      avgWords: 0,
      samples: 0,
      pacing: 'balanced',        // 'concise' | 'balanced' | 'detailed'
      tone: 'neutral',           // 'casual' | 'neutral' | 'formal'
      decisionStyle: 'balanced', // 'direct-action' | 'options-first' | 'analytical'
      domains: {},
    },
    lessons: [], // [{ id, category, text, hits, updatedAt }]
  };
}

export function dayKey(ms = Date.now()) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function evolutionGeneration(evo) {
  if (!evo) return '1.0';
  const score = (evo.daysActive - 1) * 0.1 + (evo.lessons?.length || 0) * 0.05 + Math.floor((evo.interactions || 0) / 25) * 0.1 + Math.floor((evo.mathVerified || 0) / 10) * 0.05;
  return (1 + score).toFixed(1);
}

/**
 * Safe deterministic arithmetic verifier (ZERO eval).
 * Finds explicit equations like "25 * 4 = 100" or "15% of 200 = 30" in an AI reply and verifies them.
 * Returns { checked, errors: [{ expr, claimed, actual }] }.
 */
export function verifyMathClaims(text) {
  const s = String(text ?? '');
  const errors = [];
  let checked = 0;

  // 1. Binary arithmetic: a op b = c (allows sentence-ending period while never truncating decimals)
  const binRe = /(?<![\w.])(-?\d+(?:\.\d+)?)\s*([+\-*/×÷])\s*(-?\d+(?:\.\d+)?)\s*=\s*(-?\d+(?:\.\d+)?)(?![\w]|\.\d)/g;
  for (const m of s.matchAll(binRe)) {
    const a = Number(m[1]), op = m[2], b = Number(m[3]), claimed = Number(m[4]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(claimed)) continue;
    if ((op === '/' || op === '÷') && b === 0) continue;
    const actual = op === '+' ? a + b : op === '-' ? a - b : (op === '*' || op === '×') ? a * b : a / b;
    checked++;
    const tol = Math.max(1e-4, Math.abs(actual) * 1e-3);
    if (Math.abs(actual - claimed) > tol) {
      errors.push({ expr: `${a} ${op} ${b}`, claimed, actual: Math.round(actual * 1e6) / 1e6 });
    }
  }

  // 2. Percentage: X% of Y = Z
  const pctRe = /(?<![\w.])(-?\d+(?:\.\d+)?)\s*%\s+of\s+(-?\d+(?:\.\d+)?)\s*(?:=|is|equals)\s*(-?\d+(?:\.\d+)?)(?![\w]|\.\d)/gi;
  for (const m of s.matchAll(pctRe)) {
    const p = Number(m[1]), base = Number(m[2]), claimed = Number(m[3]);
    if (!Number.isFinite(p) || !Number.isFinite(base) || !Number.isFinite(claimed)) continue;
    const actual = (p / 100) * base;
    checked++;
    const tol = Math.max(1e-4, Math.abs(actual) * 1e-3);
    if (Math.abs(actual - claimed) > tol) {
      errors.push({ expr: `${p}% of ${base}`, claimed, actual: Math.round(actual * 1e6) / 1e6 });
    }
  }

  return { checked, errors };
}

/** Detects whether a user utterance contains a self-correction or standing preference lesson. */
export function detectUserCorrection(text) {
  const clean = String(text ?? '').trim().replace(/\s+/g, ' ');
  if (clean.length < 10 || clean.length > 260) return null;
  if (!CORRECTION_RE.test(clean)) return null;
  const low = clean.toLowerCase();
  const category = /\b(math|calc|number|sum|total|percent|multiply|divide)\b/.test(low) ? 'math'
    : /\b(speak|voice|talk|shorter|brief|longer|detail|grammar|vocab|tone|speed)\b/.test(low) ? 'speaking'
      : /\b(draw|diagram|3d|2d|highlight|circle|color|animation)\b/.test(low) ? 'drawing'
        : /\b(click|window|app|screen|command|keyboard|mouse|ask me first|approval)\b/.test(low) ? 'pc-control'
          : 'reasoning';
  return { category, text: clean.slice(0, 180) };
}

export function createEvolution({ filePath, now = () => Date.now() } = {}) {
  let data = emptyEvolution(dayKey(now()));
  if (filePath && existsSync(filePath)) {
    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf8'));
      if (raw && typeof raw === 'object' && (!raw.version || raw.version <= VERSION)) {
        data = { ...emptyEvolution(dayKey(now())), ...raw, userProfile: { ...emptyEvolution().userProfile, ...(raw.userProfile || {}) } };
        if (!Array.isArray(data.lessons)) data.lessons = [];
      }
    } catch {}
  }

  let savePending = null;
  async function persist() {
    if (!filePath) return;
    const dir = path.dirname(filePath);
    const tmp = `${filePath}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`;
    try {
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
      await fs.rename(tmp, filePath);
    } catch {
      await fs.unlink(tmp).catch(() => {});
    }
  }
  const scheduleSave = () => {
    if (!filePath) return;
    clearTimeout(savePending);
    savePending = setTimeout(() => { savePending = null; persist().catch(() => {}); }, 400);
    savePending.unref?.();
  };

  function touchDay() {
    const today = dayKey(now());
    if (data.lastActiveDay !== today) {
      data.lastActiveDay = today;
      data.daysActive = (data.daysActive || 1) + 1;
    }
  }

  function addLesson(category, text) {
    const clean = String(text ?? '').trim().slice(0, 180);
    if (!clean) return null;
    const norm = clean.toLowerCase();
    const existing = data.lessons.find((l) => l.text.toLowerCase() === norm);
    if (existing) {
      existing.hits = (existing.hits || 1) + 1;
      existing.updatedAt = now();
      scheduleSave();
      return existing;
    }
    const item = { id: `ev-${randomBytes(4).toString('hex')}`, category: category || 'reasoning', text: clean, hits: 1, updatedAt: now() };
    data.lessons.unshift(item);
    if (data.lessons.length > MAX_LESSONS) data.lessons.length = MAX_LESSONS;
    scheduleSave();
    return item;
  }

  return {
    get state() { return data; },
    setEnabled(on) {
      data.enabled = !!on;
      scheduleSave();
    },
    observeUserMessage(text) {
      if (!data.enabled) return null;
      const clean = String(text ?? '').trim();
      if (!clean) return null;
      touchDay();
      data.interactions += 1;

      const words = clean.split(/\s+/).filter(Boolean).length;
      const up = data.userProfile;
      up.samples = (up.samples || 0) + 1;
      up.avgWords = Math.round(((up.avgWords * Math.min(up.samples - 1, 30) + words) / Math.min(up.samples, 31)) * 10) / 10;
      if (up.samples >= 3) {
        up.pacing = up.avgWords <= 9 ? 'concise' : up.avgWords >= 24 ? 'detailed' : 'balanced';
      }
      if (/\b(lol|lmao|bro|yo|pls|plz|gonna|wanna|urself|tbh|idk)\b/i.test(clean)) up.tone = 'casual';
      else if (/\b(kindly|furthermore|therefore|regarding|please advise|sincerely)\b/i.test(clean)) up.tone = 'formal';

      if (/\b(just do it|go ahead|execute|immediately|straight away|don't ask)\b/i.test(clean)) up.decisionStyle = 'direct-action';
      else if (/\b(compare|pros and cons|options|trade-?offs|which is better)\b/i.test(clean)) up.decisionStyle = 'options-first';
      else if (/\b(why|explain|deep dive|step by step|proof|architecture)\b/i.test(clean)) up.decisionStyle = 'analytical';

      for (const [domain, re] of DOMAIN_PATTERNS) {
        if (re.test(clean)) up.domains[domain] = (up.domains[domain] || 0) + 1;
      }

      const corr = detectUserCorrection(clean);
      const lesson = corr ? addLesson(corr.category, corr.text) : null;
      scheduleSave();
      return lesson;
    },
    observeAssistantReply(text) {
      if (!data.enabled) return { checked: 0, errors: [] };
      const res = verifyMathClaims(text);
      if (res.checked > 0) {
        data.mathVerified += res.checked;
        if (res.errors.length > 0) {
          data.mathCorrected += res.errors.length;
          for (const e of res.errors.slice(0, 2)) {
            addLesson('math', `Double-check arithmetic carefully (${e.expr} = ${e.actual}, not ${e.claimed}).`);
          }
        }
        scheduleSave();
      }
      return res;
    },
    recordOutcome({ ok, category = 'reasoning', note = '' } = {}) {
      if (!data.enabled) return;
      if (ok) data.tasksSucceeded += 1;
      else {
        data.tasksRetried += 1;
        if (note) addLesson(category, note);
      }
      scheduleSave();
    },
    addLesson,
    forgetLesson(id) {
      const before = data.lessons.length;
      data.lessons = data.lessons.filter((l) => l.id !== id);
      if (data.lessons.length !== before) scheduleSave();
      return data.lessons.length !== before;
    },
    reset() {
      data = emptyEvolution(dayKey(now()));
      scheduleSave();
    },
    flush: persist,
    summary() {
      const topDomains = Object.entries(data.userProfile.domains || {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([k]) => k);
      return {
        enabled: data.enabled,
        generation: evolutionGeneration(data),
        daysActive: data.daysActive,
        interactions: data.interactions,
        mathVerified: data.mathVerified,
        mathCorrected: data.mathCorrected,
        pacing: data.userProfile.pacing,
        tone: data.userProfile.tone,
        decisionStyle: data.userProfile.decisionStyle,
        topDomains,
        lessons: data.lessons.slice(0, 12),
      };
    },
  };
}

export function evolutionPromptBlock(evoSummary) {
  if (!evoSummary || !evoSummary.enabled) return '';
  const parts = [
    `Self-evolution Gen ${evoSummary.generation} (Day ${evoSummary.daysActive}, ${evoSummary.interactions} interactions learned — shared across all avatars):`,
    `- User cognitive & communication style: pacing=${evoSummary.pacing}, tone=${evoSummary.tone}, decision-making=${evoSummary.decisionStyle}${evoSummary.topDomains?.length ? `, core focus=${evoSummary.topDomains.join(', ')}` : ''}.`,
    `- Daily self-improvement mandate: verify all mathematical calculations step-by-step before stating totals, think critically before acting, adapt phrasing & creative initiative to match the user's thinking style, and apply learned lessons below without repeating past mistakes.`,
  ];
  if (evoSummary.lessons?.length) {
    parts.push('- Active self-correction lessons:');
    for (const l of evoSummary.lessons.slice(0, 8)) parts.push(`  • [${l.category}] ${l.text}`);
  }
  return parts.join('\n');
}
