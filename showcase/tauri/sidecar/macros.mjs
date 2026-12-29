// Catalaize v3.3.0 — "Teach Once, Replay Forever" Visual Macro Alchemy (0-token replay)
// + Ghost Hands Background Approval Queue (Human-in-the-Loop floating pills).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const RECORD_START_RE = /^(?:(?:hey|hi|ok(?:ay)?|please|catalaize|jarvis|sarah|ultren|adrian|glayos|rita)[,:\s]+)*(?:watch\s+me\s+do\s+this(?:\s+once)?|start\s+recording\s+(?:a\s+)?macro|record\s+(?:a\s+)?macro)(?:\s+(?:called|named|as)\s+(.+))?$/i;
const RECORD_STOP_RE = /^(?:(?:hey|hi|ok(?:ay)?|please|catalaize|jarvis|sarah|ultren|adrian|glayos|rita)[,:\s]+)*(?:stop\s+recording(?:\s+macro)?|save\s+(?:this\s+)?macro(?:\s+as\s+(.+))?|finish\s+recording(?:\s+as\s+(.+))?)$/i;
const RUN_MACRO_RE = /^(?:(?:hey|hi|ok(?:ay)?|please|catalaize|jarvis|sarah|ultren|adrian|glayos|rita)[,:\s]+)*(?:run|replay|execute|play|start)\s+(?:my\s+)?(.+?)(?:\s+macro|\s+routine|\s+workflow)?$/i;

