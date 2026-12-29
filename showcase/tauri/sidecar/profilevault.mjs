// Catalaize v3.3.0 — 1-Click "Import Memory from Any AI" + Pre-Onboarding Local Auto-Discovery
// + 2-Tier Zero-Bloat Profile Vault (~100-token Prefix-Cached Identity Card + On-Demand Deep Vault).
// 100% local on disk (0o600), zero GPU VRAM, zero personal form friction (never asks address/DOB!).
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const AI_MEMORY_EXPORT_PROMPT = [
  'Summarize everything useful you know about me so I can import it into my private local desktop AI assistant (Catalaize).',
  'Omit all sensitive private details (no passwords, API keys, home address, phone number, date of birth, or financial info).',
  'Format your answer cleanly using these exact section headers and short bullet points:',
  '[Style] How I like answers (tone, length, language, formatting)',
  '[Skills & Tools] My technical/creative skills, favorite apps, and workflows',
  '[Projects & Goals] What I am currently building, studying, or working toward',
  '[Preferences] My interests, music/media tastes, habits, and pet peeves',
].join('\n');

export const AI_IMPORT_PLATFORMS = [
  { id: 'chatgpt', label: 'ChatGPT', url: 'https://chatgpt.com' },
  { id: 'claude', label: 'Claude', url: 'https://claude.ai' },
  { id: 'gemini', label: 'Gemini', url: 'https://gemini.google.com' },
  { id: 'perplexity', label: 'Perplexity', url: 'https://www.perplexity.ai' },
  { id: 'grok', label: 'Grok', url: 'https://grok.com' },
];

const SECRET_LINE_RE = /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|nvapi-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|password\s*[:=]\s*\S+|\b(?:\d[ -]*?){13,16}\b)/i;

const SECTION_MAP = [
  { key: 'style', re: /^(?:\[?\s*style\s*\]?|communication\s+style|tone)$/i },
  { key: 'skills', re: /^(?:\[?\s*skills(?:\s*(?:&|and)\s*tools)?\s*\]?|tools|stack|background)$/i },
  { key: 'projects', re: /^(?:\[?\s*projects(?:\s*(?:&|and)\s*goals)?\s*\]?|goals|current\s+work)$/i },
  { key: 'preferences', re: /^(?:\[?\s*preferences\s*\]?|interests|habits|routines|likes)$/i },
];

/**
 * Parses pasted memory exported from ChatGPT / Claude / Gemini / Perplexity / Grok (or freeform bio text)
 * into clean tagged sections, automatically scrubbing accidental secrets/keys/cards.
 */
export function parseImportedMemory(rawText, source = 'pasted') {
  const lines = String(rawText || '').split(/\r?\n/);
  const sections = { style: [], skills: [], projects: [], preferences: [] };
  let current = 'preferences';

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (SECRET_LINE_RE.test(trimmed)) continue;

    // Detect section headers like "[Style]", "## Skills & Tools", "**Projects & Goals:**"
    const headerCandidate = trimmed.replace(/^[#*\-\s]+/, '').replace(/[*:\s]+$/, '');
    const matchedSec = SECTION_MAP.find((s) => s.re.test(headerCandidate));
    if (matchedSec) {
      current = matchedSec.key;
      continue;
    }
    // Inline header like "[Style] Concise, direct, English/Hindi"
    const inlineM = /^\[([A-Za-z &]+)\]\s*(.+)$/.exec(trimmed);
    if (inlineM) {
      const sec = SECTION_MAP.find((s) => s.re.test(inlineM[1].trim()));
      if (sec) {
        current = sec.key;
        const val = inlineM[2].trim().slice(0, 220);
        if (val.length >= 3) sections[current].push(val);
        continue;
      }
    }

    const bullet = trimmed.replace(/^[-•*▪︎\d.)]+\s+/, '').trim().slice(0, 220);
    if (bullet.length < 3) continue;
    if (sections[current].length < 16 && !sections[current].includes(bullet)) {
      sections[current].push(bullet);
    }
  }

  const totalItems = Object.values(sections).reduce((a, arr) => a + arr.length, 0);
  return { source, importedAt: Date.now(), totalItems, sections };
}

/**
 * Lightweight 1-second local hardware + installed-app auto-discovery (pure CPU, 0 tokens, 0 VRAM).
 * Everything detected is returned transparently so the user can approve/uncheck any item.
 */
