// Spoken & typed privacy commands (user-modifiable):
//   - muteMic:    switches off the AI's microphone so it stops listening to the user ("mute me", "mute my mic", "[name]mute me", …)
//   - muteAi:     silences the AI's spoken replies ("mute yourself", "[name] mute urself", …)
//   - unmuteAi:   re-enables spoken replies ("unmute yourself", …)
//   - hideScreen: hides the user's screen from the AI, blocking screenshots/window reads/live screen frames ("hide screen", …)
//   - showScreen: resumes sharing the screen with the AI ("show screen", …)

export const PRIVACY_ACTIONS = ['muteMic', 'muteAi', 'unmuteAi', 'hideScreen', 'showScreen', 'restCorner', 'comeBack'];

export const DEFAULT_PRIVACY_COMMANDS = {
  muteMic: ['mute me', 'mute my mic', 'turn off my mic', 'switch off my mic', 'switch off mic', 'stop listening', 'mic off'],
  muteAi: ['mute yourself', 'mute urself', 'be quiet', 'stop talking', 'silence'],
  unmuteAi: ['unmute yourself', 'unmute urself', 'talk again', 'speak again'],
  hideScreen: ['hide screen', 'hide my screen', 'stop sharing screen', 'screen off', 'privacy mode'],
  showScreen: ['show screen', 'show my screen', 'share screen', 'resume screen', 'screen on'],
  restCorner: ['go away', 'keep quiet', 'step aside', 'park in the corner', 'rest in the corner', 'stay in the corner', 'dock bottom left', 'dock top center', 'chill in the corner'],
  comeBack: ['come back', 'come here', 'follow me', 'follow my cursor', 'dock to cursor', 'back to cursor', 'wake up'],
};

export const PRIVACY_LABELS = {
  muteMic: { label: 'Mute my mic', hint: 'Stops the AI from listening to your microphone.' },
  muteAi: { label: 'Mute AI voice', hint: 'Silences spoken replies and parks the AI calmly in the corner.' },
  unmuteAi: { label: 'Unmute AI voice', hint: 'Turns spoken replies back on and brings the AI to your cursor.' },
  hideScreen: { label: 'Hide screen from AI', hint: 'Blocks screenshots, window reads, and live screen frames.' },
  showScreen: { label: 'Show screen to AI', hint: 'Allows the AI to see your screen again.' },
  restCorner: { label: 'Rest in corner / edge', hint: 'Sends the AI to rest calmly at the bottom-left corner or upper-center edge.' },
  comeBack: { label: 'Come back to cursor', hint: 'Wakes the AI from its resting corner and docks it back to your cursor.' },
};

export function normalizePhrase(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/\burself\b/g, 'yourself')
    .replace(/\byr\b/g, 'your')
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseCommandList(input) {
  const arr = Array.isArray(input) ? input : String(input ?? '').split(/[\n,]+/);
  const out = [];
  for (const raw of arr) {
    const clean = String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (clean && !out.some((x) => normalizePhrase(x) === normalizePhrase(clean))) out.push(clean);
    if (out.length >= 16) break;
  }
  return out;
}

export function privacyCommandsOf(saved) {
  const src = saved && typeof saved === 'object' ? saved : {};
  const out = {};
  for (const key of PRIVACY_ACTIONS) {
    const custom = Array.isArray(src[key]) ? parseCommandList(src[key]) : null;
    out[key] = custom && custom.length ? custom : [...DEFAULT_PRIVACY_COMMANDS[key]];
  }
  return out;
}

const POLITE_PREFIX = /^(?:hey\s+|ok\s+|okay\s+|please\s+|can you\s+|could you\s+|would you\s+|go ahead and\s+)+/;
const POLITE_SUFFIX = /(?:\s+please|\s+now|\s+for me|\s+right now)+$/;

function stripNames(norm, names) {
  let s = norm;
  const cleanNames = (names || [])
    .map((n) => normalizePhrase(n))
    .filter((n) => n.length >= 2)
    .sort((a, b) => b.length - a.length);
  for (let pass = 0; pass < 3; pass++) {
    const before = s;
    s = s.replace(POLITE_PREFIX, '').replace(POLITE_SUFFIX, '').trim();
    for (const name of cleanNames) {
      // Matches both "jarvis mute me" and glued "[name]mute me" (e.g. "jarvismute me").
      if (s.startsWith(`${name} `)) s = s.slice(name.length + 1).trim();
      else if (s.startsWith(name) && s.length > name.length + 2) s = s.slice(name.length).trim();
      if (s.endsWith(` ${name}`)) s = s.slice(0, -(name.length + 1)).trim();
    }
    if (s === before) break;
  }
  return s;
}

/**
 * Checks whether a spoken or typed utterance matches a user-configured privacy command.
 * Returns { action, phrase } or null.
 */
export function matchPrivacyCommand(utterance, { commands = DEFAULT_PRIVACY_COMMANDS, names = ['jarvis', 'ultren', 'glayos', 'sarah', 'adrian', 'rita', 'rita x'] } = {}) {
  const norm = normalizePhrase(utterance);
  if (!norm || norm.length > 120) return null;
  const stripped = stripNames(norm, names);
  const candidates = stripped && stripped !== norm ? [stripped, norm] : [norm];
  const merged = privacyCommandsOf(commands);
  for (const action of PRIVACY_ACTIONS) {
    for (const phrase of merged[action]) {
      const target = normalizePhrase(phrase);
      if (!target) continue;
      if (candidates.includes(target)) return { action, phrase };
    }
  }
  return null;
}

export const SCREEN_PRIVACY_TOOLS = new Set(['take_screenshot', 'read_window', 'list_windows', 'act_in_app']);

export function screenHiddenError(commands) {
  const showCmd = privacyCommandsOf(commands).showScreen[0] || 'show screen';
  return `Screen sharing is hidden right now for privacy. Say "${showCmd}" or turn off Hide Screen in Settings to let me see your screen again.`;
}