const slugify = (s) => String(s || '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 48) || `macro-${Date.now()}`;

const STARTER_MACROS = [
  {
    id: 'morning-workspace',
    name: 'Morning Workspace',
    trigger: 'morning workspace',
    createdAt: 0,
    runs: 0,
    steps: [
      { kind: 'url', target: 'https://mail.google.com', label: 'Open Gmail' },
      { kind: 'url', target: 'https://calendar.google.com', label: 'Open Google Calendar' },
      { kind: 'url', target: 'https://github.com', label: 'Open GitHub' },
    ],
  },
  {
    id: 'focus-music',
    name: 'Focus Music',
    trigger: 'focus music',
    createdAt: 0,
    runs: 0,
    steps: [
      { kind: 'url', target: 'https://open.spotify.com/search/lofi%20coding%20beats', label: 'Open Lo-Fi Beats on Spotify' },
    ],
  },
];

export function createMacroStore({ filePath, now = () => Date.now() } = {}) {
  let macros = [];
  let recording = null; // { name, startedAt, steps: [] }

  const save = () => {
    if (!filePath) return;
    try {
      mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
      writeFileSync(filePath, JSON.stringify({ version: 1, macros }, null, 2), { mode: 0o600 });
    } catch {}
  };

  if (filePath && existsSync(filePath)) {
    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf8'));
      if (Array.isArray(raw?.macros)) macros = raw.macros;
    } catch {}
  } else {
    macros = STARTER_MACROS.map((m) => ({ ...m, createdAt: now(), steps: m.steps.map((s) => ({ ...s })) }));
    save();
  }

  function startRecording(name = '') {
    recording = {
      name: String(name || '').trim() || `Routine ${macros.length + 1}`,
      startedAt: now(),
      steps: [],
    };
    return recording;
  }

  function recordStep(step) {
    if (!recording || !step || !step.kind) return false;
    const cleanStep = {
      kind: String(step.kind),
      target: String(step.target || '').slice(0, 500),
      label: String(step.label || step.target || step.kind).slice(0, 120),
    };
    // Deduplicate consecutive identical steps
    const prev = recording.steps[recording.steps.length - 1];
    if (prev && prev.kind === cleanStep.kind && prev.target === cleanStep.target) return false;
    if (recording.steps.length < 24) recording.steps.push(cleanStep);
    return true;
  }

  function stopRecording(saveAs = '') {
    if (!recording) return null;
    const rec = recording;
    recording = null;
    const finalName = String(saveAs || rec.name || '').trim() || `Routine ${macros.length + 1}`;
    if (!rec.steps.length) return { saved: false, name: finalName, steps: [] };
    const id = slugify(finalName);
    const entry = {
      id,
      name: finalName,
      trigger: finalName.toLowerCase(),
      createdAt: now(),
      runs: 0,
      steps: rec.steps,
    };
    const idx = macros.findIndex((m) => m.id === id);
    if (idx >= 0) macros[idx] = entry;
    else macros.unshift(entry);
    save();
    return { saved: true, macro: entry };
  }

  function saveMacro({ name, steps = [] }) {
    const cleanName = String(name || '').trim();
    const validSteps = (Array.isArray(steps) ? steps : [])
      .filter((s) => s && s.kind && s.target)
      .slice(0, 24)
      .map((s) => ({ kind: String(s.kind), target: String(s.target).slice(0, 500), label: String(s.label || s.target).slice(0, 120) }));
    if (!cleanName || !validSteps.length) return null;
    const id = slugify(cleanName);
    const entry = { id, name: cleanName, trigger: cleanName.toLowerCase(), createdAt: now(), runs: 0, steps: validSteps };
    const idx = macros.findIndex((m) => m.id === id);
    if (idx >= 0) macros[idx] = entry;
    else macros.unshift(entry);
    save();
    return entry;
  }

  function remove(id) {
    const before = macros.length;
    macros = macros.filter((m) => m.id !== id);
    if (macros.length !== before) { save(); return true; }
    return false;
  }

  /** Matches a spoken/typed voice macro command (record start / stop / zero-token replay). */
  function matchCommand(rawText) {
    const text = String(rawText || '').trim().replace(/[.!?]+$/, '');
    if (!text) return null;
    const sm = RECORD_START_RE.exec(text);
    if (sm) return { kind: 'record_start', name: (sm[1] || '').trim() };
    const em = RECORD_STOP_RE.exec(text);
    if (em) return { kind: 'record_stop', name: (em[1] || em[2] || '').trim() };
    const rm = RUN_MACRO_RE.exec(text);
    if (rm && rm[1]) {
      const needle = rm[1].trim().toLowerCase();
      const hit = macros.find((m) => m.trigger === needle || m.id === slugify(needle) || m.name.toLowerCase() === needle);
      if (hit) return { kind: 'run_macro', macro: hit };
    }
    return null;
  }

  async function executeMacro(macroOrId, { openUrl, sendMediaKey, runPrompt } = {}) {
    const id = typeof macroOrId === 'string' ? macroOrId : macroOrId?.id;
    const macro = macros.find((m) => m.id === id) || (typeof macroOrId === 'object' ? macroOrId : null);
    if (!macro) return { ok: false, error: 'Macro not found.' };
    let ran = 0;
    for (const s of macro.steps) {
      if (s.kind === 'url' && openUrl) { openUrl(s.target); ran++; }
      else if (s.kind === 'media' && sendMediaKey) { await sendMediaKey(s.target); ran++; }
      else if (s.kind === 'prompt' && runPrompt) { await runPrompt(s.target); ran++; }
    }
    macro.runs = (macro.runs || 0) + 1;
    macro.lastRunAt = now();
    save();
    return { ok: true, macro, ran, reply: `Ran ${macro.name} (${ran} step${ran === 1 ? '' : 's'}, 0 tokens).` };
  }

  return {
    list: () => macros.map((m) => ({ ...m, steps: m.steps.map((s) => ({ ...s })) })),
    isRecording: () => !!recording,
    recordingState: () => (recording ? { name: recording.name, steps: recording.steps.length, startedAt: recording.startedAt } : null),
    startRecording,
    recordStep,
    stopRecording,
    saveMacro,
    remove,
    matchCommand,
    executeMacro,
  };
}

// =========================================================================
// Ghost Hands — Non-Intrusive Background Action & Floating Approval Queue
// =========================================================================
export function createGhostHands({ emit, onExecute } = {}) {
  const queue = new Map(); // id -> { id, title, summary, kind, payload, createdAt }
  let seq = 0;

  function stage({ title, summary, kind = 'url', payload = {}, approveLabel = 'Approve', cancelLabel = 'Dismiss' }) {
    const id = `gh-${++seq}-${Date.now().toString(36)}`;
    const item = { id, title: String(title || 'Background Action').slice(0, 64), summary: String(summary || '').slice(0, 180), kind, payload, approveLabel, cancelLabel, createdAt: Date.now() };
    queue.set(id, item);
    emit?.({ ...item, actionKind: item.kind, kind: 'ghost_pill' });
    return item;
  }

  async function decide(id, approved) {
    const item = queue.get(id);
    if (!item) return { ok: false, error: 'Action expired.' };
    queue.delete(id);
    emit?.({ kind: 'ghost_pill_close', id });
    if (!approved) return { ok: true, approved: false, item };
    const res = onExecute ? await onExecute(item) : { ok: true };
    return { ok: true, approved: true, item, res };
  }

  function latestId() {
    let last = null;
    for (const k of queue.keys()) last = k;
    return last;
  }

  return {
    stage,
    decide,
    latestId,
    pending: () => [...queue.values()],
  };
}