export function discoverLocalEnvironment({ execImpl = execFile, platform = process.platform } = {}) {
  return new Promise((resolve) => {
    const user = (() => { try { return os.userInfo().username || ''; } catch { return ''; } })();
    const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
    const ramGb = Math.round(os.totalmem() / (1024 ** 3));
    const base = { user, tz, ramGb, platform, gpu: '', vramGb: 0, apps: [] };
    if (platform !== 'win32') return resolve(base);

    const ps = [
      '$gpu = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Select-Object -First 2 Name,AdapterRAM;',
      '$qw = (Get-ItemProperty "HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*" -Name HardwareInformation.qwMemorySize -ErrorAction SilentlyContinue | ForEach-Object { $_."HardwareInformation.qwMemorySize" } | Measure-Object -Maximum).Maximum;',
      '$cmds = @("code","python","node","git","ollama","chrome","msedge","brave","spotify","steam","discord","figma") | Where-Object { Get-Command $_ -ErrorAction SilentlyContinue };',
      '$pf86 = ${env:ProgramFiles(x86)};',
      '$paths = @("$env:LOCALAPPDATA\\Programs\\Microsoft VS Code\\Code.exe","$env:APPDATA\\Spotify\\Spotify.exe","$env:ProgramFiles\\BraveSoftware\\Brave-Browser\\Application\\brave.exe","$pf86\\Steam\\steam.exe","$env:LOCALAPPDATA\\Discord\\Update.exe") | Where-Object { Test-Path $_ } | ForEach-Object { Split-Path $_ -Leaf };',
      '[PSCustomObject]@{ gpu=$gpu; qw=$qw; cmds=$cmds; paths=$paths } | ConvertTo-Json -Compress -Depth 3',
    ].join(' ');
    execImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 3500, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve(base);
      try {
        const parsed = JSON.parse(String(stdout).trim());
        const gpus = Array.isArray(parsed.gpu) ? parsed.gpu : parsed.gpu ? [parsed.gpu] : [];
        const bestGpu = gpus.find((g) => /nvidia|rtx|gtx|radeon|rx/i.test(String(g?.Name || ''))) || gpus[0];
        const gpu = String(bestGpu?.Name || '').trim();
        const rawBytes = Number(parsed.qw) > Number(bestGpu?.AdapterRAM || 0) ? Number(parsed.qw) : Number(bestGpu?.AdapterRAM || 0);
        const vramGb = rawBytes ? Math.round((rawBytes / (1024 ** 3)) * 10) / 10 : 0;
        const appMap = {
          code: 'VS Code', 'Code.exe': 'VS Code', python: 'Python', node: 'Node.js', git: 'Git', ollama: 'Ollama',
          chrome: 'Chrome', msedge: 'Edge', brave: 'Brave', 'brave.exe': 'Brave', spotify: 'Spotify', 'Spotify.exe': 'Spotify',
          steam: 'Steam', 'steam.exe': 'Steam', discord: 'Discord', 'Update.exe': 'Discord', figma: 'Figma',
        };
        const rawApps = [...(Array.isArray(parsed.cmds) ? parsed.cmds : parsed.cmds ? [parsed.cmds] : []), ...(Array.isArray(parsed.paths) ? parsed.paths : parsed.paths ? [parsed.paths] : [])];
        const apps = [...new Set(rawApps.map((x) => appMap[x] || x).filter(Boolean))];
        resolve({ ...base, gpu, vramGb, apps });
      } catch {
        resolve(base);
      }
    });
  });
}

/**
 * 2-Tier Zero-Bloat Local Profile Vault (`~/Jarvis/Data/profile-vault.json`, 0o600):
 * - Tier 1: Compact ~100-token Identity Card (prefix-cached, zero bloat!)
 * - Tier 2: On-Demand Deep Vault (0 tokens unless the prompt matches a section!)
 */
