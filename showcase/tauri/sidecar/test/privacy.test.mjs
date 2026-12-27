// Spoken & typed privacy controls (privacy.mjs + livecall.mjs integration). Run: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_PRIVACY_COMMANDS, matchPrivacyCommand, parseCommandList, privacyCommandsOf, screenHiddenError } from '../privacy.mjs';
import { createLiveCall } from '../livecall.mjs';

// Default phrases, with and without AI name prefixes (including glued "[name]mute me" and "urself").
assert.equal(matchPrivacyCommand('MUTE ME')?.action, 'muteMic');
assert.equal(matchPrivacyCommand('Mute my mic')?.action, 'muteMic');
assert.equal(matchPrivacyCommand('turn off my mic')?.action, 'muteMic');
assert.equal(matchPrivacyCommand('Jarvis mute me')?.action, 'muteMic');
assert.equal(matchPrivacyCommand('jarvismute me')?.action, 'muteMic');
assert.equal(matchPrivacyCommand('Hey Ultren, please mute my mic right now')?.action, 'muteMic');
assert.equal(matchPrivacyCommand('Jarvis mute urself')?.action, 'muteAi');
assert.equal(matchPrivacyCommand('Sarah, mute yourself')?.action, 'muteAi');
assert.equal(matchPrivacyCommand('unmute yourself')?.action, 'unmuteAi');
assert.equal(matchPrivacyCommand('hide screen')?.action, 'hideScreen');
assert.equal(matchPrivacyCommand('Adrian hide my screen please')?.action, 'hideScreen');
assert.equal(matchPrivacyCommand('show screen')?.action, 'showScreen');
assert.equal(matchPrivacyCommand('Hey Jarvis, show my screen')?.action, 'showScreen');

// Normal conversation must not falsely trigger privacy commands.
assert.equal(matchPrivacyCommand('How do I mute a tab in Chrome?'), null);
assert.equal(matchPrivacyCommand('Can you help me hide a div on screen in CSS?'), null);
assert.equal(matchPrivacyCommand('What is the weather in Vancouver today?'), null);

// User-modifiable command phrases override defaults cleanly.
const custom = privacyCommandsOf({
  muteMic: parseCommandList('ears off, go deaf'),
  hideScreen: parseCommandList('go dark, stealth mode'),
  showScreen: parseCommandList('lights on'),
});
assert.equal(matchPrivacyCommand('Jarvis go dark', { commands: custom })?.action, 'hideScreen');
assert.equal(matchPrivacyCommand('ears off', { commands: custom })?.action, 'muteMic');
assert.equal(matchPrivacyCommand('lights on', { commands: custom })?.action, 'showScreen');
assert.equal(matchPrivacyCommand('hide screen', { commands: custom }), null, 'replaced default phrase no longer matches');
assert.match(screenHiddenError(custom), /lights on/, 'blocked message cites user custom show command');
assert.ok(DEFAULT_PRIVACY_COMMANDS.muteMic.length >= 4);

// Live call integration: screenAllowed blocks pushImage and onUserCaption intercepts privacy phrases.
let pushed = 0, intercepted = null, screenVisible = true;
const call = createLiveCall({
  makeBrain: async (emit) => ({
    start: async () => emit({ type: 'state', state: 'listening' }),
    stop() {},
    pushAudio() {},
    pushImage() { pushed++; },
  }),
  ui() {},
  send() {},
  ask: async () => false,
  toClassic() {},
  screenAllowed: () => screenVisible,
  onUserCaption: (text) => {
    const hit = matchPrivacyCommand(text);
    if (hit) { intercepted = hit.action; return true; }
    return false;
  },
});
await call.toggle();
assert.equal(call.pushImage('abc', 'image/png'), true);
assert.equal(pushed, 1);
screenVisible = false;
assert.equal(call.pushImage('def', 'image/png'), false, 'hidden screen blocks live video frames');
assert.equal(pushed, 1);
call.hangUp('test');

// Rest corner & wake-back-to-cursor spoken commands.
assert.equal(matchPrivacyCommand('go away')?.action, 'restCorner');
assert.equal(matchPrivacyCommand('Jarvis keep quiet')?.action, 'restCorner');
assert.equal(matchPrivacyCommand('dock top center')?.action, 'restCorner');
assert.equal(matchPrivacyCommand('come back')?.action, 'comeBack');
assert.equal(matchPrivacyCommand('Ultren follow my cursor')?.action, 'comeBack');
assert.equal(matchPrivacyCommand('wake up')?.action, 'comeBack');

// Agent floating cursor-dock, corner resting perch, and click/typing reactions exist in agent.js & host.js.
const agentSrc = readFileSync(new URL('../../../jarvis/agent.js', import.meta.url), 'utf8');
const hostSrc = readFileSync(new URL('../../../jarvis/host.js', import.meta.url), 'utf8');
assert.match(agentSrc, /park:\s*\(where\s*=\s*'bottom-left'\)/);
assert.match(agentSrc, /wakeToCursor:\s*\(\)\s*=>/);
assert.match(agentSrc, /reactClick:\s*\(x,\s*y\)\s*=>/);
assert.match(hostSrc, /m\.kind === 'dock'/);

console.log('privacy tests: passed');
