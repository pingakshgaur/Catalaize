// Model compatibility & thinking-capability filter tests:
// Screens out non-chat models (embeddings, rerankers, image/video, audio, guardrails, OCR, bio)
// and separates thinking-capable usable models from incompatible/non-thinking models.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { detectThinkingSupport, evaluateModel, nonChatReason, sortUsableModels } from '../modelcompat.mjs';
import { connectLocal, forgetLocal, localModels, rejectedLocalModels, serverList } from '../local.mjs';

// 1. Non-chat model classifier catches all non-assistant endpoints commonly returned by NVIDIA NIM / OpenRouter / OpenAI.
for (const [id, match] of [
  ['nvidia/nv-embedqa-e5-v5', /Embedding/i],
  ['baai/bge-m3', /Embedding/i],
  ['nvidia/nv-rerankqa-mistral-4b-v3', /Reranker/i],
  ['black-forest-labs/flux.1-dev', /Image \/ video/i],
  ['stabilityai/stable-diffusion-3-medium', /Image \/ video/i],
  ['openai/whisper-large-v3', /Audio \/ speech/i],
  ['nvidia/parakeet-ctc-1.1b-asr', /Audio \/ speech/i],
  ['nvidia/llama-3.1-nemoguard-8b-content-safety', /Guardrail/i],
  ['meta/llama-guard-3-8b', /Guardrail/i],
  ['nvidia/nemoretriever-parse', /OCR/i],
  ['deepmind/alphafold2', /Scientific/i],
  ['meta/llama-3.1-8b-base', /Base \/ completion/i],
]) {
  assert.match(nonChatReason(id) ?? '', match, `expected ${id} to be classified as non-chat`);
}

// Normal chat / reasoning LLMs are NOT rejected as non-chat.
for (const id of [
  'deepseek-ai/deepseek-r1',
  'nvidia/llama-3.1-nemotron-ultra-253b-v1',
  'qwen/qwq-32b',
  'meta/llama-3.3-70b-instruct',
  'claude-sonnet-4-5',
  'gemini-2.5-pro',
  'openai/gpt-oss-120b',
]) {
  assert.equal(nonChatReason(id), null, `${id} should be recognized as a chat LLM`);
}

// 2. Thinking-capability detection.
for (const id of [
  'deepseek-ai/deepseek-r1',
  'qwen/qwq-32b',
  'qwen/qwen3-235b-a22b',
  'nvidia/llama-3.1-nemotron-ultra-253b-v1',
  'nvidia/llama-3.1-nemotron-70b-instruct',
  'openai/o3-mini',
  'openai/gpt-oss-120b',
  'claude-sonnet-4-5',
  'gemini-2.5-flash',
  'grok-4',
  'moonshotai/kimi-k2-thinking',
]) {
  assert.equal(detectThinkingSupport({ id }), true, `${id} should detect thinking support`);
}
for (const id of ['meta/llama-3.1-8b-instruct', 'mistralai/mistral-7b-instruct-v0.3', 'google/gemma-2-9b-it']) {
  assert.equal(detectThinkingSupport({ id, supportsThinking: false }), false, `${id} should NOT falsely detect thinking`);
}

// 3. evaluateModel enforces thinkingOnly filter (default ON) and provides plain-English reasons for every rejection category.
{
  const thinkOk = evaluateModel({ id: 'deepseek-ai/deepseek-r1', name: 'DeepSeek R1' }, { thinkingOnly: true });
  assert.equal(thinkOk.usable, true);
  assert.equal(thinkOk.thinking, true);
  assert.ok(thinkOk.levels.length >= 3);

  const noThink = evaluateModel({ id: 'meta/llama-3.1-8b-instruct', name: 'Llama 3.1 8B', supportsThinking: false }, { thinkingOnly: true });
  assert.equal(noThink.usable, false);
  assert.equal(noThink.category, 'no-thinking');
  assert.match(noThink.reason, /thinking/i);

  const allowedWhenOff = evaluateModel({ id: 'meta/llama-3.1-8b-instruct', name: 'Llama 3.1 8B', supportsThinking: false }, { thinkingOnly: false });
  assert.equal(allowedWhenOff.usable, true);
  assert.equal(allowedWhenOff.thinking, false);

  assert.equal(evaluateModel({ id: 'nv-embedqa-e5-v5' }).category, 'non-chat');
  assert.equal(evaluateModel({ id: 'kimi-k2' }, { keyOk: false }).category, 'key-tier');
  assert.equal(evaluateModel({ id: 'deepseek-r1' }, { supportsTools: false }).category, 'no-tools');
  assert.equal(evaluateModel({ id: 'deepseek-r1' }, { seesImages: false }).category, 'no-vision');

  const sorted = sortUsableModels([{ id: 'std', thinking: false }, { id: 'r1', thinking: true }]);
  assert.equal(sorted[0].id, 'r1', 'thinking models sort ahead of standard models');
}

