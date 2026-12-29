// Catalaize v3.3.0 — Granular App, Website & Folder Permission Manager.
// Enforced deterministically in code OUTSIDE the LLM (Claude Code PreToolUse gate):
// 4 Trust Levels: full (Full Access), read (Read-Only), ask (Ask First), block (Blacklisted / Hands-Off)
// 2 Global Modes: blacklist (Smart Blacklist — full real-PC freedom except blocked items) | whitelist (Strict Lockdown).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const TRUST_LEVELS = ['full', 'read', 'ask', 'block'];
export const PERM_MODES = ['blacklist', 'whitelist'];

const DEFAULT_RULES = [
  // Sensitive defaults are always Blacklisted out of the box (user can still inspect them clearly)
  { id: 'app:1password', kind: 'app', pattern: '1password', label: '1Password', level: 'block', builtin: true },
  { id: 'app:bitwarden', kind: 'app', pattern: 'bitwarden', label: 'Bitwarden', level: 'block', builtin: true },
  { id: 'app:keepass', kind: 'app', pattern: 'keepass', label: 'KeePass', level: 'block', builtin: true },
  { id: 'site:banking', kind: 'site', pattern: '*bank*', label: 'Banking Sites', level: 'block', builtin: true },
  // Everyday helpful defaults
  { id: 'app:spotify', kind: 'app', pattern: 'spotify', label: 'Spotify', level: 'full', builtin: false },
  { id: 'app:vscode', kind: 'app', pattern: 'code', label: 'VS Code', level: 'full', builtin: false },
  { id: 'site:youtube.com', kind: 'site', pattern: 'youtube.com', label: 'YouTube', level: 'full', builtin: false },
  { id: 'site:mail.google.com', kind: 'site', pattern: 'mail.google.com', label: 'Gmail', level: 'ask', builtin: false },
  { id: 'site:web.whatsapp.com', kind: 'site', pattern: 'web.whatsapp.com', label: 'WhatsApp Web', level: 'ask', builtin: false },
];

function normPattern(kind, raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (kind === 'site') {
    return s.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '').slice(0, 120);
  }
  if (kind === 'folder') {
    return s.replace(/\\/g, '/').replace(/\/+$/, '').slice(0, 260);
  }
  return s.replace(/\.exe$/i, '').slice(0, 80);
}

function wildcardMatch(kind, pattern, target) {
  const p = String(pattern || '').toLowerCase();
  const t = String(target || '').toLowerCase();
  if (!p || !t) return false;
  if (p.includes('*')) {
    const re = new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i');
    return re.test(t);
  }
  if (kind === 'site') return t === p || t.endsWith(`.${p}`);
  return t === p;
}

