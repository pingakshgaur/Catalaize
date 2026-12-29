// Catalaize v3.2.1 — Natural Conversational Flow ("Stay-With-Me" Active Thread Engine).
// Distinguishes crisp one-shot reflex commands ("Open Spotify", "Pause music" -> quiet finish)
// from ongoing multi-step conversations ("Write an email to my friend", "Help me study",
// or any turn where Catalaize asks a follow-up question -> keeps a warm pause-tolerant listening
// window open automatically without requiring hotkeys or re-saying "Hey Jarvis"!).

const EXIT_CONVERSATION_RE = /^(?:(?:ok(?:ay)?|alright|cool|great|awesome|got\s+it|nice|perfect|thanks?(?:\s+you)?|thank\s+you(?:\s+so\s+much)?)[,.\s]+)*(?:thanks?(?:\s+you)?|thank\s+you(?:\s+so\s+much)?|that(?:'?s|\s+is)\s+(?:all|it)|we(?:'?re|\s+are)\s+(?:good|done)|all\s+done|done|never\s*mind|cancel|bye|goodbye|see\s+ya|nothing\s+else|i(?:'?m|\s+am)\s+good|shukriya|dhanyavaad|bas\s+itna\s+hi)[.!?]*$/i;

const ONGOING_TASK_RE = /\b(write\s+(?:an?\s+)?(?:email|mail|message|letter|post|essay|story|code|script)|compose|draft|help\s+me|let'?s\s+(?:talk|chat|plan|brainstorm|work|write|study|build|design)|explain|teach\s+me|walk\s+me\s+through|read\s+(?:this|the)\s+(?:pdf|doc|document|sheet|ppt|slide|file)|fill\s+(?:in|out)|ask\s+me|quiz\s+me|debug|compare|what\s+do\s+you\s+think|can\s+we)\b/i;

const ONE_SHOT_RE = /^(?:(?:hey|hi|ok(?:ay)?|please|jarvis|sarah|ultren|adrian|glayos|rita)[,:\s]+)*(?:pause|resume|play|next|previous|skip|stop\s+music|volume\s+(?:up|down)|mute|unmute|sleep|go\s+to\s+sleep|rest|hide\s+screen|show\s+screen|open\s+(?:spotify|youtube|calculator|notepad|settings|github|reddit|discord|chrome|whatsapp|file\s+explorer|task\s+manager|terminal))$/i;

const PAUSE_FILLER_RE = /(?:^|\s)(?:um+|uh+|hmm+|okay|ok|so|and|like|wait|actually|let\s+me\s+think|hold\s+on)\s*[.,…]*$/i;

/** Returns true when the user is naturally wrapping up the active conversation. */
export function isConversationEnd(text) {
  const s = String(text || '').trim();
  return !!s && s.length <= 64 && EXIT_CONVERSATION_RE.test(s);
}

/** Returns true when an interim transcript looks like the user paused mid-thought rather than finished. */
export function looksMidThought(partialText) {
  const s = String(partialText || '').trim();
  if (!s) return false;
  return PAUSE_FILLER_RE.test(s) || /\b(about|to|with|for|that|which|because|if|when|then)[.,…\s]*$/i.test(s);
}

/**
 * Decides whether Catalaize should stay in active "With You" listening flow after a reply.
 * - One-shot commands ("Open Spotify", "Pause music") -> stay: false
 * - Multi-step/creative tasks ("Write an email to my friend", "Explain...", "Read this PDF")
 *   OR any AI reply ending with an open question -> stay: true
 */
export function decideConversationFlow({ userText = '', aiReply = '', fastPath = null, alreadyActive = false, byVoice = true } = {}) {
  if (!byVoice) return { stay: false, reason: 'typed', windowSecs: 0, topic: '' };
  const u = String(userText || '').trim();
  const a = String(aiReply || '').trim();

  if (isConversationEnd(u)) {
    return { stay: false, reason: 'user_ended', windowSecs: 0, topic: '' };
  }

  // Opening Gmail Compose IS an ongoing conversation! ("Write a mail to my friend" -> ready for body dictation!)
  if (fastPath) {
    if (fastPath.tool === 'Gmail Compose' || /\bcompose\b/i.test(String(fastPath.tool || ''))) {
      return {
        stay: true,
        reason: 'compose_follow_up',
        windowSecs: 14,
        topic: 'gmail_compose',
        followUpPrompt: 'Gmail compose is open. Tell me who it is for and what you want to write.',
      };
    }
    return { stay: false, reason: 'one_shot_fastpath', windowSecs: 0, topic: '' };
  }

  if (ONE_SHOT_RE.test(u) && !/\?\s*$/.test(a)) {
    return { stay: false, reason: 'one_shot', windowSecs: 0, topic: '' };
  }

  // AI explicitly asked the user a follow-up question
  if (/\?["'”’)]?\s*$/.test(a)) {
    return { stay: true, reason: 'ai_asked_question', windowSecs: 14, topic: 'question' };
  }

  // Ongoing creative / teaching / drafting / multi-step thread
  if (ONGOING_TASK_RE.test(u)) {
    const topic = /\b(email|mail|compose|draft)\b/i.test(u) ? 'email_draft'
      : /\b(pdf|doc|document|sheet|ppt|slide)\b/i.test(u) ? 'document'
        : /\b(draw|explain|plot|graph|visuali[sz]e)\b/i.test(u) ? 'visual_lesson'
          : 'conversation';
    return { stay: true, reason: 'ongoing_task', windowSecs: 13, topic };
  }

  // If already in an active conversational flow, stay warmly open for follow-ups
  if (alreadyActive && u.length >= 6) {
    return { stay: true, reason: 'continuing_thread', windowSecs: 11, topic: 'conversation' };
  }

  return { stay: false, reason: 'complete', windowSecs: 0, topic: '' };
}

/** Tracks the active "Stay-With-Me" conversational thread state across turns. */
export function createConversationTracker({ now = () => Date.now() } = {}) {
  let state = { active: false, topic: '', turns: 0, lastAt: 0, windowSecs: 12 };

  return {
    isActive: () => state.active && (now() - state.lastAt) < 90_000,
    state: () => ({ ...state }),
    update(decision) {
      if (decision?.stay) {
        state = {
          active: true,
          topic: decision.topic || state.topic || 'conversation',
          turns: state.active ? state.turns + 1 : 1,
          lastAt: now(),
          windowSecs: decision.windowSecs || 12,
        };
      } else {
        state = { active: false, topic: '', turns: 0, lastAt: now(), windowSecs: 0 };
      }
      return { ...state };
    },
    end() {
      state = { active: false, topic: '', turns: 0, lastAt: now(), windowSecs: 0 };
    },
    contextHint() {
      if (!this.isActive()) return '';
      return `Active conversational flow (${state.topic}, turn ${state.turns + 1}): treat the user's message as a direct continuation of the ongoing task above rather than a brand-new unrelated prompt.`;
    },
  };
}
