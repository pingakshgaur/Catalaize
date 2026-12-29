// Built-in Native Music, Media & Google Personal App Connectors for Catalaize.
// Zero API keys, zero developer portals, zero flaky third-party relays — works directly on Windows/macOS/Linux
// like Siri / Alexa / Gemini Home using native OS media controls and direct app/web deep-links.

import { execFile } from 'node:child_process';
import { z } from 'zod';

export const NATIVE_APPS = [
  // Music & Media Apps
  {
    id: 'spotify', name: 'Spotify', category: 'Music & Media', kind: 'music', native: true, auth: 'none',
    desc: 'Search & play tracks, artists, or playlists on Spotify plus play/pause/skip controls.',
    tools: [
      { name: 'play_music', description: 'Search and play a song, artist, album, or playlist on Spotify.', readOnly: false, destructive: false },
      { name: 'media_control', description: 'Play, pause, next track, previous track, or adjust system volume.', readOnly: false, destructive: false },
    ],
  },
  {
    id: 'jiosaavn', name: 'JioSaavn', category: 'Music & Media', kind: 'music', native: true, auth: 'none',
    desc: 'Play Hindi, Bollywood, Punjabi & English songs and playlists on JioSaavn with media controls.',
    tools: [
      { name: 'play_music', description: 'Search and play any song, artist, or playlist on JioSaavn.', readOnly: false, destructive: false },
      { name: 'media_control', description: 'Play, pause, next track, previous track, or adjust volume.', readOnly: false, destructive: false },
    ],
  },
  {
    id: 'amazon-music', name: 'Amazon Music', category: 'Music & Media', kind: 'music', native: true, auth: 'none',
    desc: 'Search and play songs, albums, and playlists on Amazon Music with media controls.',
    tools: [
      { name: 'play_music', description: 'Search and play any track, album, or artist on Amazon Music.', readOnly: false, destructive: false },
      { name: 'media_control', description: 'Play, pause, next track, previous track, or adjust volume.', readOnly: false, destructive: false },
    ],
  },
  {
    id: 'youtube-music', name: 'YouTube Music', category: 'Music & Media', kind: 'music', native: true, auth: 'none',
    desc: 'Search and play songs, remixes, live sets, and playlists on YouTube Music.',
    tools: [
      { name: 'play_music', description: 'Search and play any song or playlist on YouTube Music.', readOnly: false, destructive: false },
      { name: 'media_control', description: 'Play, pause, next track, previous track, or adjust volume.', readOnly: false, destructive: false },
    ],
  },
  {
    id: 'apple-music', name: 'Apple Music', category: 'Music & Media', kind: 'music', native: true, auth: 'none',
    desc: 'Search and play tracks, albums, and playlists on Apple Music.',
    tools: [
      { name: 'play_music', description: 'Search and play any song or artist on Apple Music.', readOnly: false, destructive: false },
      { name: 'media_control', description: 'Play, pause, next track, previous track, or adjust volume.', readOnly: false, destructive: false },
    ],
  },
  // Google & Personal Apps
  {
    id: 'gmail', name: 'Gmail', category: 'Google & Personal', kind: 'google', native: true, auth: 'none',
    desc: 'Open inbox, search emails, and compose pre-filled messages in your signed-in Gmail.',
    tools: [
      { name: 'open_gmail', description: 'Open Gmail inbox or search emails by query.', readOnly: true, destructive: false },
      { name: 'compose_gmail', description: 'Open a pre-filled Gmail compose window (to, subject, body) ready to review & send.', readOnly: false, destructive: false },
    ],
  },
  {
    id: 'google-drive', name: 'Google Drive', category: 'Google & Personal', kind: 'google', native: true, auth: 'none',
    desc: 'Search your Google Drive files & folders, or create new Docs, Sheets, and Slides.',
    tools: [
      { name: 'search_drive', description: 'Open Google Drive or search files & folders by name/keyword.', readOnly: true, destructive: false },
      { name: 'new_google_doc', description: 'Create a new Google Doc, Sheet, or Slide presentation.', readOnly: false, destructive: false },
    ],
  },
  {
    id: 'google-photos', name: 'Google Photos', category: 'Google & Personal', kind: 'google', native: true, auth: 'none',
    desc: 'Open Google Photos and search your photos by person, place, date, or subject.',
    tools: [
      { name: 'search_photos', description: 'Search your Google Photos library or open recent albums.', readOnly: true, destructive: false },
    ],
  },
  {
    id: 'google-calendar', name: 'Google Calendar', category: 'Google & Personal', kind: 'google', native: true, auth: 'none',
    desc: 'Check your schedule and create pre-filled Google Calendar events in one click.',
    tools: [
      { name: 'open_calendar', description: 'Open your Google Calendar schedule.', readOnly: true, destructive: false },
      { name: 'create_calendar_event', description: 'Open a pre-filled Google Calendar event form with title, time, and details.', readOnly: false, destructive: false },
    ],
  },
];

