// Complete Connect-an-App MCP Pipeline tests:
// - Verified APP_CATALOG entries all pass safety.mjs checkMcpServer
// - Universal parseMcpJson (mcpServers, VS Code servers, bare URL/command, secret classification)
// - Multi-app importFrom (GG Coder, Claude Desktop, Cursor, Windsurf, VS Code)
// - Reconnect, updateSecrets (recovering needs-key), addFromJson, and rich details() tool inspector
// - Dashboard HTML/JS/Sidecar IPC wiring checks
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'catalaize-mcp-pipe-'));
process.env.HOME = TMP; process.env.USERPROFILE = TMP; delete process.env.JARVIS_DATA_DIR;
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));

const { APP_CATALOG, IMPORT_LABELS, SECRET_MARK, createMcp, importPaths, isSecretKeyName, parseMcpJson, slugifyMcpName } = await import('../mcp.mjs');
const { BLOCK, checkMcpServer } = await import('../safety.mjs');
const { DIR, flushWrites } = await import('../store.mjs');

// 1. Every entry in APP_CATALOG is safe, unique, passes checkMcpServer, leads with Everyday & Social,
// and excludes flaky/hassleful uvx or bot-token connectors.
assert.ok(APP_CATALOG.length >= 15, `expected >= 15 curated high-reliability apps, got ${APP_CATALOG.length}`);
assert.equal(APP_CATALOG[0].category, 'Everyday & Social', 'Everyday & Social consumer apps appear first');
for (const expectedId of ['zapier', 'youtube', 'reddit', 'canva', 'playwright', 'notion']) {
  assert.ok(APP_CATALOG.some((a) => a.id === expectedId), `missing reliable everyday app ${expectedId} in APP_CATALOG`);
}
for (const a of APP_CATALOG) {
  assert.notEqual(a.command, 'uvx', `uvx app ${a.id} removed so Windows users never hit ENOENT`);
}
const seenIds = new Set();
for (const app of APP_CATALOG) {
  assert.ok(!seenIds.has(app.id), `duplicate catalog id: ${app.id}`);
  seenIds.add(app.id);
  const envKeys = (app.envKeys ?? []).map((e) => e.key);
  const v = checkMcpServer({
    name: app.id,
    ...(app.mode === 'remote' ? { url: app.url } : { command: app.command, args: [...(app.args ?? []), ...(app.auth === 'arg' ? ['/tmp/sample'] : [])] }),
    env: envKeys,
  });
  assert.notEqual(v.level, BLOCK, `catalog entry ${app.id} was blocked: ${v.reason}`);
}

// 2. Secret key classification & slugifier.
assert.ok(isSecretKeyName('Authorization') && isSecretKeyName('X-API-Key') && isSecretKeyName('SLACK_BOT_TOKEN') && isSecretKeyName('MY_SECRET'));
assert.ok(!isSecretKeyName('SLACK_TEAM_ID') && !isSecretKeyName('REGION'));
assert.equal(slugifyMcpName('My Cool App!'), 'my-cool-app');

// 3. parseMcpJson handles mcpServers, VS Code servers, bare URL, bare command, and routes secrets cleanly.
{
  const a = parseMcpJson(JSON.stringify({
    mcpServers: {
      hubspot: { url: 'https://mcp.hubspot.com/mcp', headers: { Authorization: 'Bearer tok-123', 'X-Region': 'eu' } },
      localdb: { command: 'npx', args: ['-y', '@acme/db-mcp'], env: { DB_API_KEY: 'sec-99', DB_HOST: 'localhost' } },
    },
  }));
  assert.equal(a.length, 2);
  assert.deepEqual(a[0].secretHeaders, { Authorization: 'Bearer tok-123' });
  assert.deepEqual(a[0].headers, { 'X-Region': 'eu' });
  assert.deepEqual(a[1].secretEnv, { DB_API_KEY: 'sec-99' });
  assert.deepEqual(a[1].env, { DB_HOST: 'localhost' });

  const b = parseMcpJson(JSON.stringify({
    servers: { docs: { type: 'http', url: 'https://mcp.context7.com/mcp' } },
  }));
  assert.equal(b.length, 1);
  assert.equal(b[0].name, 'docs');
  assert.equal(b[0].transport, 'http');

  const c = parseMcpJson(JSON.stringify({ url: 'https://mcp.stripe.com' }));
  assert.equal(c.length, 1);
  assert.equal(c[0].name, 'stripe');

  assert.throws(() => parseMcpJson('{bad json'), /Invalid JSON/);
  assert.throws(() => parseMcpJson('{}'), /No MCP servers found/);
}

// 4. importPaths includes all 5 desktop tools.
{
  const paths = importPaths({ home: 'C:\\Users\\demo', platform: 'win32', env: { APPDATA: 'C:\\Users\\demo\\AppData\\Roaming' } });
  for (const k of ['gg', 'claude-desktop', 'cursor', 'windsurf', 'vscode']) {
    assert.ok(paths[k], `missing import path for ${k}`);
    assert.ok(IMPORT_LABELS[k], `missing import label for ${k}`);
  }
}

