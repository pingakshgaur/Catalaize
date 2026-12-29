// Catalaize v3.3.3 — Claude Code Harness Polish:
// 1. Real-Time Mid-Turn Steering (h2A-inspired): redirects an in-flight task smoothly without wiping context.
// 2. Compaction Cascade: prunes stale verbose tool outputs from older turns before context bloats 4 GB Ollama or free APIs.

const STEER_RE = /^(?:(?:wait|hold\s+on|actually|no\s+wait|instead|change\s+that|redirect|stop\s+and|scratch\s+that|never\s+mind\s+that)[,:\s]+)(.+)$/i;

/** Detects when a user message sent mid-task is steering/redirecting the active turn. */
export function detectMidTurnSteer(text, { isBusy = false } = {}) {
  const s = String(text || '').trim();
  if (!isBusy || !s) return null;
  const m = STEER_RE.exec(s);
  if (!m) return null;
  return {
    steered: true,
    directive: m[1].trim(),
    note: `[Mid-turn steering from user: pivot immediately to "${m[1].trim()}" while keeping all relevant earlier context.]`,
  };
}

/**
 * Compaction Cascade: shrinks verbose old tool_result blocks (older than `keepRecentTurns`)
 * down to crisp 1-line digests while preserving recent turns, active goals, and decisions intact.
 * Returns { compactedCount, savedChars }.
 */
export function runCompactionCascade(messages, { keepRecentMessages = 8, maxOldToolChars = 280 } = {}) {
  if (!Array.isArray(messages) || messages.length <= keepRecentMessages) {
    return { compactedCount: 0, savedChars: 0 };
  }
  const cutoff = messages.length - keepRecentMessages;
  let compactedCount = 0;
  let savedChars = 0;

  for (let i = 0; i < cutoff; i++) {
    const msg = messages[i];
    if (!msg) continue;
    // Handle string content on tool/role messages
    if ((msg.role === 'tool' || msg.role === 'toolResult') && typeof msg.content === 'string' && msg.content.length > maxOldToolChars) {
      const before = msg.content.length;
      const firstLine = msg.content.split(/\r?\n/).find((l) => l.trim()) || msg.content.slice(0, 140);
      msg.content = `[Compacted earlier tool output (${before} chars): ${firstLine.slice(0, 180)}…]`;
      savedChars += before - msg.content.length;
      compactedCount++;
      continue;
    }
    // Handle block-array content (Anthropic / gg-agent format)
    if (Array.isArray(msg.content)) {
      for (const blk of msg.content) {
        if (!blk || typeof blk !== 'object') continue;
        if (blk.type === 'tool_result' && typeof blk.content === 'string' && blk.content.length > maxOldToolChars) {
          const before = blk.content.length;
          const firstLine = blk.content.split(/\r?\n/).find((l) => l.trim()) || blk.content.slice(0, 140);
          blk.content = `[Compacted earlier tool output (${before} chars): ${firstLine.slice(0, 180)}…]`;
          savedChars += before - blk.content.length;
          compactedCount++;
        }
      }
    }
  }
  return { compactedCount, savedChars };
}