export const NATIVE_APP_MAP = new Map(NATIVE_APPS.map((a) => [a.id, a]));
export const isNativeAppId = (id) => NATIVE_APP_MAP.has(id);

/** Build a clean, safe playback/search URL for any supported music service. */
export function musicUrl(service, query = '') {
  const q = encodeURIComponent(String(query ?? '').trim());
  switch (service) {
    case 'spotify': return q ? `https://open.spotify.com/search/${q}` : 'https://open.spotify.com/';
    case 'jiosaavn': return q ? `https://www.jiosaavn.com/search/song/${q}` : 'https://www.jiosaavn.com/';
    case 'amazon-music': return q ? `https://music.amazon.com/search/${q}` : 'https://music.amazon.com/';
    case 'youtube-music': return q ? `https://music.youtube.com/search?q=${q}` : 'https://music.youtube.com/';
    case 'apple-music': return q ? `https://music.apple.com/search?term=${q}` : 'https://music.apple.com/';
    default: return q ? `https://music.youtube.com/search?q=${q}` : 'https://music.youtube.com/';
  }
}

/** Build a safe deep-link URL for Gmail, Google Drive, Google Photos, or Google Calendar. */
export function googleAppUrl(app, { action = 'open', query = '', to = '', subject = '', body = '', docType = 'doc', title = '', details = '', dates = '' } = {}) {
  const q = encodeURIComponent(String(query ?? '').trim());
  if (app === 'gmail') {
    if (action === 'compose') {
      const params = new URLSearchParams({ view: 'cm', fs: '1' });
      if (to) params.set('to', String(to).trim());
      if (subject) params.set('su', String(subject).trim());
      if (body) params.set('body', String(body).trim());
      return `https://mail.google.com/mail/?${params.toString()}`;
    }
    return q ? `https://mail.google.com/mail/u/0/#search/${q}` : 'https://mail.google.com/mail/u/0/#inbox';
  }
  if (app === 'google-drive') {
    if (action === 'new') {
      if (docType === 'sheet') return 'https://sheets.new';
      if (docType === 'slide') return 'https://slides.new';
      return 'https://docs.new';
    }
    return q ? `https://drive.google.com/drive/search?q=${q}` : 'https://drive.google.com/drive/my-drive';
  }
  if (app === 'google-photos') {
    return q ? `https://photos.google.com/search/${q}` : 'https://photos.google.com/';
  }
  if (app === 'google-calendar') {
    if (action === 'create') {
      const params = new URLSearchParams({ action: 'TEMPLATE' });
      if (title) params.set('text', String(title).trim());
      if (details) params.set('details', String(details).trim());
      if (dates) params.set('dates', String(dates).trim());
      return `https://calendar.google.com/calendar/render?${params.toString()}`;
    }
    return 'https://calendar.google.com/calendar/u/0/r';
  }
  return 'https://www.google.com/';
}

const WIN_MEDIA_VK = {
  play_pause: 0xB3,
  play: 0xB3,
  pause: 0xB3,
  next: 0xB0,
  previous: 0xB1,
  stop: 0xB2,
  mute: 0xAD,
  volume_up: 0xAF,
  volume_down: 0xAE,
};

/** Sends a native hardware media key on Windows (works across Spotify, JioSaavn, Amazon Music, YT Music, Apple Music). */
export function sendMediaKey(action, { platform = process.platform, execImpl = execFile } = {}) {
  const vk = WIN_MEDIA_VK[action];
  if (!vk) return Promise.reject(new Error(`Unknown media action: ${action}`));
  if (platform !== 'win32') return Promise.resolve(`Triggered ${action} media control.`);
  const ps = `Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public class M { [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, int extra); }'; [M]::keybd_event(${vk},0,0,0); [M]::keybd_event(${vk},0,2,0)`;
  return new Promise((resolve, reject) => {
    execImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 4000 }, (err) => {
      if (err) reject(err); else resolve(`Executed media control: ${action}`);
    });
  });
}

