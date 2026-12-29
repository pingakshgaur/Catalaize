import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BALANCE_PRESETS,
  MODEL_PARAM_DEFAULTS,
  applyOllamaContext,
  getModelParams,
  isCustomized,
  patchModelParams,
  resolveModelRuntime,
  sanitizeModelParams,
} from '../modelparams.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');

test('modelparams: sanitize clamps values safely and defaults unknown values', () => {
  const s = sanitizeModelParams({
    thinking: 'invalid',
    contextWindow: 500, // below min 1024 -> clamped to 1024
    balance: 'nonexistent',
    temperature: 9.9,
    topP: 0.01,
    maxTokens: 999999,
    repeatPenalty: 2.5,
  });
  assert.equal(s.thinking, 'auto');
  assert.equal(s.contextWindow, 1024);
  assert.equal(s.balance, 'auto');
  assert.equal(s.temperature, 1.5);
  assert.equal(s.topP, 0.1);
  assert.equal(s.maxTokens, 32768);
  assert.equal(s.repeatPenalty, 1.6);
});

test('modelparams: per-model persistence, pruning on defaults, and reset', () => {
  let map = {};
  map = patchModelParams(map, 'local', 'local/ollama/qwen3.5:2b', { thinking: 'off', contextWindow: 16384, balance: 'warm' });
  const qwen = getModelParams(map, 'local', 'local/ollama/qwen3.5:2b');
  assert.equal(qwen.thinking, 'off');
  assert.equal(qwen.contextWindow, 16384);
  assert.equal(qwen.balance, 'warm');
  assert.equal(qwen.customized, true);

  // Other models keep independent defaults
  const other = getModelParams(map, 'local', 'local/ollama/qwen3-vl:2b');
  assert.equal(other.thinking, 'auto');
  assert.equal(other.contextWindow, 0);
  assert.equal(other.customized, false);

  // Reset restores defaults and prunes key from config map
  map = patchModelParams(map, 'local', 'local/ollama/qwen3.5:2b', { reset: true });
  assert.equal(Object.keys(map).length, 0);
  assert.equal(getModelParams(map, 'local', 'local/ollama/qwen3.5:2b').customized, false);
  assert.equal(isCustomized(MODEL_PARAM_DEFAULTS), false);
});

test('modelparams: Ollama thinking OFF sends reasoning_effort none and custom num_ctx overrides baseBudget', () => {
  const rt = resolveModelRuntime({
    params: { thinking: 'off', contextWindow: 32768, balance: 'expressive', topP: 0.85, maxTokens: 1536, repeatPenalty: 1.15 },
    provider: 'local',
    isOllama: true,
    thinking: 'low',
    baseBudget: 6144,
  });
  assert.equal(rt.thinking, undefined);
  assert.equal(rt.providerOptions.reasoning_effort, 'none');
  assert.equal(rt.providerOptions.top_p, 0.85);
  assert.deepEqual(rt.providerOptions.options, { num_ctx: 32768, repeat_penalty: 1.15 });
  assert.equal(rt.temperature, 0.95); // from expressive preset
  assert.equal(rt.maxTokens, 1536);
  assert.equal(rt.budgetTokens, Math.round(32768 * 0.75));
  assert.match(rt.styleNote, /expressive/i);
});

test('modelparams: thinking ON enables thinking and Anthropic guard avoids sampling conflict', () => {
  const rt = resolveModelRuntime({
    params: { thinking: 'on', temperature: 0.9, topP: 0.95, balance: 'creative' },
    provider: 'anthropic',
    isOllama: false,
    thinking: undefined,
    baseBudget: 32000,
  });
  assert.equal(rt.thinking, 'low');
  assert.equal(rt.temperature, undefined); // Anthropic rejects temperature with thinking enabled
  assert.equal(rt.providerOptions, undefined);
  assert.equal(rt.budgetTokens, 32000);
  assert.ok(BALANCE_PRESETS.some((b) => b.id === 'creative'));
});

test('modelparams: applyOllamaContext posts num_ctx to Ollama /api/generate', async () => {
  let called = null;
  const ok = await applyOllamaContext('http://127.0.0.1:11434/v1', 'qwen3.5:2b', 16384, {
    fetchFn: async (url, init) => {
      called = { url, body: JSON.parse(init.body) };
      return { ok: true };
    },
  });
  assert.equal(ok, true);
  assert.equal(called.url, 'http://127.0.0.1:11434/api/generate');
  assert.equal(called.body.model, 'qwen3.5:2b');
  assert.equal(called.body.options.num_ctx, 16384);
});

test('modelparams: wired cleanly in sidekick.mjs and AI Models Default tab in panel.js', () => {
  const sidekick = fs.readFileSync(path.join(ROOT, 'showcase/tauri/sidecar/sidekick.mjs'), 'utf8');
  const panel = fs.readFileSync(path.join(ROOT, 'showcase/panel/panel.js'), 'utf8');

  assert.match(sidekick, /from '\.\/modelparams\.mjs'/);
  assert.match(sidekick, /panel_model_params/);
  assert.match(sidekick, /modelparams:reset/);
  assert.match(sidekick, /applyOllamaContext/);
  assert.match(sidekick, /providerOptions: rt\.providerOptions/);

  assert.match(panel, /function modelParamsCard\(/);
  assert.match(panel, /'Thinking mode'/);
  assert.match(panel, /'Context window'/);
  assert.match(panel, /'Style & balance'/);
  assert.match(panel, /'Creativity \(Temperature\)'/);
  assert.match(panel, /'Max reply length'/);
  assert.match(panel, /'Top-P sampling'/);
  assert.match(panel, /'Repeat penalty'/);
  assert.match(panel, /mp-ctx-custom/);
});
