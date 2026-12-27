// 1 FPS Continuous Screen Vision Engine ("Skydive / Freefall" mode).
// Captures lightweight, deduplicated screen frames at 1 FPS strictly in RAM so Catalaize can instantly
// understand anything visible on screen (windows, videos, photos, documents, UI buttons) when spoken to,
// while enforcing strict privacy:
//   - Instantly pauses & wipes all RAM frames when screenHidden is on
//   - Automatically skips sensitive windows (password managers, banking, auth dialogs, incognito/private)
//   - Skips duplicate unchanged frames via SHA-256 hash (minimal laptop CPU & memory overhead)
//   - Auto-pauses when idle and resumes immediately on user activity
import { createHash } from 'node:crypto';

export const DEFAULT_VISION_FPS = 1;
export const MAX_BUFFER_FRAMES = 5;

const SENSITIVE_APP_RE = /\b(1password|bitwarden|keepass|keychain|lastpass|dashlane|keeper|authenticator|authy|nordpass|proton\s*pass|enpass|roboform|gpg|veracrypt)\b/i;
const SENSITIVE_TITLE_RE = /\b(password|passkey|2fa|two-factor|one-time\s*code|verification\s*code|private\s*browsing|incognito|inprivate|credit\s*card|cvv|checkout|online\s*banking|sign\s*in\s*to\s*your\s*bank|wallet\s*seed|recovery\s*phrase)\b/i;

/** Returns true if a window is privacy-sensitive and must NEVER be captured into the 1 FPS vision buffer. */
export function isSensitiveWindow(front) {
  if (!front) return false;
  const app = String(front.app ?? '');
  const title = String(front.title ?? '');
  const url = String(front.url ?? '');
  return SENSITIVE_APP_RE.test(app) || SENSITIVE_TITLE_RE.test(title) || SENSITIVE_TITLE_RE.test(url);
}

/**
 * Creates a lightweight 1 FPS in-memory vision ring buffer.
 * @param {object} opts
 * @param {() => Promise<{data: string|Buffer, mediaType?: string}|null>} opts.capture
 * @param {() => Promise<{app?: string, title?: string, url?: string}|null>} [opts.frontWindow]
 * @param {() => boolean} [opts.isAllowed] - Must return true to allow capture (e.g. liveVision && !screenHidden)
 * @param {number} [opts.intervalMs=1000] - Frame interval (1000ms = 1 FPS)
 * @param {number} [opts.maxFrames=5] - Max ring-buffer capacity in RAM
 * @param {number} [opts.idleMs=60000] - Auto-pause after this much inactivity
 * @param {() => number} [opts.now]
 */
export function createVisionBuffer({
  capture,
  frontWindow = async () => null,
  isAllowed = () => true,
  intervalMs = 1000,
  maxFrames = MAX_BUFFER_FRAMES,
  idleMs = 60_000,
  now = () => Date.now(),
} = {}) {
  const frames = [];
  let timer = null;
  let running = false;
  let busy = false;
  let paused = false;
  let pauseReason = '';
  let lastActivityAt = now();
  let lastHash = '';
  let capturedCount = 0;
  let skippedDupes = 0;
  let skippedSensitive = 0;

  const clear = () => {
    frames.length = 0;
    lastHash = '';
  };

  async function tick() {
    if (!running || busy) return;
    if (!isAllowed()) {
      clear();
      paused = true;
      pauseReason = 'privacy_off';
      return;
    }
    if (idleMs > 0 && now() - lastActivityAt > idleMs) {
      paused = true;
      pauseReason = 'idle';
      return;
    }
    busy = true;
    try {
      const front = await frontWindow().catch(() => null);
      if (isSensitiveWindow(front)) {
        paused = true;
        pauseReason = 'sensitive_window';
        skippedSensitive++;
        return;
      }
      paused = false;
      pauseReason = '';
      const raw = await capture();
      if (!raw || !raw.data) return;
      const buf = Buffer.isBuffer(raw.data) ? raw.data : Buffer.from(String(raw.data), 'base64');
      if (!buf.length) return;
      const hash = createHash('sha256').update(buf).digest('hex').slice(0, 16);
      if (hash === lastHash && frames.length) {
        frames[frames.length - 1].at = now();
        skippedDupes++;
        return;
      }
      lastHash = hash;
      capturedCount++;
      frames.push({
        data: Buffer.isBuffer(raw.data) ? raw.data.toString('base64') : String(raw.data),
        mediaType: raw.mediaType || 'image/jpeg',
        at: now(),
        hash,
        front: front ? { app: String(front.app ?? ''), title: String(front.title ?? '') } : null,
      });
      while (frames.length > maxFrames) frames.shift();
    } catch {
      // Transient capture failure (locked screen, display switch): never crash the loop.
    } finally {
      busy = false;
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      lastActivityAt = now();
      timer = setInterval(() => { tick().catch(() => {}); }, Math.max(250, intervalMs));
      timer.unref?.();
    },
    stop() {
      running = false;
      if (timer) { clearInterval(timer); timer = null; }
      clear();
    },
    clear,
    tick,
    touch() {
      lastActivityAt = now();
      if (paused && pauseReason === 'idle') { paused = false; pauseReason = ''; }
    },
    latest({ maxAgeMs = 8000 } = {}) {
      if (!isAllowed() || !frames.length) return null;
      const f = frames[frames.length - 1];
      if (now() - f.at > maxAgeMs) return null;
      return f;
    },
    recent(n = 3) {
      if (!isAllowed()) return [];
      return frames.slice(-Math.max(1, n));
    },
    status() {
      return {
        running,
        paused,
        reason: pauseReason,
        fps: Math.round((1000 / Math.max(250, intervalMs)) * 10) / 10,
        frames: frames.length,
        captured: capturedCount,
        skippedDupes,
        skippedSensitive,
        lastAt: frames.length ? frames[frames.length - 1].at : null,
      };
    },
  };
}