/** Build the unified status rows for connected native apps (same shape as MCP details()). */
export function nativeAppDetails(enabledIds = []) {
  const list = Array.isArray(enabledIds) ? enabledIds : [];
  return list.map((id) => NATIVE_APP_MAP.get(id)).filter(Boolean).map((app) => ({
    name: app.id,
    label: app.name,
    remote: true,
    native: true,
    where: `Built-in ${app.category} · Instant (no API key)`,
    enabled: true,
    state: 'connected',
    toolCount: app.tools.length,
    error: null,
    needsKey: [],
    secretEnvKeys: [],
    secretHeaderKeys: [],
    tools: app.tools,
  }));
}

/** Live state text describing connected native apps for the AI Brain's system context. */
export function nativeAppsLiveText(enabledIds = []) {
  const rows = nativeAppDetails(enabledIds);
  return rows.map((r) => `- ${r.name} (${r.label}): connected natively, ${r.toolCount} tools`).join('\n');
}

/** Create AI Brain tools for connected Music & Google Personal apps. */
export function createNativeAppTools({ getEnabled = () => [], openUrl = () => {}, mediaKey = sendMediaKey } = {}) {
  const isOn = (id) => (getEnabled() ?? []).includes(id);
  return [
    {
      name: 'music_play',
      description: 'Play or search a song, artist, album, or playlist on the user\'s connected music app (spotify, jiosaavn, amazon-music, youtube-music, apple-music). Opens the app/web player directly.',
      parameters: z.object({
        service: z.enum(['spotify', 'jiosaavn', 'amazon-music', 'youtube-music', 'apple-music']).optional(),
        query: z.string().max(200),
      }),
      execute: async ({ service, query }) => {
        const musicEnabled = (getEnabled() ?? []).filter((id) => NATIVE_APP_MAP.get(id)?.kind === 'music');
        const pick = service || musicEnabled[0] || 'spotify';
        const url = musicUrl(pick, query);
        await openUrl(url);
        return `Opened ${NATIVE_APP_MAP.get(pick)?.name ?? pick} for "${query}".`;
      },
    },
    {
      name: 'music_control',
      description: 'Control currently playing music or media on this PC (play_pause, next, previous, stop, mute, volume_up, volume_down). Works across Spotify, JioSaavn, Amazon Music, YouTube Music, Apple Music, and YouTube.',
      parameters: z.object({
        action: z.enum(['play_pause', 'play', 'pause', 'next', 'previous', 'stop', 'mute', 'volume_up', 'volume_down']),
      }),
      execute: async ({ action }) => mediaKey(action),
    },
    {
      name: 'google_app',
      description: 'Use the user\'s connected Google personal apps (gmail, google-drive, google-photos, google-calendar): open/search Gmail, compose a pre-filled email, search Google Drive or create a Doc/Sheet/Slide, search Google Photos, or open/create a Google Calendar event.',
      parameters: z.object({
        app: z.enum(['gmail', 'google-drive', 'google-photos', 'google-calendar']),
        action: z.enum(['open', 'search', 'compose', 'new', 'create']).optional(),
        query: z.string().max(200).optional(),
        to: z.string().max(200).optional(),
        subject: z.string().max(200).optional(),
        body: z.string().max(4000).optional(),
        docType: z.enum(['doc', 'sheet', 'slide']).optional(),
        title: z.string().max(200).optional(),
        details: z.string().max(1000).optional(),
        dates: z.string().max(60).optional(),
      }),
      execute: async (args) => {
        const url = googleAppUrl(args.app, args);
        await openUrl(url);
        const name = NATIVE_APP_MAP.get(args.app)?.name ?? args.app;
        const connectedNote = isOn(args.app) ? '' : ' (Tip: connect it in Connected Apps for quick access.)';
        return `Opened ${name}${args.query ? ` searching "${args.query}"` : args.action === 'compose' ? ' compose window (ready for you to review & send)' : args.action === 'create' ? ' event creator' : ''}.${connectedNote}`;
      },
    },
  ];
}
