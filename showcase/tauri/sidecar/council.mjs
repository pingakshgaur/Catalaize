// Catalaize v3.3.0 — Multi-Avatar Council (Live 3-Way Debate Mode) + Living AR Whiteboard.
// One ultra-fast structured LLM call powers 3 distinct personas (JARVIS, ULTREN, SARAH)
// so even 4 GB VRAM Ollama runs a full 3-avatar council debate in seconds!

export const COUNCIL_MEMBERS = [
  {
    id: 'jarvis',
    name: 'JARVIS',
    role: 'Pragmatic Strategist',
    color: '#ffd644',
    voice: 'bm_george',
    style: 'Calm, structured, practical British precision.',
  },
  {
    id: 'ultren',
    name: 'Ultren',
    role: 'Ruthless Skeptic',
    color: '#55b6ff',
    voice: 'am_onyx',
    style: 'Sharp devil’s advocate: exposes blind spots, hidden costs, and risks.',
  },
  {
    id: 'sarah',
    name: 'Sarah',
    role: 'Creative Optimizer',
    color: '#ff6fb5',
    voice: 'af_heart',
    style: 'Human-centered, inventive, finds the clever win-win angle.',
  },
];

const COUNCIL_RE = /^(?:(?:hey|hi|ok(?:ay)?|please|can\s+you|catalaize|jarvis|sarah|ultren|adrian|glayos|rita)[,:\s]+)*(?:call\s+(?:a|the)\s+council|council\s+debate|ask\s+the\s+council|start\s+(?:a\s+)?council|debate\s+(?:this|whether|between|about)|multi-?avatar\s+council)\b/i;

export function isCouncilRequest(text) {
  return COUNCIL_RE.test(String(text || '').trim());
}

export function extractCouncilTopic(text) {
  return String(text || '')
    .replace(COUNCIL_RE, '')
    .replace(/^(?:on|about|for|regarding|:|\s)+/i, '')
    .trim();
}

export function buildCouncilPrompt(topic, userName = 'User') {
  return {
    system: [
      'You are orchestrating Catalaize Multi-Avatar Council: a crisp, punchy 3-way live debate followed by a decisive verdict.',
      'Respond ONLY with strict valid JSON (no markdown fences, no commentary) matching:',
      '{"jarvis":"1-2 crisp sentences (pragmatic strategist)","ultren":"1-2 crisp sentences (sharp skeptic spotting risks)","sarah":"1-2 crisp sentences (creative human-centered win-win)","verdict":"1-2 decisive sentences combining the best recommendation"}',
      'Keep every line punchy, smart, and speakable aloud in English. Zero filler.',
    ].join('\n'),
    text: `Topic from ${userName}: ${topic}`,
  };
}

/** Parses structured JSON (or tolerates fenced JSON / labeled lines) into council turns. */
export function parseCouncilResponse(rawText, topic = '') {
  const s = String(rawText || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const tryJson = (candidate) => {
    try {
      const obj = JSON.parse(candidate);
      if (obj && typeof obj === 'object' && (obj.jarvis || obj.ultren || obj.sarah)) {
        return {
          topic,
          turns: COUNCIL_MEMBERS.map((m) => ({
            ...m,
            text: String(obj[m.id] || obj[m.name] || '').trim(),
          })).filter((t) => t.text),
          verdict: String(obj.verdict || obj.synthesis || obj.conclusion || '').trim(),
        };
      }
    } catch {}
    return null;
  };
  const direct = tryJson(s);
  if (direct) return direct;
  const fenced = /\{[\s\S]*\}/.exec(s);
  if (fenced) {
    const parsed = tryJson(fenced[0]);
    if (parsed) return parsed;
  }
  // Fallback: labeled text lines ("JARVIS: ...", "ULTREN: ...", "SARAH: ...", "VERDICT: ...")
  const grab = (label) => {
    const m = new RegExp(`(?:^|\\n)\\s*\\*{0,2}${label}\\*{0,2}\\s*:\\s*([^\\n]+)`, 'i').exec(s);
    return m ? m[1].trim() : '';
  };
  const turns = COUNCIL_MEMBERS.map((m) => ({ ...m, text: grab(m.name) || grab(m.id) })).filter((t) => t.text);
  const verdict = grab('verdict') || grab('conclusion') || (turns.length ? '' : s.slice(0, 260));
  return { topic, turns, verdict };
}

// =========================================================================
// Living AR Whiteboard Trigger Detection
// =========================================================================
const WHITEBOARD_RE = /\b(whiteboard|break\s+(?:this|it)\s+down\s+(?:on\s+screen|visually)|visually\s+explain|draw\s+(?:a|an|this|it)\s+(?:on\s+screen|diagram|flowchart|3d|mind\s*map|walkthrough)|annotate\s+(?:this|my\s+screen)|ar\s+overlay|show\s+me\s+visually)\b/i;

export function isWhiteboardRequest(text) {
  return WHITEBOARD_RE.test(String(text || '').trim());
}

export function whiteboardSystemNote(avatarName, accentColor) {
  return `LIVING AR WHITEBOARD MODE ACTIVE: Use the \`draw\` tool to create a synchronized visual walkthrough right on the user's screen in ${avatarName}'s signature color (${accentColor}) — combine circles/highlights on key areas, glowing flow arrows, and a clean margin diagram/flowchart timed beat-by-beat with your spoken explanation.`;
}
