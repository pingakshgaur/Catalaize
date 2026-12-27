// Regression test for real-world startup across every saved TTS/config state (especially tts:'kokoro' which
// previously crashed at startup with `TypeError: logLine is not a function`), plus corrupted settings.json and
// malformed stdin exception resilience. Run: node test/boot-configs.test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SIDECAR = process.env.CATALAIZE_SIDECAR || fileURLToPath(new URL('../sidekick.mjs', import.meta.url));

function bootWith(name, settingsRaw) {
  return new Promise((resolve, reject) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `catalaize-boot-${name}-`));
    const dataDir = path.join(dir, 'Jarvis', 'Data');
    fs.mkdirSync(dataDir, { recursive: true });
    if (settingsRaw !== null) fs.writeFileSync(path.join(dataDir, 'settings.json'), settingsRaw, 'utf8');
    const child = spawn(process.execPath, [SIDECAR], {
      env: { ...process.env, HOME: dir, USERPROFILE: dir, JARVIS_DATA_DIR: dataDir, JARVIS_VERSION: '3.1.3' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let err = '', buf = '', gotState = false;
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      fs.rmSync(dir, { recursive: true, force: true });
      reject(new Error(`[${name}] timed out waiting for panel state\nstderr:\n${err.slice(-1500)}`));
    }, 15000);
    child.stderr.on('data', (d) => { err += d; });
    child.stdout.on('data', (d) => {
      buf += d;
      for (const line of buf.split('\n')) {
        if (!line.trim()) continue;
        let msg;
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg.type === 'menu') {
          // Send malformed stdin line + panel_open to verify exception resilience too!
          child.stdin.write('{not valid json\n');
          child.stdin.write(JSON.stringify({ type: 'panel_open' }) + '\n');
        }
        if (msg.type === 'panel' && msg.msg?.kind === 'state' && !gotState) {
          gotState = true;
          clearTimeout(timer);
          const st = msg.msg.state;
          child.stdin.end();
          setTimeout(() => {
            try { child.kill(); } catch {}
            fs.rmSync(dir, { recursive: true, force: true });
            resolve(st);
          }, 120);
        }
      }
      buf = buf.slice(buf.lastIndexOf('\n') + 1);
    });
    child.on('exit', (code) => {
      if (!gotState) {
        clearTimeout(timer);
        fs.rmSync(dir, { recursive: true, force: true });
        reject(new Error(`[${name}] exited early with code ${code}\nstderr:\n${err.slice(-1500)}`));
      }
    });
  });
}

const scenarios = [
  ['fresh', null],
  ['kokoro', JSON.stringify({ tts: 'kokoro', replies: 'voice', look: 'jarvis', onboarded: true, setupVersion: 3 })],
  ['sapi', JSON.stringify({ tts: 'sapi', replies: 'voice', look: 'ultren', onboarded: true, setupVersion: 3 })],
  ['voicestudio', JSON.stringify({ tts: 'voicestudio', replies: 'voice', onboarded: true, setupVersion: 3 })],
  ['corrupt', '{broken json!!!'],
];

for (const [name, raw] of scenarios) {
  const st = await bootWith(name, raw);
  assert.equal(st.version, '3.1.3', `${name}: version matches`);
  assert.ok(st.profile && typeof st.profile.name === 'string', `${name}: profile object present`);
  assert.ok(st.roamMode === 'autonomous' || st.roamMode === 'cursor', `${name}: roamMode present`);
  assert.ok(st.orbActions && st.orbActions.rightClick, `${name}: orbActions present`);
  if (name === 'fresh') assert.equal(st.onboarded, false, 'fresh install opens in onboarding');
}
console.log('boot-configs (fresh, kokoro, sapi, voicestudio, corrupt + malformed stdin) tests: passed');
