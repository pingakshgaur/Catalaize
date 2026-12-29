// Model compatibility & thinking-capability filter for Catalaize.
// Screens every model across every connected API key (built-in providers + custom/local OpenAI-compatible endpoints)
// into Usable models vs. Incompatible / Filtered-Out models with plain-English reasons.

const NON_CHAT_RULES = [
  { re: /(?:^|[/:_-])(?:text-)?embed(?:ding|der)?s?(?:$|[/:_.-])|nv-embed|bge-(?:small|base|large|m3)|arctic-embed|nomic-embed|mxbai-embed|e5-(?:small|base|large)/i, reason: 'Embedding model (not a chat assistant)' },
  { re: /rerank/i, reason: 'Reranker model (not a chat assistant)' },
  { re: /(?:^|[/:_-])(?:stable-diffusion|sdxl|sd3|flux|dall-e|imagen|midjourney|sora|veo|cosmos-|edify|trellis|consistory|recraft|ideogram|video-?gen|image-?gen)/i, reason: 'Image / video generation model (not a chat assistant)' },
  { re: /(?:^|[/:_-])(?:whisper|parakeet|canary|riva|kokoro|bark|audioldm|fastconformer|magpie-tts|tts[-_]|[-_]tts(?:$|[/:_.-])|speech-to-text|text-to-speech|transcribe)/i, reason: 'Audio / speech model (not a chat assistant)' },
  { re: /(?:^|[/:_-])(?:nemoguard|aegis|shieldgemma|llama-guard|moderation|omni-moderation|reward|helpsteer|armorm|gliner|deberta|roberta|classifier|safety-guard|content-safety|topic-control)/i, reason: 'Guardrail / moderation / reward model (not a chat assistant)' },
  { re: /(?:^|[/:_-])(?:nemoretriever-parse|paddleocr|ocdrnet|deplot|kosmos|paligemma|florence|grounding-dino|sam2|nvclip|clip-(?:vit|l|b)|ocr(?:$|[/:_.-]))/i, reason: 'OCR / parsing / vision-only model (not a chat assistant)' },
  { re: /(?:^|[/:_-])(?:alphafold|esm2|molmim|bionemo|diffdock|evo2|openfold|rfdiffusion|proteinmpnn|corrdiff|fourcastnet|boltz|genmol|maisi|vista-3d)/i, reason: 'Scientific / specialized non-chat model' },
  { re: /(?:^|[/:_-])(?:fim|realtime)(?:$|[/:_.-])|-base(?:\s|$)/i, reason: 'Base / completion-only model (not an instruction assistant)' },
];

/** Returns a plain-English reason if a model ID/name is not a conversational assistant LLM, else null. */
export function nonChatReason(id, name = '') {
  const hay = `${String(id ?? '')} ${String(name ?? '')}`.trim();
  for (const r of NON_CHAT_RULES) if (r.re.test(hay)) return r.reason;
  return null;
}

const THINKING_ID_RE = new RegExp([
  'deepseek[-_/.]r1', 'deepseek-reasoner', 'deepseek-v3\\.[12]',
  '(?:^|[/:_-])qwq(?:$|[/:_.-])', '(?:^|[/:_-])qvq(?:$|[/:_.-])', '(?:^|[/:_-])qwen3(?:\\.\\d+)?(?:$|[/:_.-])',
  'nemotron-(?:ultra|super|nano|h)', 'llama-3\\.[13]-nemotron',
  '(?:^|[/:_-])o[134](?:$|[/:_.-])', '(?:^|[/:_-])gpt-[56](?:$|[/:_.-])', '(?:^|[/:_-])gpt-oss',
  'claude-(?:3[.-]7|4|sonnet-4|opus-[45]|haiku-4)',
  'gemini-(?:2\\.5|3)',
  'grok-(?:3-mini|4)',
  'kimi-k2', 'glm-4\\.[56]', 'glm-z1', 'magistral', 'minimax-m1',
  '(?:^|[/:_-])(?:thinking|reasoner|reasoning)(?:$|[/:_.-])',
  '-r1(?:$|[-_.])',
].join('|'), 'i');

/** Returns true if a model supports thinking / reasoning (explicitly from metadata or by known reasoning model family). */
export function detectThinkingSupport(model = {}) {
  if (model?.supportsThinking === true) return true;
  if (Array.isArray(model?.levels) && model.levels.length > 0) return true;
  const hay = `${String(model?.rawId ?? '')} ${String(model?.id ?? '')} ${String(model?.name ?? '')}`;
  return THINKING_ID_RE.test(hay);
}

/**
 * Evaluate a single model for Catalaize compatibility.
 * Returns { usable, thinking, category, reason, levels }.
 */
export function evaluateModel(model, {
  keyOk = true,
  seesImages = true,
  supportsTools = true,
  thinkingOnly = true,
  levels = [],
} = {}) {
  const nc = nonChatReason(model?.rawId ?? model?.id, model?.name);
  if (nc) return { usable: false, thinking: false, category: 'non-chat', reason: nc, levels: [] };
  if (!keyOk) return { usable: false, thinking: false, category: 'key-tier', reason: 'Not included in your saved API key plan / tier', levels: [] };
  if (supportsTools === false) return { usable: false, thinking: false, category: 'no-tools', reason: 'Does not support tool calling (needed for apps, files & screen)', levels: [] };
  if (seesImages === false) return { usable: false, thinking: false, category: 'no-vision', reason: 'Does not support vision / reading screenshots', levels: [] };
  const thinks = detectThinkingSupport({ ...model, levels });
  const resolvedLevels = levels?.length ? levels : (thinks ? ['low', 'medium', 'high'] : []);
  if (thinkingOnly && !thinks) {
    return {
      usable: false,
      thinking: false,
      category: 'no-thinking',
      reason: 'Does not support thinking / reasoning (filtered out)',
      levels: [],
    };
  }
  return { usable: true, thinking: thinks, category: 'usable', reason: null, levels: resolvedLevels };
}

/** Sort usable models so thinking-capable models always come first. */
export function sortUsableModels(models) {
  return [...models].sort((a, b) => Number(!!b.thinking) - Number(!!a.thinking));
}