// 4. Realistic NVIDIA NIM mixed probe strips embeddings/image-gen/guardrails into res.rejected and marks reasoning models as thinking.
{
  const servers = serverList([{ id: 'nvidia', label: 'NVIDIA NIM', baseUrl: 'https://integrate.api.nvidia.com/v1', images: true }]);
  const nv = servers.find((s) => s.id === 'nvidia');
  const auth = { getCredentials: async () => undefined, setLocalEndpoint: async () => {} };
  const fakeModels = [
    { rawId: 'deepseek-ai/deepseek-r1', endpointId: 'nvidia', contextWindow: 8192, contextWindowKnown: false, supportsTools: false, supportsImages: false, supportsThinking: false },
    { rawId: 'nvidia/nv-embedqa-e5-v5', endpointId: 'nvidia', contextWindow: 512, contextWindowKnown: true, supportsTools: false, supportsImages: false, supportsThinking: false },
    { rawId: 'black-forest-labs/flux.1-dev', endpointId: 'nvidia', contextWindow: 4096, contextWindowKnown: false, supportsTools: false, supportsImages: false, supportsThinking: false },
    { rawId: 'nvidia/llama-3.1-nemoguard-8b-content-safety', endpointId: 'nvidia', contextWindow: 8192, contextWindowKnown: false, supportsTools: false, supportsImages: false, supportsThinking: false },
    { rawId: 'meta/llama-3.1-8b-instruct', endpointId: 'nvidia', contextWindow: 8192, contextWindowKnown: false, supportsTools: false, supportsImages: false, supportsThinking: false },
  ];
  const probe = { endpoint: nv, reachable: true, models: fakeModels };
  const reg = localModels([probe]);
  assert.deepEqual(reg.map((m) => m.id), ['local/nvidia/deepseek-ai/deepseek-r1', 'local/nvidia/meta/llama-3.1-8b-instruct']);
  assert.equal(reg[0].supportsThinking, true, 'DeepSeek R1 on NVIDIA NIM auto-marked thinking-capable');
  assert.equal(reg[1].supportsThinking, false, 'Llama 3.1 8B stays non-thinking so Compatibility filter separates it');

  const rej = rejectedLocalModels(probe);
  assert.equal(rej.length, 3, '3 non-chat models (embed, flux, nemoguard) cleanly reported as rejected');

  const res = await connectLocal(auth, nv, { save: false, apiKey: 'nvapi-test', probe: async () => probe });
  assert.equal(res.ok, true);
  assert.equal(res.rejected.length, 3);
  forgetLocal('nvidia');
}

// 5. Panel & Sidecar wiring verification.
{
  const read = (p) => fs.readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
  const panelJs = read('../../../panel/panel.js');
  const sidekick = read('../sidekick.mjs');
  assert.ok(!panelJs.includes("This model doesn't think."), 'dead-end "This model doesn\'t think." label replaced');
  assert.ok(panelJs.includes('function modelCompatTab()') && panelJs.includes('thinking_filter'), 'Compatibility tab & thinking filter wired in panel.js');
  assert.ok(sidekick.includes('modelCompatReport') && sidekick.includes('thinkingModelsOnly'), 'modelCompatReport & thinkingModelsOnly wired in sidekick.mjs');
}

console.log('model compat tests: passed');