// 5. Full runtime lifecycle: addFromJson, importFrom (Cursor & VS Code), updateSecrets, reconnect, details() tool inspector.
{
  const kept = new Map();
  const secrets = { get: async (k) => kept.get(k) ?? null, set: async (k, v) => { kept.set(k, v); }, delete: async (k) => { kept.delete(k); } };
  let failOnce = true;
  const fakeMgr = {
    async connectAllDetailed(cfgs) {
      return cfgs.map((c) => {
        if (c.name === 'flaky' && failOnce) { failOnce = false; return { name: c.name, ok: false, toolCount: 0, tools: [], error: 'ETIMEDOUT' }; }
        return {
          name: c.name, ok: true, toolCount: 2,
          tools: [
            { name: `mcp__${c.name}__list_items`, description: 'List items', annotations: { readOnlyHint: true } },
            { name: `mcp__${c.name}__delete_item`, description: 'Delete item', annotations: { destructiveHint: true } },
          ],
        };
      });
    },
    async probe(c) { return { ok: true, toolCount: 2, requiresAuth: false }; },
    async disconnect() {},
  };
  const cursorFile = path.join(TMP, '.cursor', 'mcp.json');
  const vscodeFile = path.join(TMP, 'vscode-mcp.json');
  fs.mkdirSync(path.dirname(cursorFile), { recursive: true });
  fs.writeFileSync(cursorFile, JSON.stringify({ mcpServers: { figma: { url: 'https://mcp.figma.com/mcp', headers: { Authorization: 'Bearer fig-secret' } } } }));
  fs.writeFileSync(vscodeFile, JSON.stringify({ servers: { context7: { type: 'http', url: 'https://mcp.context7.com/mcp' } } }));

  const mcp = createMcp({ secrets, manager: fakeMgr, paths: { cursor: cursorFile, vscode: vscodeFile } });

  // Multi-app importFrom
  const imp = mcp.importable();
  assert.equal(imp.cursor[0].name, 'figma');
  assert.equal(imp.vscode[0].name, 'context7');
  await mcp.importFrom('cursor', 'figma');
  await mcp.importFrom('vscode', 'context7');
  await flushWrites();
  const rawDisk = fs.readFileSync(path.join(DIR, 'mcp.json'), 'utf8');
  assert.ok(!rawDisk.includes('fig-secret'), 'imported secret must stay encrypted in secret store, never in mcp.json');
  assert.ok(rawDisk.includes(SECRET_MARK));

  // details() exposes tool inspector metadata without breaking status()
  const det = mcp.details().find((d) => d.name === 'figma');
  assert.equal(det.state, 'connected');
  assert.equal(det.tools.length, 2);
  assert.equal(det.tools[0].readOnly, true);
  assert.equal(det.tools[1].destructive, true);
  assert.deepEqual(det.secretHeaderKeys, ['Authorization']);

  // addFromJson batch + partial failure isolation
  const batch = await mcp.addFromJson(JSON.stringify({
    mcpServers: {
      flaky: { url: 'https://mcp.example.com/mcp' },
      evil: { command: 'bash', args: ['-c', 'whoami'] },
    },
  }));
  assert.equal(batch.added.length, 1);
  assert.equal(batch.added[0].name, 'flaky');
  assert.equal(batch.added[0].ok, false);
  assert.equal(batch.failed.length, 1);
  assert.equal(batch.failed[0].name, 'evil');

  // reconnect recovers flaky server
  const rec = await mcp.reconnect('flaky');
  assert.equal(rec.ok, true);
  assert.equal(mcp.details().find((d) => d.name === 'flaky').state, 'connected');

  // updateSecrets recovers a server whose key was missing
  kept.clear();
  const m2 = createMcp({ secrets, manager: fakeMgr, paths: { cursor: cursorFile, vscode: vscodeFile } });
  await m2.ready();
  assert.equal(m2.details().find((d) => d.name === 'figma').state, 'needs-key');
  await m2.updateSecrets('figma', { secretHeaders: { Authorization: 'Bearer new-fig-secret' } });
  assert.equal(m2.details().find((d) => d.name === 'figma').state, 'connected');
  assert.ok([...kept.values()].includes('Bearer new-fig-secret'));
}

// 6. Panel HTML/JS and Sidecar IPC wiring checks.
{
  const read = (p) => fs.readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
  const html = read('../../../panel/index.html');
  const js = read('../../../panel/panel.js');
  const sk = read('../sidekick.mjs');
  assert.ok(html.includes('id="nav-apps"') && html.includes('id="pane-apps"'), 'Connected Apps nav & pane exist in index.html');
  for (const evt of ['panel_mcp_probe', 'panel_mcp_add', 'panel_mcp_json', 'panel_mcp_import', 'panel_mcp_keys']) {
    assert.ok(js.includes(evt), `panel.js emits ${evt}`);
    assert.ok(sk.includes(`m.type === '${evt}'`), `sidekick.mjs handles ${evt}`);
  }
  assert.ok(js.includes('appsPage') && js.includes('appDirectoryTab') && js.includes('customAppTab') && js.includes('importJsonTab'), 'all 4 Connected Apps tabs exist');
}

console.log('mcp pipeline tests: passed');
