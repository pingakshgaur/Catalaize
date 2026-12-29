// Catalaize v3.3.2 — Continuous Passive User Profiling ("Living User Dossier").
// Passively jots down genuine user details as you talk (Name, Age, Profession, City, Timezone,
// Emotions/Energy, Aesthetic/Style, Choices/Decisions, Interests, Likes & Dislikes) on pure CPU
// (<2ms per turn, 0 GPU VRAM, 0 extra LLM tokens, auto-scrubs secrets) and stores them cleanly
// in ~/Jarvis/Data/user-dossier.json (0o600) for the rebuilt zero-bloat Account Page!
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const SECRET_RE = /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|nvapi-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|password\s*(?:is|:|=)\s*\S+|\b(?:\d[ -]*?){13,16}\b)/i;

const EMOTION_PATTERNS = [
  { tag: 'excited', re: /\b(super\s+cool|awesome|amazing|love\s+this|hyped|woohoo|pumped|mind-?blowing|fire)\b/i },
  { tag: 'focused', re: /\b(focus|deep\s+work|ship\s+this|build|optimize|let'?s\s+go|finish\s+this)\b/i },
  { tag: 'curious', re: /\b(how\s+does|why\s+does|explain|brainstorm|what\s+if|curious|wonder)\b/i },
  { tag: 'frustrated', re: /\b(annoying|laggy|slow|sucks|broken|not\s+working|hate\s+when|tired\s+of|bloatware)\b/i },
  { tag: 'pragmatic', re: /\b(simple|clean|fast|zero\s+bloat|practical|to\s+the\s+point|free)\b/i },
];

const AESTHETIC_PATTERNS = [
  { tag: 'dark / matte black UI', re: /\b(dark\s+(?:mode|theme)|shade\s+of\s+black|matte\s+black)\b/i },
  { tag: 'pixel dots / neon techy', re: /\b(pixel(?:ated)?\s*dots?|techy|neon|cyber|glowing|aesthetic)\b/i },
  { tag: 'clean minimal zero-bloat', re: /\b(zero\s*bloat|minimal|clean\s+layout|no\s+bloatware|clutter-?free)\b/i },
  { tag: 'animated interactive visuals', re: /\b(3d\s+model|animations?|visuali[sz]e|flowchart|interactive)\b/i },
];

const INTEREST_PATTERNS = [
  { tag: 'AI & Autonomous Agents', re: /\b(ai\s+agent|llm|ollama|neural\s+network|transformer|claude\s+code|gemini|qwen)\b/i },
  { tag: 'Software Engineering', re: /\b(code|coding|python|javascript|rust|github|repo|api\s+key|debug|tauri)\b/i },
  { tag: 'Astrophysics & Science', re: /\b(black\s+hole|spacetime|time\s+loop|quantum|photosynthesis|physics)\b/i },
  { tag: 'Music & Streaming', re: /\b(spotify|jiosaavn|amazon\s+music|playlist|song|lo-?fi|gaana)\b/i },
  { tag: 'Gaming', re: /\b(steam|gaming|play(?:ing)?\s+a\s+game|rtx\s+3050|fps)\b/i },
  { tag: 'Productivity & Docs', re: /\b(gmail|google\s+sheets?|excel|pdf|ppt|slides|notes|calendar)\b/i },
];

const addUnique = (arr, val, max = 16) => {
  const clean = String(val || '').trim().replace(/[.!?,;]+$/, '').slice(0, 96);
  if (!clean || clean.length < 2) return false;
  if (arr.some((x) => x.toLowerCase() === clean.toLowerCase())) return false;
  arr.unshift(clean);
  if (arr.length > max) arr.length = max;
  return true;
};

export function createUserDossier({ filePath, now = () => Date.now() } = {}) {
  const localTz = (() => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
  })();

  let data = {
    version: 1,
    identity: {
      name: '',
      age: '',
      profession: '',
      city: '',
      timezone: localTz,
    },
    emotions: [],
    style: [],
    aesthetics: [],
    choices: [],
    interests: [],
    likes: [],
    dislikes: [],
    observations: 0,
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
          identity: { ...data.identity, ...(raw.identity || {}) },
        };
      }
    } catch {}
  }
  if (!data.identity.timezone && localTz) data.identity.timezone = localTz;

  /**
   * Passively inspects every user turn on pure CPU (<2ms) and records genuine traits
   * into the structured Living User Dossier without interrupting or burning LLM tokens.
   */
  function observeTurn(rawText) {
    const text = String(rawText || '').trim();
    if (!text || text.length < 4 || text.startsWith('(') || SECRET_RE.test(text)) return false;
    let changed = false;

    // 1. Identity signals (only when explicitly stated by the user!)
    const nameM = /\b(?:[Mm]y\s+name\s+is|[Cc]all\s+me|[Ii]'?m\s+named)\s+([A-Z][a-z]{1,24}(?:\s+[A-Z][a-z]{1,24})?)\b/.exec(text);
    if (nameM && !/^(?:here|good|fine|ready|back|using|trying|working|looking)$/i.test(nameM[1])) {
      if (data.identity.name !== nameM[1]) { data.identity.name = nameM[1]; changed = true; }
    }

    const ageM = /\b(?:(?:i\s+am|i'?m)\s+(\d{2})(?:\s*(?:years?\s+old|yrs?\s+old|y\/o))(?:\b|$)|my\s+age\s+is\s+(\d{2})\b)/i.exec(text);
    if (ageM) {
      const n = Number(ageM[1] || ageM[2]);
      if (n >= 10 && n <= 99 && data.identity.age !== String(n)) { data.identity.age = String(n); changed = true; }
    }

    const profM = /\b(?:i\s+am\s+(?:a|an)|i'?m\s+(?:a|an)|i\s+work\s+as\s+(?:a|an)|my\s+profession\s+is)\s+([a-zA-Z][a-zA-Z0-9 /&-]{2,42}?)(?:[.,!?]|\s+(?:and|in|at|from|who|building|studying)\b|$)/i.exec(text);
    if (profM && !/^(?:bit|little|lot|user|person|human|big\s+fan)$/i.test(profM[1].trim())) {
      const prof = profM[1].trim();
      if (data.identity.profession !== prof) { data.identity.profession = prof; changed = true; }
    }

    const cityM = /\b(?:[Ii]\s+live\s+in|[Ii]'?m\s+(?:from|based\s+in|staying\s+in)|[Ll]iving\s+in)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)\b/.exec(text);
    if (cityM && !/^(?:India|The|This|My|A|Chrome|Edge|Brave|Firefox|Windows|Visual Studio|VS Code|Word|Excel|Spotify|Discord|Notion|Gmail|YouTube|Slack|Zoom|Teams)$/i.test(cityM[1])) {
      if (data.identity.city !== cityM[1]) { data.identity.city = cityM[1]; changed = true; }
    }

    // 2. Emotions / Energy
    for (const p of EMOTION_PATTERNS) {
      if (p.re.test(text) && addUnique(data.emotions, p.tag, 8)) changed = true;
    }

    // 3. Aesthetics & Visual Style
    for (const p of AESTHETIC_PATTERNS) {
      if (p.re.test(text) && addUnique(data.aesthetics, p.tag, 10)) changed = true;
    }

    // 4. Communication Style Signals
    if (/\b(concise|short|brief|to\s+the\s+point|no\s+filler)\b/i.test(text)) {
      if (addUnique(data.style, 'concise & direct', 8)) changed = true;
    }
    if (/\b(hinglish|hindi|kholo|gaana|aawaz)\b/i.test(text)) {
      if (addUnique(data.style, 'English + Hindi bilingual', 8)) changed = true;
    }
    if (/\b(step\s+by\s+step|deep\s+dive|in\s+detail|explain\s+visually)\b/i.test(text)) {
      if (addUnique(data.style, 'visual step-by-step learner', 8)) changed = true;
    }

    // 5. Interests & Topics Resonated With
    for (const p of INTEREST_PATTERNS) {
      if (p.re.test(text) && addUnique(data.interests, p.tag, 12)) changed = true;
    }

    // 6. Explicit Choices, Likes & Dislikes
    const preferM = /\b(?:i\s+prefer|i\s+choose|i\s+use|i\s+want\s+everything)\s+([^.!?\n]{4,72})/i.exec(text);
    if (preferM && addUnique(data.choices, preferM[1].trim(), 12)) changed = true;

    const likeM = /\b(?:i\s+(?:really\s+)?(?:like|love|enjoy|resonate\s+with))\s+([^.!?\n]{3,68})/i.exec(text);
    if (likeM && !/^(?:it|this|that|to\s+say)$/i.test(likeM[1].trim()) && addUnique(data.likes, likeM[1].trim(), 12)) changed = true;

    const dislikeM = /\b(?:i\s+(?:don'?t|do\s+not)\s+(?:like|want)|i\s+hate)\s+([^.!?\n]{3,68})/i.exec(text);
    if (dislikeM && !/^(?:it|this|that|to)$/i.test(dislikeM[1].trim()) && addUnique(data.dislikes, dislikeM[1].trim(), 12)) changed = true;

    data.observations += 1;
    if (changed) {
      data.updatedAt = now();
      save();
    }
    return changed;
  }

  function updateIdentity(patch = {}) {
    for (const k of ['name', 'age', 'profession', 'city', 'timezone']) {
      if (typeof patch[k] === 'string') data.identity[k] = patch[k].trim().slice(0, 64);
    }
    data.updatedAt = now();
    save();
  }

  function addTag(category, value) {
    if (!Array.isArray(data[category])) return false;
    const ok = addUnique(data[category], value, 16);
    if (ok) { data.updatedAt = now(); save(); }
    return ok;
  }

  function removeTag(category, index) {
    if (!Array.isArray(data[category])) return false;
    if (index < 0 || index >= data[category].length) return false;
    data[category].splice(index, 1);
    data.updatedAt = now();
    save();
    return true;
  }

  function clear() {
    data.identity = { name: '', age: '', profession: '', city: '', timezone: localTz };
    data.emotions = []; data.style = []; data.aesthetics = [];
    data.choices = []; data.interests = []; data.likes = []; data.dislikes = [];
    data.updatedAt = now();
    save();
  }

  /** Ultra-compact (<75 tokens) digest for prefix-cached prompt injection. */
  function digest() {
    const bits = [];
    const id = data.identity;
    const idParts = [id.name, id.age ? `age ${id.age}` : '', id.profession, id.city, id.timezone].filter(Boolean);
    if (idParts.length) bits.push(`Bio: ${idParts.join(', ')}`);
    if (data.style.length) bits.push(`Style: ${data.style.slice(0, 2).join(', ')}`);
    if (data.aesthetics.length) bits.push(`Aesthetics: ${data.aesthetics.slice(0, 2).join(', ')}`);
    if (data.interests.length) bits.push(`Interests: ${data.interests.slice(0, 3).join(', ')}`);
    if (data.choices.length) bits.push(`Choices: ${data.choices.slice(0, 2).join('; ')}`);
    return bits.join(' | ').slice(0, 320);
  }

  return {
    observeTurn,
    updateIdentity,
    addTag,
    removeTag,
    clear,
    digest,
    snapshot: () => structuredClone({ ...data, digest: digest() }),
  };
}
