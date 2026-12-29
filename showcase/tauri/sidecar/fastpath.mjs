// Ultra-fast (<20ms) single & compound Voice-to-Action command router for Catalaize v3.2.0.
// Intercepts direct single AND multi-step commands (YouTube search, Gmail open/compose/search,
// Google Drive/Photos/Calendar, Spotify/JioSaavn/Amazon/YouTube/Apple Music, Media keys,
// Google web search, and common desktop apps) with ZERO LLM tokens burned and ZERO clicking loops.
import { googleAppUrl, musicUrl, sendMediaKey } from './nativeapps.mjs';

const clean = (s) => String(s ?? '')
  .replace(/^(?:(?:hey|hi|hello|good\s+(?:morning|afternoon|evening)|ok(?:ay)?|yo|please|can\s+you|could\s+you|would\s+you|catalaize|jarvis|sarah|ultren|adrian|glayos|rita)[,:.\s]+)+/i, '')
  .replace(/(?:[,\s]+(?:please|for\s+me|right\s+now|now))+[.!?,]*$/i, '')
  .replace(/[.!?,]+$/g, '')
  .replace(/\s+/g, ' ')
  .trim();

const MUSIC_ALIASES = [
  { id: 'jiosaavn', label: 'JioSaavn', re: /\b(?:jio\s*saavn|saavn)\b/i },
  { id: 'amazon-music', label: 'Amazon Music', re: /\bamazon\s*music\b/i },
  { id: 'youtube-music', label: 'YouTube Music', re: /\b(?:youtube|yt)\s*music\b/i },
  { id: 'apple-music', label: 'Apple Music', re: /\bapple\s*music\b/i },
  { id: 'spotify', label: 'Spotify', re: /\bspotify\b/i },
];

const GOOGLE_ALIASES = [
  { id: 'gmail', label: 'Gmail', re: /\b(?:g\s*mail|email|emails|inbox|mail)\b/i },
  { id: 'google-drive', label: 'Google Drive', re: /\b(?:google\s*drive|g\s*drive|my\s*drive)\b/i },
  { id: 'google-photos', label: 'Google Photos', re: /\b(?:google\s*photos?|my\s*photos?)\b/i },
  { id: 'google-calendar', label: 'Google Calendar', re: /\b(?:google\s*calendar|my\s*calendar|calendar)\b/i },
];

const DIRECT_SITES = [
  { label: 'YouTube', re: /^(?:open|launch|go to|show|start)\s+youtube$|^youtube\s+(?:kholo|open\s*karo)$/i, url: 'https://www.youtube.com' },
  { label: 'WhatsApp Web', re: /^(?:open|launch|go to|show)\s+whatsapp$|^whatsapp\s+(?:kholo|open\s*karo)$/i, url: 'https://web.whatsapp.com' },
  { label: 'GitHub', re: /^(?:open|launch|go to|show)\s+github$|^github\s+(?:kholo|open\s*karo)$/i, url: 'https://github.com' },
  { label: 'Reddit', re: /^(?:open|launch|go to|show)\s+reddit$|^reddit\s+(?:kholo|open\s*karo)$/i, url: 'https://www.reddit.com' },
  { label: 'ChatGPT', re: /^(?:open|launch|go to|show)\s+chatgpt$/i, url: 'https://chatgpt.com' },
  { label: 'Instagram', re: /^(?:open|launch|go to|show)\s+instagram$/i, url: 'https://www.instagram.com' },
  { label: 'LinkedIn', re: /^(?:open|launch|go to|show)\s+linkedin$/i, url: 'https://www.linkedin.com' },
  { label: 'Discord', re: /^(?:open|launch|go to|show)\s+discord$/i, url: 'https://discord.com/app' },
  { label: 'Google', re: /^(?:open|launch|go to|show)\s+google$/i, url: 'https://www.google.com' },
];

const DESKTOP_APPS = [
  { label: 'Notepad', re: /^(?:open|launch|start)\s+notepad$/i, target: 'notepad.exe' },
  { label: 'Calculator', re: /^(?:open|launch|start)\s+(?:calculator|calc)$/i, target: 'calc.exe' },
  { label: 'File Explorer', re: /^(?:open|launch|start)\s+(?:file\s+explorer|explorer|my\s+files)$/i, target: 'explorer.exe' },
  { label: 'Windows Settings', re: /^(?:open|launch|start)\s+(?:windows\s+)?settings$/i, target: 'ms-settings:' },
  { label: 'Task Manager', re: /^(?:open|launch|start)\s+task\s+manager$/i, target: 'taskmgr.exe' },
  { label: 'VS Code', re: /^(?:open|launch|start)\s+(?:vs\s*code|visual\s+studio\s+code)$/i, target: 'code' },
  { label: 'Chrome', re: /^(?:open|launch|start)\s+(?:google\s+)?chrome$/i, target: 'chrome' },
  { label: 'Terminal', re: /^(?:open|launch|start)\s+(?:terminal|command\s+prompt|powershell)$/i, target: 'wt' },
];