export function createProfileVault({ filePath } = {}) {
  let data = {
    version: 1,
    detected: { gpu: '', vramGb: 0, ramGb: 0, tz: '', apps: [], approved: false },
    sections: { style: [], skills: [], projects: [], preferences: [] },
    enabledSections: { style: true, skills: true, projects: true, preferences: true },
    sources: [],
    updatedAt: 0,
  };

  const save = () => {
    if (!filePath) return;
    try {
      mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
      writeFileSync(filePath, JSON.stringify(data, null, 2), { mode: 0o600 });
    } catch {}
  };

  if (filePath && existsSync(filePath)) {
    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf8'));
      if (raw && typeof raw === 'object') {
        data = {
          ...data,
          ...raw,
          sections: { ...data.sections, ...(raw.sections || {}) },
          enabledSections: { ...data.enabledSections, ...(raw.enabledSections || {}) },
          detected: { ...data.detected, ...(raw.detected || {}) },
        };
      }
    } catch {}
  }

  function importMemory(rawText, source = 'ai-export') {
    const parsed = parseImportedMemory(rawText, source);
    if (!parsed.totalItems) return { ok: false, added: 0 };
    let added = 0;
    for (const key of ['style', 'skills', 'projects', 'preferences']) {
      for (const item of parsed.sections[key]) {
        if (!data.sections[key].includes(item) && data.sections[key].length < 24) {
          data.sections[key].push(item);
          added++;
        }
      }
    }
    if (!data.sources.includes(source)) data.sources.push(source);
    data.updatedAt = Date.now();
    save();
    return { ok: true, added, totalItems: totalCount() };
  }

  function setDetected(envInfo, approved = true) {
    data.detected = {
      gpu: String(envInfo?.gpu || '').slice(0, 80),
      vramGb: Number(envInfo?.vramGb) || 0,
      ramGb: Number(envInfo?.ramGb) || 0,
      tz: String(envInfo?.tz || '').slice(0, 60),
      apps: Array.isArray(envInfo?.apps) ? envInfo.apps.slice(0, 16) : [],
      approved: !!approved,
    };
    data.updatedAt = Date.now();
    save();
  }

  function toggleSection(key) {
    if (!(key in data.enabledSections)) return;
    data.enabledSections[key] = !data.enabledSections[key];
    data.updatedAt = Date.now();
    save();
  }

  function removeItem(section, index) {
    if (!Array.isArray(data.sections[section])) return false;
    if (index < 0 || index >= data.sections[section].length) return false;
    data.sections[section].splice(index, 1);
    data.updatedAt = Date.now();
    save();
    return true;
  }

  function clear() {
    data.sections = { style: [], skills: [], projects: [], preferences: [] };
    data.sources = [];
    data.updatedAt = Date.now();
    save();
  }

  function totalCount() {
    return Object.values(data.sections).reduce((a, arr) => a + arr.length, 0);
  }

  /** Tier 1: Ultra-compact ~80-120 token Identity Card for static prefix caching (ZERO bloat!). */
  function identityCard({ name = '', role = '' } = {}) {
    const parts = [];
    if (name || role) parts.push(`User: ${name || 'User'}${role ? ` (${role})` : ''}`);
    if (data.enabledSections.style && data.sections.style.length) {
      parts.push(`Style: ${data.sections.style.slice(0, 2).join('; ').slice(0, 110)}`);
    }
    if (data.detected.approved && (data.detected.gpu || data.detected.apps.length)) {
      const hw = [data.detected.gpu, data.detected.vramGb ? `${data.detected.vramGb}GB VRAM` : ''].filter(Boolean).join(' ');
      const appStr = data.detected.apps.slice(0, 6).join(', ');
      parts.push(`Env: ${[hw, appStr].filter(Boolean).join(' · ').slice(0, 110)}`);
    }
    const avail = Object.entries(data.sections)
      .filter(([k, arr]) => data.enabledSections[k] && arr.length)
      .map(([k]) => k);
    if (avail.length) parts.push(`Vault: [${avail.join(', ')}]`);
    return parts.join(' | ').slice(0, 420);
  }

  /** Tier 2: On-Demand Deep Vault — pulls ONLY matching ~200-token slices when a prompt needs them (0 tokens on normal tasks!). */
  function queryDeepSlice(promptText = '') {
    const q = String(promptText || '').toLowerCase();
    if (!q || q.length < 8) return '';
    const hits = [];
    if (data.enabledSections.projects && data.sections.projects.length && /\b(project|build|app|goal|work|pitch|roadmap|internship|career|resume|portfolio|catalaize|startup|next)\b/.test(q)) {
      hits.push(`[User Projects & Goals]: ${data.sections.projects.slice(0, 5).join(' • ')}`);
    }
    if (data.enabledSections.skills && data.sections.skills.length && /\b(skill|stack|code|python|js|tool|framework|learn|tech|setup|app|software|language)\b/.test(q)) {
      hits.push(`[User Skills & Tools]: ${data.sections.skills.slice(0, 5).join(' • ')}`);
    }
    if (data.enabledSections.preferences && data.sections.preferences.length && /\b(recommend|suggest|music|movie|game|book|prefer|like|routine|habit|gift|food)\b/.test(q)) {
      hits.push(`[User Preferences]: ${data.sections.preferences.slice(0, 5).join(' • ')}`);
    }
    return hits.join('\n').slice(0, 750);
  }

  return {
    snapshot: (meta = {}) => ({
      ...data,
      totalItems: totalCount(),
      identityCard: identityCard(meta),
      exportPrompt: AI_MEMORY_EXPORT_PROMPT,
      platforms: AI_IMPORT_PLATFORMS,
    }),
    importMemory,
    setDetected,
    toggleSection,
    removeItem,
    clear,
    identityCard,
    queryDeepSlice,
  };
}
