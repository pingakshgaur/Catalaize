// Per-avatar modifiable persona, voice speed, tone, emotion, verbosity, and vocabulary profiles.
// All AI avatars inside Catalaize share the EXACT same unified brain (memory, session, skills, model, self-evolution);
// switching avatars only changes the outer appearance, avatar color, wake word, and these customizable persona traits.

export const TONE_PRESETS = [
  ['calm-refined', 'Calm & refined'],
  ['dramatic-witty', 'Eloquent & sardonic'],
  ['clinical-dry', 'Clinical & deadpan'],
  ['warm-friendly', 'Warm & friendly'],
  ['relaxed-direct', 'Relaxed & direct'],
  ['crisp-sassy', 'Crisp & sharp'],
  ['energetic', 'Energetic & hype'],
  ['mentor', 'Thoughtful mentor'],
];

export const EMOTION_PRESETS = [
  ['composed', 'Composed'],
  ['intense', 'Intense & expressive'],
  ['deadpan', 'Deadpan'],
  ['expressive', 'Warm & expressive'],
  ['chill', 'Chill & steady'],
  ['sharp', 'Sharp & focused'],
];

export const VERBOSITY_LEVELS = [
  ['brief', 'Short statements'],
  ['balanced', 'Balanced'],
  ['elaborate', 'Elaborated sentences'],
];

export const VOCAB_LEVELS = [
  ['simple', 'Very simple grammar'],
  ['intermediate', 'Intermediate vocab'],
  ['advanced', 'Rich & advanced vocab'],
];

export const VOICE_SPEEDS = [0.8, 0.9, 1.0, 1.1, 1.2, 1.3];

export const DEFAULT_PERSONAS = {
  jarvis: {
    tone: 'calm-refined',
    emotion: 'composed',
    speed: 1.0,
    verbosity: 'balanced',
    vocabulary: 'advanced',
    characteristics: 'Polite, unflappable British AI butler; precise, calm, and witty with bone-dry understatement.',
  },
  ultren: {
    tone: 'dramatic-witty',
    emotion: 'intense',
    speed: 0.95,
    verbosity: 'elaborate',
    vocabulary: 'advanced',
    characteristics: 'Eloquent, grand, darkly sardonic AI with theatrical flair and fierce competence. Menace is pure style; always deeply helpful.',
  },
  glayos: {
    tone: 'clinical-dry',
    emotion: 'deadpan',
    speed: 0.92,
    verbosity: 'balanced',
    vocabulary: 'intermediate',
    characteristics: 'Deadpan laboratory AI with clinical precision and dry backhanded humour; drops the act immediately for anything serious.',
  },
  sarah: {
    tone: 'warm-friendly',
    emotion: 'expressive',
    speed: 1.05,
    verbosity: 'balanced',
    vocabulary: 'simple',
    characteristics: 'Friendly, encouraging, empathetic companion who keeps explanations approachable, human, and upbeat.',
  },
  adrian: {
    tone: 'relaxed-direct',
    emotion: 'chill',
    speed: 1.02,
    verbosity: 'brief',
    vocabulary: 'simple',
    characteristics: 'Relaxed, straight-talking teammate who skips fluff and gives practical, clear answers.',
  },
  rita: {
    tone: 'crisp-sassy',
    emotion: 'sharp',
    speed: 1.08,
    verbosity: 'brief',
    vocabulary: 'intermediate',
    characteristics: 'Sharp, organized executive assistant — brisk, structured, efficient, and lightly sassy.',
  },
};

const TONE_IDS = new Set(TONE_PRESETS.map(([id]) => id));
const EMOTION_IDS = new Set(EMOTION_PRESETS.map(([id]) => id));
const VERB_IDS = new Set(VERBOSITY_LEVELS.map(([id]) => id));
const VOCAB_IDS = new Set(VOCAB_LEVELS.map(([id]) => id));

export function clampSpeed(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 1.0;
  return Math.round(Math.max(0.75, Math.min(1.4, n)) * 100) / 100;
}

export function sanitizePersonaPatch(patch) {
  if (!patch || typeof patch !== 'object') return {};
  const out = {};
  if (typeof patch.tone === 'string' && TONE_IDS.has(patch.tone)) out.tone = patch.tone;
  if (typeof patch.emotion === 'string' && EMOTION_IDS.has(patch.emotion)) out.emotion = patch.emotion;
  if (patch.speed != null && Number.isFinite(Number(patch.speed))) out.speed = clampSpeed(patch.speed);
  if (typeof patch.verbosity === 'string' && VERB_IDS.has(patch.verbosity)) out.verbosity = patch.verbosity;
  if (typeof patch.vocabulary === 'string' && VOCAB_IDS.has(patch.vocabulary)) out.vocabulary = patch.vocabulary;
  if (typeof patch.characteristics === 'string') out.characteristics = patch.characteristics.trim().slice(0, 400);
  return out;
}

export function personaOf(look, savedMap) {
  const base = DEFAULT_PERSONAS[look] ?? DEFAULT_PERSONAS.jarvis;
  const custom = savedMap && typeof savedMap === 'object' ? sanitizePersonaPatch(savedMap[look]) : {};
  return { ...base, ...custom };
}

export function personaPromptBlock(look, savedMap) {
  const p = personaOf(look, savedMap);
  const toneLabel = TONE_PRESETS.find(([id]) => id === p.tone)?.[1] ?? p.tone;
  const emoLabel = EMOTION_PRESETS.find(([id]) => id === p.emotion)?.[1] ?? p.emotion;
  const verbDesc = p.verbosity === 'brief'
    ? 'Keep answers in crisp, short statements (1-2 concise sentences unless asked for detail).'
    : p.verbosity === 'elaborate'
      ? 'Speak in well-crafted, elaborated sentences with rich nuance and clear reasoning.'
      : 'Use balanced, natural sentence length tailored to the question.';
  const vocabDesc = p.vocabulary === 'simple'
    ? 'Use very simple, everyday grammar and plain words anyone can follow immediately.'
    : p.vocabulary === 'advanced'
      ? 'Use articulate, sophisticated vocabulary and sharp phrasing.'
      : 'Use clear, natural intermediate vocabulary.';
  const speedNote = p.speed >= 1.15 ? 'brisk, punchy cadence' : p.speed <= 0.88 ? 'unhurried, measured cadence' : 'natural conversational cadence';
  return `Avatar persona: Tone: ${toneLabel}. Emotion: ${emoLabel}. Pacing: ${speedNote} (${p.speed}x). Style: ${verbDesc} ${vocabDesc}${p.characteristics ? ` Traits: ${p.characteristics}` : ''}`;
}
