import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverGeminiModels, fetchOpenAICompatModels, testApiKey } from '../apitester.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');

test('apitester: tests Gemini key live and reports valid count & sample models', async () => {
  const res = await testApiKey({
    provider: 'auto',
    key: 'AIzaSyTestFakeKey1234567890',
    fetchFn: async (url) => {
      assert.match(url, /generativelanguage\.googleapis\.com\/v1beta\/models/);
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 2_000_000 },
            { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1_048_576 },
            { name: 'models/text-embedding-004', displayName: 'Embedding', supportedGenerationMethods: ['embedContent'] },
          ],
        }),
      };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.provider, 'gemini');
  assert.equal(res.totalModels, 3);
  assert.equal(res.chatModels, 2);
  assert.deepEqual(res.sample, ['gemini-2.5-pro', 'gemini-2.5-flash']);
});

test('apitester: tests AIMLAPI / custom OpenAI-compatible key and rejects 401 cleanly', async () => {
  const okRes = await testApiKey({
    provider: 'aimlapi',
    key: 'aiml-test-key',
    fetchFn: async (url, init) => {
      assert.equal(url, 'https://api.aimlapi.com/v1/models');
      assert.equal(init.headers.Authorization, 'Bearer aiml-test-key');
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ data: [{ id: 'gpt-4o' }, { id: 'claude-3-5-sonnet' }, { id: 'deepseek-reasoner' }] }),
      };
    },
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.totalModels, 3);
  assert.equal(okRes.chatModels, 3);

  const badRes = await testApiKey({
    provider: 'aimlapi',
    key: 'bad-key',
    fetchFn: async () => ({ ok: false, status: 401, text: async () => JSON.stringify({ error: { message: 'Invalid API key' } }) }),
  });
  assert.equal(badRes.ok, false);
  assert.equal(badRes.status, 401);
  assert.match(badRes.message, /rejected/i);
});

test('apitester: discoverGeminiModels extracts all generateContent models with authStorageKeys', async () => {
  const models = await discoverGeminiModels('AIzaSyFake1234567890', {
    authStorageKeys: ['gemini-api'],
    fetchFn: async () => ({
      ok: true,
      json: async () => ({
        models: [
          { name: 'models/gemini-2.5-pro-exp', displayName: 'Gemini 2.5 Pro Exp', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1_048_576, outputTokenLimit: 65_536 },
          { name: 'models/imagen-3.0-generate-001', displayName: 'Imagen 3', supportedGenerationMethods: ['predict'] },
        ],
      }),
    }),
  });
  assert.equal(models.length, 1);
  assert.equal(models[0].id, 'gemini-2.5-pro-exp');
  assert.equal(models[0].provider, 'gemini');
  assert.equal(models[0].supportsThinking, true);
  assert.deepEqual(models[0].authStorageKeys, ['gemini-api']);
});

test('apitester: fetchOpenAICompatModels parses array and data shapes', async () => {
  const list = await fetchOpenAICompatModels('https://api.aimlapi.com/v1', 'k', {
    fetchFn: async () => ({ ok: true, json: async () => ({ data: [{ id: 'gpt-4o' }, { id: 'sarvam-m' }] }) }),
  });
  assert.equal(list.length, 2);
  assert.equal(list[0].isChat, true);
});

test('v3.1.9 UI & backend wiring: Beginner/Advanced params, slider tooltips, API test, Force-Use', () => {
  const sidekick = fs.readFileSync(path.join(ROOT, 'showcase/tauri/sidecar/sidekick.mjs'), 'utf8');
  const panel = fs.readFileSync(path.join(ROOT, 'showcase/panel/panel.js'), 'utf8');
  const local = fs.readFileSync(path.join(ROOT, 'showcase/tauri/sidecar/local.mjs'), 'utf8');

  assert.match(local, /id: 'aimlapi'/);
  assert.match(local, /id: 'sarvam'/);
  assert.match(sidekick, /panel_test_api_key/);
  assert.match(sidekick, /discoverGeminiModels/);
  assert.match(sidekick, /force_all_models/);
  assert.match(sidekick, /force_model:/);

  assert.match(panel, /\['beginner', 'Beginner'\], \['advanced', 'Advanced'\]/);
  assert.match(panel, /'data-tip': tip \|\| null/);
  assert.match(panel, /Test API Key/);
  assert.match(panel, /Force-use all models from API keys/);
  assert.match(panel, /link\('Force use'/);

  const host = fs.readFileSync(path.join(ROOT, 'showcase/jarvis/host.js'), 'utf8');
  const overlayCss = fs.readFileSync(path.join(ROOT, 'showcase/jarvis/overlay.css'), 'utf8');
  assert.match(sidekick, /orb_update_ready/);
  assert.match(sidekick, /m\.action === 'restart_update'/);
  assert.match(host, /function showOrbRestart\(/);
  assert.match(host, /inOrbRestart\(x, y\)/);
  assert.match(host, /orb-restart-pill/);
  assert.match(overlayCss, /\.orb-restart-pill/);

  const lv = fs.readFileSync(path.join(ROOT, 'showcase/tauri/sidecar/localvoice.mjs'), 'utf8');
  assert.match(lv, /--tts-max-num-sentences=1/);
  assert.doesNotMatch(lv, /--tts-max-num-sentences=-1/);

  const agentJs = fs.readFileSync(path.join(ROOT, 'showcase/jarvis/agent.js'), 'utf8');
  const ditherJs = fs.readFileSync(path.join(ROOT, 'showcase/jarvis/10-dither.js'), 'utf8');
  assert.match(agentJs, /if \(!visible\(\) \|\| pen\.held \|\| station\.parked\) return;/);
  assert.match(agentJs, /sleeping: \(\) => !!station\.parked/);
  assert.match(ditherJs, /const isSleeping = !!\(plug\?\.sleeping\?\.\(\)/);
});