export function createPermissionManager({ filePath } = {}) {
  let state = {
    version: 1,
    mode: 'blacklist', // 'blacklist' (Smart Blacklist — full real-PC access except blocked) | 'whitelist' (Strict Whitelist)
    rules: DEFAULT_RULES.map((r) => ({ ...r })),
  };

  const save = () => {
    if (!filePath) return;
    try {
      mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
      writeFileSync(filePath, JSON.stringify(state, null, 2), { mode: 0o600 });
    } catch {}
  };

  if (filePath && existsSync(filePath)) {
    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf8'));
      if (raw && typeof raw === 'object') {
        if (PERM_MODES.includes(raw.mode)) state.mode = raw.mode;
        if (Array.isArray(raw.rules) && raw.rules.length) state.rules = raw.rules;
      }
    } catch {}
  }

  function setMode(mode) {
    if (!PERM_MODES.includes(mode)) return false;
    state.mode = mode;
    save();
    return true;
  }

  function upsertRule({ kind = 'app', pattern, label, level = 'full' }) {
    const k = ['app', 'site', 'folder'].includes(kind) ? kind : 'app';
    const pat = normPattern(k, pattern);
    const lvl = TRUST_LEVELS.includes(level) ? level : 'ask';
    if (!pat) return { ok: false, error: 'Enter an app name, domain, or folder path.' };
    const id = `${k}:${pat}`;
    const entry = {
      id,
      kind: k,
      pattern: pat,
      label: String(label || pat).trim().slice(0, 60),
      level: lvl,
      builtin: false,
    };
    const idx = state.rules.findIndex((r) => r.id === id);
    if (idx >= 0) state.rules[idx] = { ...state.rules[idx], ...entry, builtin: state.rules[idx].builtin };
    else state.rules.unshift(entry);
    save();
    return { ok: true, rule: entry };
  }

  function setRuleLevel(id, level) {
    if (!TRUST_LEVELS.includes(level)) return false;
    const rule = state.rules.find((r) => r.id === id);
    if (!rule) return false;
    rule.level = level;
    save();
    return true;
  }

  function removeRule(id) {
    const before = state.rules.length;
    state.rules = state.rules.filter((r) => r.id !== id || r.builtin);
    if (state.rules.length !== before) { save(); return true; }
    return false;
  }

  function reset() {
    state = { version: 1, mode: 'blacklist', rules: DEFAULT_RULES.map((r) => ({ ...r })) };
    save();
  }

  /**
   * Deterministic PreToolUse boundary evaluator.
   * actionKind: 'read' (screenshot/read/open/fetch) | 'act' (click/type/write/send/delete)
   * Returns: { allowed: boolean, needAsk: boolean, level, matchedRule, reason }
   */
  function evaluate({ kind = 'app', target = '', actionKind = 'act' } = {}) {
    const t = normPattern(kind, target);
    if (!t) {
      if (state.mode === 'whitelist') {
        return { allowed: false, needAsk: false, level: 'block', matchedRule: null, reason: 'Strict Whitelist Mode is ON — target could not be verified.' };
      }
      return { allowed: true, needAsk: false, level: 'full', matchedRule: null, reason: '' };
    }

    const candidates = state.rules.filter((r) => r.kind === kind);
    const matches = candidates.filter((r) => {
      if (kind === 'folder') {
        const normT = t.replace(/\\/g, '/');
        const normP = r.pattern.replace(/\\/g, '/');
        return normT === normP || normT.startsWith(`${normP}/`);
      }
      return wildcardMatch(kind, r.pattern, t);
    });
    // Most specific rule wins (longest non-wildcard pattern first); on tie, stricter trust level ('block') wins!
    const rank = { block: 4, read: 3, ask: 2, full: 1 };
    matches.sort((a, b) => {
      const aSpec = a.pattern.replace(/\*/g, '').length;
      const bSpec = b.pattern.replace(/\*/g, '').length;
      if (bSpec !== aSpec) return bSpec - aSpec;
      return (rank[b.level] || 0) - (rank[a.level] || 0);
    });
    const match = matches[0];

    if (match) {
      if (match.level === 'block') {
        return { allowed: false, needAsk: false, level: 'block', matchedRule: match, reason: `${match.label} is blacklisted in your Catalaize Permissions.` };
      }
      if (match.level === 'read' && actionKind === 'act') {
        return { allowed: false, needAsk: false, level: 'read', matchedRule: match, reason: `${match.label} is set to Read-Only in your Catalaize Permissions.` };
      }
      if (match.level === 'ask' && actionKind === 'act') {
        return { allowed: true, needAsk: true, level: 'ask', matchedRule: match, reason: `${match.label} is set to Ask First — confirm before acting.` };
      }
      return { allowed: true, needAsk: false, level: match.level, matchedRule: match, reason: '' };
    }

    // No explicit rule matched:
    if (state.mode === 'whitelist') {
      return {
        allowed: false,
        needAsk: false,
        level: 'block',
        matchedRule: null,
        reason: `Strict Whitelist Mode is ON — add "${target}" in System → Permissions to allow access.`,
      };
    }
    return { allowed: true, needAsk: false, level: 'full', matchedRule: null, reason: '' };
  }

  return {
    snapshot: () => ({ mode: state.mode, rules: state.rules.map((r) => ({ ...r })) }),
    setMode,
    upsertRule,
    setRuleLevel,
    removeRule,
    reset,
    evaluate,
  };
}
