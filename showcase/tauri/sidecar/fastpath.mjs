// Ultra-fast (<20ms) direct Voice-to-Action command router for Catalaize.
// Handles clear, unambiguous English & Hindi app/music/media commands immediately WITHOUT waiting
// 5-15 seconds on a local LLM (e.g. Qwen 0.8B / 2B) — keeping all Kokoro avatar voices and zero VRAM usage.
import { googleAppUrl, musicUrl, sendMediaKey } from './nativeapps.mjs';

const clean = (s) => String(s ?? '')
  .replace(/^(?:(?:hey|ok(?:ay)?|please|can\s+you|could\s+you|catalaize|jarvis|sarah|ultren|adrian|glayos|rita)[,:.\s]+)+/i, '')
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
];

/**
 * Matches a clear, unambiguous direct command (English or Hindi).
 * Returns null for conversational, multi-step, or complex queries so the LLM handles them normally.
 */
export function matchFastPath(rawText, { enabledApps = [] } = {}) {
  const text = clean(rawText);
  if (!text || text.length > 110) return null;
  // Don't hijack multi-sentence or complex questions ("open gmail and summarize all emails from boss")
  if (/\b(?:and\s+then|summarize|summarise|explain|write\s+me|draft\s+an?\s+email\s+about|reply\s+to|analyze|compare)\b/i.test(text)) return null;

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

  // 2. Google Personal Apps (Gmail, Drive, Photos, Calendar — English + Hindi)
  for (const g of GOOGLE_ALIASES) {
    // Open / check / show <app>  OR  <app> kholo
    const openRe = new RegExp(`^(?:(?:open|launch|check|show|go\\s+to|start)\\s+(?:my\\s+)?(?:${g.re.source})|(?:${g.re.source})\\s+(?:kholo|open\\s*karo|dikhao))$`, 'i');
    if (openRe.test(text)) {
      return {
        kind: 'url',
        url: googleAppUrl(g.id, { action: 'open' }),
        tool: `Opened ${g.label}`,
        reply: `Opening ${g.label}.`,
      };
    }
    // Search <app> for <query>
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

  // 3. Music Apps: "open spotify" / "play <song> on <service>" / "play <song>"
  for (const m of MUSIC_ALIASES) {
    const openRe = new RegExp(`^(?:(?:open|launch|start|go\\s+to)\\s+(?:${m.re.source})|(?:${m.re.source})\\s+(?:kholo|open\\s*karo|chalao))$`, 'i');
    if (openRe.test(text)) {
      return {
        kind: 'url',
        url: musicUrl(m.id, ''),
        tool: `Opened ${m.label}`,
        reply: `Opening ${m.label}.`,
      };
    }
    const playOnRe = new RegExp(`^(?:play|listen\\s+to|search)\\s+(.+?)\\s+(?:on|in)\\s+(?:${m.re.source})$`, 'i');
    const pm = playOnRe.exec(text);
    if (pm && pm[1]?.trim()) {
      const q = pm[1].trim();
      return {
        kind: 'url',
        url: musicUrl(m.id, q),
        tool: `Played on ${m.label}`,
        reply: `Playing ${q} on ${m.label}.`,
      };
    }
  }
  const genericPlay = /^(?:play\s+(?:song|music|track)\s+)(.+)$/i.exec(text);
  if (genericPlay && genericPlay[1]?.trim()) {
    const pref = enabledApps.find((id) => MUSIC_ALIASES.some((m) => m.id === id)) || 'spotify';
    const meta = MUSIC_ALIASES.find((m) => m.id === pref) || MUSIC_ALIASES[4];
    const q = genericPlay[1].trim();
    return {
      kind: 'url',
      url: musicUrl(meta.id, q),
      tool: `Played on ${meta.label}`,
      reply: `Playing ${q} on ${meta.label}.`,
    };
  }

  // 4. YouTube search / direct top sites
  const ytSearch = /^(?:search|play|find)\s+(.+?)\s+on\s+youtube$/i.exec(text);
  if (ytSearch && ytSearch[1]?.trim()) {
    const q = ytSearch[1].trim();
    return {
      kind: 'url',
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
      tool: 'Searched YouTube',
      reply: `Searching YouTube for ${q}.`,
    };
  }
  for (const s of DIRECT_SITES) {
    if (s.re.test(text)) {
      return { kind: 'url', url: s.url, tool: `Opened ${s.label}`, reply: `Opening ${s.label}.` };
    }
  }

  return null;
}

/** Executes a matched fast-path action immediately (<20ms). */
export async function executeFastPath(match, { openUrl }) {
  if (!match) return { ok: false };
  if (match.kind === 'url' && match.url) {
    openUrl(match.url);
    return { ok: true, reply: match.reply, tool: match.tool };
  }
  if (match.kind === 'media' && match.action) {
    const res = await sendMediaKey(match.action);
    return { ok: res.ok, reply: res.ok ? match.reply : res.error, tool: match.tool };
  }
  return { ok: false };
}