// Complex reasoning / summarization / drafting tasks must go to the LLM, never hijacked by fast-path.
const COMPLEX_RE = /\b(?:summarize|summarise|explain|analyze|analyse|compare|debug|write\s+me\s+(?:a|an)\s+(?:code|script|essay|story)|reply\s+to\s+(?:all|my|the)|summarize\s+all)\b/i;

function matchSingle(rawText, { enabledApps = [] } = {}) {
  const text = clean(rawText);
  if (!text || text.length > 150) return null;
  if (COMPLEX_RE.test(text)) return null;

  // 1. Instant Media Controls (English + Hindi)
  if (/^(?:pause|pause\s+(?:the\s+)?(?:music|song|track|audio|video)|gaana\s+roko|music\s+roko)$/i.test(text)) {
    return { kind: 'media', action: 'play_pause', tool: 'Media: play_pause', reply: 'Paused.' };
  }
  if (/^(?:resume|unpause|resume\s+(?:the\s+)?(?:music|song|track|audio)|play\s+(?:the\s+)?music|gaana\s+chalao)$/i.test(text)) {
    return { kind: 'media', action: 'play_pause', tool: 'Media: play_pause', reply: 'Playing.' };
  }
  if (/^(?:next|next\s+(?:song|track|music)|skip\s+(?:this\s+)?(?:song|track)|agla\s+gaana)$/i.test(text)) {
    return { kind: 'media', action: 'next', tool: 'Media: next', reply: 'Next track.' };
  }
  if (/^(?:previous|prev|previous\s+(?:song|track)|last\s+song|pichla\s+gaana)$/i.test(text)) {
    return { kind: 'media', action: 'previous', tool: 'Media: previous', reply: 'Previous track.' };
  }
  if (/^(?:stop\s+(?:the\s+)?(?:music|song|audio|playback))$/i.test(text)) {
    return { kind: 'media', action: 'stop', tool: 'Media: stop', reply: 'Stopped playback.' };
  }
  if (/^(?:volume\s+up|increase\s+(?:the\s+)?volume|louder|turn\s+(?:the\s+)?volume\s+up|aawaz\s+badhao)$/i.test(text)) {
    return { kind: 'media', action: 'volume_up', tool: 'Media: volume_up', reply: 'Volume up.' };
  }
  if (/^(?:volume\s+down|decrease\s+(?:the\s+)?volume|lower\s+(?:the\s+)?volume|quieter|turn\s+(?:the\s+)?volume\s+down|aawaz\s+kam\s+karo)$/i.test(text)) {
    return { kind: 'media', action: 'volume_down', tool: 'Media: volume_down', reply: 'Volume down.' };
  }
  if (/^(?:mute\s+(?:system|volume|audio|sound)|mute\s+speaker)$/i.test(text)) {
    return { kind: 'media', action: 'mute', tool: 'Media: mute', reply: 'Toggled system mute.' };
  }

  // 2. Gmail Compose Deep-Link ("compose email to X about Y", "open gmail and compose a new email")
  const composeRe = /^(?:(?:(?:open|launch|go\s+to)\s+gmail\s+and\s+)?(?:compose|write|create|start)\s+(?:a\s+)?(?:new\s+)?(?:email|mail|gmail)|open\s+(?:a\s+)?new\s+(?:email|mail))(?:\s+to\s+([^\s,]+(?:@[^\s,]+)?|[a-z0-9._-]+))?(?:\s+(?:about|subject|regarding)\s+(.+))?$/i;
  const cm = composeRe.exec(text);
  if (cm) {
    const to = (cm[1] || '').trim();
    const subj = (cm[2] || '').trim();
    const params = new URLSearchParams({ view: 'cm', fs: '1' });
    if (to && to.includes('@')) params.set('to', to);
    if (subj) params.set('su', subj);
    return {
      kind: 'url',
      url: `https://mail.google.com/mail/?${params.toString()}`,
      tool: 'Gmail Compose',
      reply: subj ? `Opening Gmail compose about ${subj}.` : (to && to.includes('@')) ? `Opening Gmail compose to ${to}.` : 'Opening Gmail compose.',
    };
  }

  // 3. Google Personal Apps (Gmail, Drive, Photos, Calendar — English + Hindi)
  for (const g of GOOGLE_ALIASES) {
    const openRe = new RegExp(`^(?:(?:open|launch|check|show|go\\s+to|start)\\s+(?:my\\s+)?(?:${g.re.source})|(?:${g.re.source})\\s+(?:kholo|open\\s*karo|dikhao))$`, 'i');
    if (openRe.test(text)) {
      return {
        kind: 'url',
        url: googleAppUrl(g.id, { action: 'open' }),
        tool: `Opened ${g.label}`,
        reply: `Opening ${g.label}.`,
      };
    }
    const searchRe = new RegExp(`^(?:search|find|look\\s+up)\\s+(?:my\\s+)?(?:${g.re.source})\\s+(?:for\\s+)?(.+)$`, 'i');
    const sm = searchRe.exec(text);
    if (sm && sm[1]?.trim()) {
      const q = sm[1].trim();
      return {
        kind: 'url',
        url: googleAppUrl(g.id, { action: 'search', query: q }),
        tool: `Searched ${g.label}`,
        reply: `Searching ${g.label} for ${q}.`,
      };
    }
  }

  // 4. Music Apps: "open spotify" / "play <song> on <service>" / "open spotify and play <song>"
  for (const m of MUSIC_ALIASES) {
    const openAndPlay = new RegExp(`^(?:open|launch|start)\\s+(?:${m.re.source})\\s+and\\s+(?:play|search(?:\\s+for)?)\\s+(.+)$`, 'i').exec(text);
    if (openAndPlay && openAndPlay[1]?.trim()) {
      const q = openAndPlay[1].trim();
      return { kind: 'url', url: musicUrl(m.id, q), tool: `Played on ${m.label}`, reply: `Playing ${q} on ${m.label}.` };
    }
    const openRe = new RegExp(`^(?:(?:open|launch|start|go\\s+to)\\s+(?:${m.re.source})|(?:${m.re.source})\\s+(?:kholo|open\\s*karo|chalao))$`, 'i');
    if (openRe.test(text)) {
      return { kind: 'url', url: musicUrl(m.id, ''), tool: `Opened ${m.label}`, reply: `Opening ${m.label}.` };
    }
    const playOnRe = new RegExp(`^(?:play|listen\\s+to|search(?:\\s+for)?)\\s+(.+?)\\s+(?:on|in)\\s+(?:${m.re.source})$`, 'i');
    const pm = playOnRe.exec(text);
    if (pm && pm[1]?.trim()) {
      const q = pm[1].trim();
      return { kind: 'url', url: musicUrl(m.id, q), tool: `Played on ${m.label}`, reply: `Playing ${q} on ${m.label}.` };
    }
  }
  const genericPlay = /^(?:play\s+(?:song|music|track)\s+)(.+)$/i.exec(text);
  if (genericPlay && genericPlay[1]?.trim()) {
    const pref = enabledApps.find((id) => MUSIC_ALIASES.some((m) => m.id === id)) || 'spotify';
    const meta = MUSIC_ALIASES.find((m) => m.id === pref) || MUSIC_ALIASES[4];
    const q = genericPlay[1].trim();
    return { kind: 'url', url: musicUrl(meta.id, q), tool: `Played on ${meta.label}`, reply: `Playing ${q} on ${meta.label}.` };
  }

  // 5. YouTube Search ("search X on youtube", "open youtube and search for X", "youtube search X")
  const ytPatterns = [
    /^(?:search(?:\s+for)?|play|find|watch)\s+(.+?)\s+on\s+youtube$/i,
    /^(?:open|launch|go\s+to)\s+youtube\s+and\s+(?:search(?:\s+for)?|find|play|look\s+up)\s+(.+)$/i,
    /^(?:search|find)\s+youtube\s+(?:for\s+)?(.+)$/i,
    /^youtube\s+(?:search|par|pe)\s+(.+)$/i,
  ];
  for (const re of ytPatterns) {
    const m = re.exec(text);
    if (m && m[1]?.trim()) {
      const q = m[1].trim();
      return {
        kind: 'url',
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
        tool: 'Searched YouTube',
        reply: `Searching YouTube for ${q}.`,
      };
    }
  }

  // 6. Direct Google Web Search ("google X", "search google for X") — require whitespace & skip conversational clauses
  const gSearch = /^(?:google|search\s+google\s+for|search\s+on\s+google\s+(?:for\s+)?)\s+(.+)$/i.exec(text);
  if (gSearch && gSearch[1]?.trim() && !/^(?:drive|photos?|calendar|chrome|docs?|sheets?|maps|is|was|are|has|have|stock|price|news|ceo|released|down)\b/i.test(gSearch[1].trim())) {
    const q = gSearch[1].trim();
    return {
      kind: 'url',
      url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
      tool: 'Google Search',
      reply: `Searching Google for ${q}.`,
    };
  }

  // 7. Direct top sites & Windows desktop apps
  for (const s of DIRECT_SITES) {
    if (s.re.test(text)) return { kind: 'url', url: s.url, tool: `Opened ${s.label}`, reply: `Opening ${s.label}.` };
  }
  if (process.platform === 'win32') {
    for (const app of DESKTOP_APPS) {
      if (app.re.test(text)) return { kind: 'url', url: app.target, tool: `Opened ${app.label}`, reply: `Opening ${app.label}.` };
    }
  }

  return null;
}

// Splits multi-step commands while keeping cohesive pairs ("open gmail and compose...",
// "open youtube and search...", "open spotify and play...") glued together as one step.
function splitCompound(text) {
  const raw = text.split(/\s*(?:,\s*and\s+then\s+|,\s*then\s+|\band\s+then\b|,\s*and\s+|;\s*|\band\s+(?=(?:open|launch|play|search|compose|write|pause|resume|next|previous|mute|volume|google|check|show|start)\b))/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (raw.length < 2) return raw;
  const merged = [];
  for (let i = 0; i < raw.length; i++) {
    const cur = raw[i], next = raw[i + 1];
    if (next && (
      (/^(?:open|launch|go\s+to)\s+gmail$/i.test(cur) && /^(?:compose|write|create|start)\b/i.test(next)) ||
      (/^(?:open|launch|go\s+to)\s+youtube$/i.test(cur) && /^(?:search|find|play|look\s+up)\b/i.test(next)) ||
      (/^(?:open|launch|start)\s+(?:spotify|jio\s*saavn|saavn|amazon\s*music|youtube\s*music|yt\s*music|apple\s*music)$/i.test(cur) && /^(?:play|search)\b/i.test(next))
    )) {
      merged.push(`${cur} and ${next}`);
      i++;
    } else {
      merged.push(cur);
    }
  }
  return merged;
}

/**
 * Matches either a single direct command OR a compound multi-step command
 * (e.g. "search YouTube for lo-fi beats and open Gmail and compose a new email").
 * Every sub-part must match a deterministic action so complex analytical prompts still go to the LLM.
 */
export function matchFastPath(rawText, opts = {}) {
  const text = clean(rawText);
  if (!text || text.length > 260) return null;
  if (COMPLEX_RE.test(text)) return null;

  // Try compound multi-step splitting first so greedy single patterns (like "search youtube for X")
  // don't swallow a trailing "and open Gmail..." clause.
  const parts = splitCompound(text);
  if (parts.length >= 2 && parts.length <= 4) {
    const steps = parts.map((p) => matchSingle(p, opts));
    if (steps.every(Boolean)) {
      return {
        kind: 'multi',
        steps,
        tool: steps.map((s) => s.tool).join(' + '),
        reply: steps.map((s) => s.reply.replace(/\.$/, '')).join(', ') + '.',
      };
    }
  }

  return matchSingle(text, opts);
}

/** Executes a matched single or compound fast-path action immediately (<20ms). */
export async function executeFastPath(match, { openUrl }) {
  if (!match) return { ok: false };
  if (match.kind === 'multi' && Array.isArray(match.steps)) {
    const results = [];
    for (const step of match.steps) {
      results.push(await executeFastPath(step, { openUrl }));
    }
    const ok = results.every((r) => r.ok);
    return { ok, reply: match.reply, tool: match.tool };
  }
  if (match.kind === 'url' && match.url) {
    openUrl(match.url);
    return { ok: true, reply: match.reply, tool: match.tool };
  }
  if (match.kind === 'media' && match.action) {
    try {
      const res = await sendMediaKey(match.action);
      if (res && typeof res === 'object' && 'ok' in res) {
        return { ok: !!res.ok, reply: res.ok ? match.reply : (res.error || 'Media control failed.'), tool: match.tool };
      }
      return { ok: true, reply: match.reply, tool: match.tool };
    } catch (err) {
      return { ok: false, reply: err?.message || 'Media control failed.', tool: match.tool };
    }
  }
  return { ok: false };
}
