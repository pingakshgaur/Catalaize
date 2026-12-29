// Tauri host bridge. The shell calls __jarvisPtr(x, y) with the real cursor each frame and
// __jarvisHost(msg) with messages from the sidekick's brain (the gg-agent sidecar).
// The page answers through set_hot (click-through; set_hit_rects on Linux), set_typing (keyboard focus) and sidecar_send.
// A no-op outside Tauri.
(() => {
  const invoke = window.__TAURI__?.core?.invoke;
  if (!invoke) return;
  const send = (msg) => invoke('sidecar_send', { msg }).catch(() => {});
  const typing = (on) => invoke('set_typing', { on }).catch(() => {});
  // Drawings (ink.js) talk to the sidecar (started, waits done, buttons, closed cards) and arm the shell's click watch.
  if (Jarvis.ink) { Jarvis.ink.send = send; Jarvis.ink.invoke = (cmd, args) => invoke(cmd, args).catch(() => {}); }
  // The agents' corner (agent-home.js): Stop, Allow, file tiles and Open folder go to the sidecar.
  if (Jarvis.agentHome) Jarvis.agentHome.send = send;
  window.__jarvisClick = (x, y) => { Jarvis.ink?.click(x, y); const a = getAgent(); if (a && !a.parked) a.reactClick?.(x, y); };
  window.__jarvisInputPulse = (what, x, y) => {
    const a = getAgent();
    if (a?.parked) return;
    Jarvis.wake?.();
    if (what === 'click') a?.reactClick?.(x, y);
    else if (what === 'key') a?.reactType?.();
  };

  window.__jarvisSafe = (s) => Jarvis.setSafe?.(s);
  // macOS: the voice helper can draw the cursor-form sidekick while it just follows the cursor (agent.js nativeStep,
  // voice/buddy.swift). Not available (Windows, helper not running): the page keeps drawing it.
  let buddyOff = /Mac/.test(navigator.platform) ? 0 : Infinity;
  const buddyGone = (ms) => { buddyOff = performance.now() + ms; Jarvis.buddy.onEvent?.({ state: 'gone' }); };
  Jarvis.buddy = {
    onEvent: null,
    available: () => performance.now() > buddyOff,
    show: (msg) => invoke('buddy', { msg: { ...msg, on: true } }).then((ok) => { if (!ok) buddyGone(10000); }, () => buddyGone(60000)),
    hide: () => invoke('buddy', { msg: { on: false } }).catch(() => {}),
  };
  window.__jarvisBuddy = (m) => { Jarvis.wake?.(); Jarvis.buddy.onEvent?.(m); };
  // handsBusy: Jarvis is acting in another app (it may take the real cursor), so clicks always go through.
  let hot = null, cursor = null, handsBusy = false;
  // Linux ("x11" or "wayland", set by the shell): clicks are let through by region instead (below).
  const LINUX = !!window.JARVIS_LINUX;
  const setHot = (h) => { if (!LINUX && h !== hot) { hot = h; invoke('set_hot', { hot: h }).catch(() => { hot = null; }); } };
  window.__jarvisPtr = (x, y, t) => {
    if (!window.Jarvis?.ptr) return;
    cursor = [x, y];
    Jarvis.ink?.ptr(x, y);
    Jarvis.askBar?.ptr(x, y);
    const h = inOrbMenu(x, y) || inOrbRestart(x, y) || inAlch(x, y) || inGhost(x, y) || inCouncil(x, y) || Jarvis.ptr(x, y, t);
    setHot(h && !handsBusy && !Jarvis.game);
  };
  // The shell only sends the cursor when it moves, but what's under a resting cursor can change (an Allow button
  // grows into place there while a reply is spoken): look again a few times a second, or a click on it goes to the
  // app below until the mouse moves. Linux sends its click areas on a timer of its own (below).
  if (!LINUX) setInterval(() => { if (cursor && window.Jarvis?.ptr) setHot((Jarvis.isHot ? Jarvis.isHot(cursor[0], cursor[1]) : Jarvis.ptr(cursor[0], cursor[1])) && !handsBusy && !Jarvis.game); }, 120);
  // macOS: a fullscreen game is in front (fullscreen.rs). It holds the cursor, so every click is its own and the
  // Sidekick stops following the cursor (agent.js).
  window.__jarvisGame = (on) => { if (!window.Jarvis) return; Jarvis.game = !!on; if (on) setHot(false); };

  // Linux: click-through by region. On Wayland the cursor can't be followed over other apps, so instead of flipping
  // the whole window as the cursor comes and goes, the page says which rectangles take clicks (Jarvis, its
  // bubbles, cards and buttons) and the shell makes them the window's input shape. X11 sessions work the same way.
  if (LINUX) {
    let sent = '', sentAt = 0;
    setInterval(() => {
      if (!window.Jarvis?.hitTest) return;
      const rects = [];
      const grown = (r) => rects.push(Math.floor(r[0]) - 8, Math.floor(r[1]) - 8, Math.ceil(r[2]) + 16, Math.ceil(r[3]) + 16);
      for (const r of Jarvis.inkRects?.() ?? []) grown(r);
      const card = Jarvis.panelRect?.();
      if (card) grown(card);
      const bar = Jarvis.askBarRect?.();
      if (bar) grown(bar);
      if (orbRestartRect) grown(orbRestartRect);
      if (orbMenuRect) grown(orbMenuRect);
      if (alchRect) grown(alchRect);
      if (ghostRect) grown(ghostRect);
      if (councilRect) grown(councilRect);
      for (const r of Jarvis.homeRects?.() ?? []) grown(r);
      const capsule = Jarvis.notchTakes?.() ? Jarvis.notchRect?.() : null;
      if (capsule) grown(capsule);
      // Sampled a little past the canvas: hit areas can reach beyond what's drawn.
      const box = Jarvis.hitBox();
      if (box) rects.push(...Jarvis.hitRects(Jarvis.hitTest, [box[0] - 48, box[1] - 48, box[2] + 96, box[3] + 96]));
      const key = rects.join(','), now = performance.now();
      // Sent when it changes, and again every couple of seconds in case the window's shape was reset under it.
      if (key === sent && now - sentAt < 2000) return;
      sent = key; sentAt = now;
      invoke('set_hit_rects', { rects }).catch(() => { sent = ''; });
    }, 120);
  }

  let agent = null;
  const getAgent = () => (agent ??= Jarvis.tiles?.find((t) => t.creature?.agent)?.creature.agent ?? null);

  // ---------- typing: an input bubble, or the field beside the cursor ----------
  // The bubble (API keys, Allow/Decline, the area follow-up): a real (invisible) input collects keys, so paste, IME
  // and key repeat all just work. Type to ask (m.bar) shows its own field beside the cursor instead (ask-bar.js).
  const field = document.createElement('input');
  Object.assign(field.style, { position: 'fixed', left: '0', top: '0', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
  // Its name is its look's (the sidecar's LOOKS).
  const NAMES = { jarvis: 'JARVIS', glayos: 'GlayOS', ultren: 'Ultren', sarah: 'Sarah', adrian: 'Adrian', rita: 'Rita X' };
  field.setAttribute('aria-label', 'Message for Jarvis');
  field.autocomplete = 'off'; field.spellcheck = false;
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(field));
  if (document.body) document.body.appendChild(field);

  let ask = null;
  const bar = Jarvis.askBar;
  const focusField = () => { typing(true); setTimeout(() => (ask?.bar ? bar.focus() : field.focus()), 30); ask?.h.focus(true); };
  // Enter sends and Esc closes, in the bubble's hidden input and in the field (where Shift+Enter adds a line).
  const askKey = (e, text, lines = false) => {
    if (e.key === 'Enter' && !e.isComposing && !(lines && e.shiftKey)) { e.preventDefault(); finishAsk(text); }
    else if (e.key === 'Escape') { e.preventDefault(); finishAsk(null); }
  };
  const finishAsk = (text) => {
    if (!ask) return;
    const { id, h, label } = ask;
    const ask0 = ask;
    ask = null;
    if (label != null) field.setAttribute('aria-label', label);
    field.blur(); field.value = '';
    typing(false);
    h.close();
    if (id) send({ type: 'answer', id, text });
    // A typed request: the capsule comes out now, not when the brain gets round to starting the turn.
    if (id && text && ask0?.bar && notchOn()) N().begin();
  };
  const openAsk = (m) => {
    const a = getAgent();
    if (!a) return;
    if (ask) finishAsk(null);
    if (m.bar && bar && !m.mask && !m.choices) {
      // What it's saying stays up while you type: only what's sent interrupts it.
      ask = { id: m.id, bar: true, h: { close: () => bar.close(), focus() {} }, choices: null, sel: -1, label: null };
      bar.open({
        placeholder: m.prompt || m.placeholder || '', value: m.value || '', label: field.getAttribute('aria-label'), cursor,
        onKey: (e) => askKey(e, bar.value, true), onPress: focusField, onLeft: () => finishAsk(null),
      });
      focusField();
      return;
    }
    endTalk();
    field.value = '';
    field.type = m.mask ? 'password' : 'text';
    // The question goes in the placeholder, so the bubble reads "Paste your API key…" until you type.
    const question = m.prompt || m.placeholder || '';
    // A yes/no: first choice answers 'yes', a 2nd choice cancels (null), >2 choices return the chosen label.
    const choices = Array.isArray(m.choices) && m.choices.length ? m.choices.map(String) : null;
    const pickChoice = (i) => (i === 0 ? 'yes' : choices && choices.length > 2 && i >= 0 && i < choices.length ? choices[i] : null);
    const h = capR() && choices && !m.mask
      ? N().prompt(question, choices, (i) => finishAsk(pickChoice(i)))
      : a.prompt({ placeholder: question, mask: m.mask, onPress: focusField, choices, onChoose: (i) => finishAsk(pickChoice(i)) });
    ask = { id: m.id, h, choices, sel: -1, label: null };
    if (choices) {
      ask.label = field.getAttribute('aria-label');
      const hint = choices.length === 2 ? `Press Y for ${choices[0]} or N for ${choices[1]}.` : `Use Tab or arrow keys and Enter to pick: ${choices.join(', ')}.`;
      field.setAttribute('aria-label', `${question} ${hint}`);
    }
    focusField();
  };
  // The bubble draws the caret where the field has it, so moving back to fix a word shows where typing goes.
  const syncField = () => ask && !ask.bar && !ask.choices && ask.h.set(field.value, field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd);
  field.addEventListener('input', syncField);
  field.addEventListener('select', syncField);
  field.addEventListener('keyup', syncField);
  field.addEventListener('keydown', (e) => {
    if (!ask || ask.bar) return;
    if (ask.choices) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      e.preventDefault();
      const n = ask.choices.length, key = e.key.toLowerCase();
      if (key === 'y') finishAsk('yes');
      else if (key === 'n' || key === 'escape') finishAsk(null);
      else if (key === 'tab' || key === 'arrowright' || key === 'arrowleft') {
        const back = key === 'arrowleft' || (key === 'tab' && e.shiftKey);
        ask.sel = ask.sel < 0 ? (back ? n - 1 : 0) : (ask.sel + (back ? n - 1 : 1)) % n;
        ask.h.select(ask.sel);
      } else if ((key === 'enter' || key === ' ') && ask.sel >= 0) finishAsk(ask.sel === 0 ? 'yes' : ask.choices.length > 2 ? ask.choices[ask.sel] : null);
      return;
    }
    setTimeout(syncField, 0); // arrows, Home and End move the caret without an input event
    askKey(e, field.value);
  });
  field.addEventListener('blur', () => ask?.h.focus(false));

  // ---------- agent events -> body language ----------
  let speech = null, thought = null, nextMood = null, listen = null, heard = null, responding = false;
  // waveTurn: a spoken question whose "thinking" shows as dots beside the cursor (macOS), so the Sidekick
  // shows no thought cloud of its own. research: this turn's answer broke down into points, so it goes on the card.
  let hearing = false; // a voice take is open (the mic is on), so Esc can cancel it
  let waveTurn = false, research = false, heardText = false, spoken = '', fromWeb = false, listenTake = 0;
  // agentish: they asked for an agent, so the agents' corner hatches one instead of the thought cloud.
  let agentish = false;
  // An answer that turns into points (or cites sources) reads better on the card than in a bubble.
  const LISTY = /\n\s*(?:[-*•]|\d+[.)])\s+\S|\n\s*sources?\s*:/i;
  const panel = () => {
    const p = Jarvis.panel;
    if (p && !p.onLink) p.onLink = (url) => send({ type: 'open_link', url });
    return p;
  };
  // The card opens just past the cursor and the Sidekick beside it.
  const near = () => (cursor ? { cursor, buddy: getAgent()?.pos } : null);
  const webStatus = (anim) => (anim.variant === 'fetch' && anim.detail ? `Reading ${anim.detail}` : 'Searching the web');
  const jobs = [];
  let current = null;
  const MOODS = { hype: 'happy', wave: 'happy', upset: 'annoyed', remind: 'concerned', motivate: 'determined' };
  // Notch mode (notch.js): the turn plays in the capsule at the notch instead of beside the cursor.
  const notchOn = () => !!Jarvis.notch?.enabled;
  // One place per setting: in notch mode everything (state and replies) is in the capsule.
  const capR = notchOn;
  const N = () => Jarvis.notch;
  if (Jarvis.notch) Jarvis.notch._busy = () => responding;
  const toolWords = (anim) => {
    if (anim.tool === 'web') return webStatus(anim);
    const w = [anim.label, anim.detail].filter(Boolean).join(' ');
    return w ? w[0].toUpperCase() + w.slice(1) : 'Working';
  };
  const endTalk = () => { speech?.end(); thought?.end(); speech = thought = null; };
  // Auto-listen: a spoken question answered with a question. Once the bubble has typed it out and the voice has said
  // it, and a short pause, the mic opens hands-free. Anything the user does first drops it.
  let autoListen = null;
  const dropAutoListen = () => { if (autoListen) { clearInterval(autoListen.t); autoListen = null; } };
  function waitThenListen(l) {
    dropAutoListen();
    const t0 = Date.now(), me = { quietAt: 0 };
    me.t = setInterval(() => {
      if (autoListen !== me) return;
      if (Date.now() - t0 > 90_000 || ask) return dropAutoListen();
      const done = !getAgent()?.typing() && !sapiSpeaking && !window.speechSynthesis?.speaking && (Jarvis.voiceOut ? Jarvis.voiceOut.finished(l.speech) : true);
      if (!done) { me.quietAt = 0; return; }
      me.quietAt ||= Date.now();
      if (Date.now() - me.quietAt < 400) return;
      dropAutoListen();
      send({ type: 'auto_listen', turn: l.turn });
    }, 100);
    autoListen = me;
  }

  // Wake word: once a reply has been typed out and said, the sidecar may listen for "Hey Jarvis" again.
  let saidWatch = null;
  function reportSaid(rid) {
    clearInterval(saidWatch);
    const t0 = Date.now();
    saidWatch = setInterval(() => {
      const done = !getAgent()?.typing() && !sapiSpeaking && !window.speechSynthesis?.speaking && (Jarvis.voiceOut ? Jarvis.voiceOut.finished(rid) : true);
      if (!done && Date.now() - t0 < 90_000) return;
      clearInterval(saidWatch); saidWatch = null;
      send({ type: 'reply_said' });
    }, 200);
  }

  async function playTools() {
    if (current) return;
    while (jobs.length) {
      // Falling behind (lots of quick parallel calls): skip ones that already finished.
      while (jobs.length > 2 && jobs[0].result !== undefined) jobs.shift();
      const job = jobs.shift(), a = getAgent();
      if (!a) break;
      current = job;
      try {
        job.h = a.tool(job.anim.tool, { variant: job.anim.variant, label: job.anim.label, detail: job.anim.detail, live: true, rect: job.target, rectName: job.targetName });
        if (job.image) job.h.state.image = job.image;
        if (job.result !== undefined) job.h.done(!job.result);
        await job.h.closed;
      } catch (err) {
        console.error('tool animation failed:', err);
      } finally {
        current = null;
      }
    }
    // Every queued tool has finished but the turn is still going: keep a quiet thinking tag up until the next thing.
    if (responding && !notchOn() && !speech && !thought && !listen?.open && !research && !agentish && !Jarvis.ink?.playing) {
      thought = getAgent()?.think('', { stream: true, quiet: true }) ?? null;
    }
  }
  const settle = (id, isError) => {
    const job = current?.id === id ? current : jobs.find((j) => j.id === id);
    if (!job) return;
    job.result = isError;
    job.h?.done(!isError);
  };

  // While a drawing plays, the rest of the answer (its last line, the end of the turn) waits for it, so the reply's
  // bubble doesn't ride along on the drawing cursor. Drawings themselves, and a new request or an error, never wait.
  let deferred = null, deferGen = 0;
  const PASS = new Set(['draw', 'ink_clear', 'ink_stale', 'start', 'error', 'tool_target', 'tool_image', 'list_items']);
  function onAgent(e) {
    if (e.type === 'start' || e.type === 'error') flushDeferred();
    // Notch mode: the words and the end of the turn go to the capsule, never held behind a drawing.
    if (capR() && (e.type === 'text' || e.type === 'done') && !deferred) { agentEvent(e); return; }
    if (deferred && !PASS.has(e.type)) { deferred.push(e); return; }
    if (!PASS.has(e.type) && ['text', 'done', 'emote', 'trail'].includes(e.type) && Jarvis.ink?.playing) {
      deferred = [e];
      const gen = ++deferGen;
      // Never held for good, even if a drawing gets stuck.
      Promise.race([Jarvis.ink.whenIdle(), new Promise((r) => setTimeout(r, 150_000))]).then(() => { if (gen === deferGen) flushDeferred(); });
      return;
    }
    agentEvent(e);
  }
  function flushDeferred() { deferGen++; const q = deferred; deferred = null; for (const e of q ?? []) agentEvent(e); }
  function agentEvent(e) {
    const a = getAgent();
    if (!a) return;
    switch (e.type) {
      case 'start':
        dropAutoListen();
        // A new request: no tool of an earlier one is still running, whatever was missed (a cut-off call). Its tag
        // ends instead of staying up, with this request's tags queued behind it.
        for (const j of [current, ...jobs]) if (j && j.result === undefined) { j.result = false; j.h?.done(true); }
        // Nor is it still working in another app, even if that work's end was missed.
        a.hand?.end();
        responding = true;
        a.working?.(true);
        Jarvis.voiceOut?.warm?.();
        heard = null;
        research = false; fromWeb = false; spoken = '';
        agentish = !!e.agentish;
        if (agentish) {
          const p = a.visible ? [a.pos.x, a.pos.y - a.pos.r - 28] : cursor ? [cursor[0] + 30, cursor[1] + 26] : [innerWidth / 2, innerHeight / 3];
          Jarvis.agentHome?.hatch(p);
        } else if (notchOn()) N().begin();
        else if (!listen?.open && !waveTurn) thought = a.think('', { stream: true });
        break;
      case 'thinking':
        if (notchOn()) { if (!research && !agentish) N().think(e.text); break; }
        if (speech || listen?.open || research || agentish || (waveTurn && !a.visible)) break;
        if (!thought) thought = a.think('', { stream: true, quiet: true });
        thought.append(e.text);
        break;
      case 'text': {
        if (listen?.open) break;
        if (research) {
          if (research === 'looking') { research = 'writing'; panel()?.status('Writing it up'); }
          panel()?.append(e.text);
          break;
        }
        if (capR()) {
          // An answer that turns into points moves to the card, as it does from the bubble.
          if (LISTY.test(spoken + e.text)) {
            const so = (spoken + e.text).replace(/^\s+/, '');
            spoken = ''; research = 'writing';
            N().reset(); N().tool('Writing it up');
            panel()?.open({ status: 'Writing it up', near: near() }).append(so);
            break;
          }
          nextMood = null;
          spoken += e.text;
          N().text(e.text);
          break;
        }
        if (speech && LISTY.test(spoken + e.text)) {
          // Move what's been said so far onto the card and carry on there.
          const so = (spoken + e.text).replace(/^\s+/, '');
          speech.end(); a.hush(); speech = null; spoken = '';
          research = 'writing';
          panel()?.open({ status: 'Writing it up', near: near() }).append(so);
          break;
        }
        let text = e.text;
        if (!speech) {
          // A fresh bubble never starts with the space that joins a follow-up turn.
          text = text.replace(/^\s+/, '');
          if (!text) break;
          // say() morphs an open thought cloud into the speech bubble, so drop the thought handle.
          thought = null;
          speech = a.say('', { stream: true, mood: nextMood });
          nextMood = null;
        }
        speech.append(text);
        spoken += text;
        break;
      }
      case 'tool':
        if (listen?.open) break;
        // Tools with nothing to show (listing commitments) don't interrupt the bubble.
        if (!e.anim) break;
        if (notchOn()) {
          if (e.anim.tool === 'web') { fromWeb = true; if (research) { research = 'looking'; panel()?.status(webStatus(e.anim)); break; } }
          N().tool(toolWords(e.anim));
          break;
        }
        endTalk();
        // The web: just the task tag ("searching the web"), and the answer is said in the bubble. The card is for an
        // answer that breaks down into points (LISTY), not every lookup; one already open this turn says what it checks.
        if (e.anim.tool === 'web') {
          fromWeb = true;
          if (research) { research = 'looking'; panel()?.status(webStatus(e.anim)); break; }
        }
        jobs.push({ id: e.id, anim: e.anim }); playTools();
        break;
      case 'tool_end':
        settle(e.id, e.isError);
        break;
      // A drawing's next segment (beats with their places already on screen), or clearing what's drawn.
      case 'draw':
        endTalk();
        if (notchOn()) N().yieldTo('Showing you');
        Jarvis.ink?.play(e);
        break;
      case 'ink_clear': Jarvis.ink?.clear(e); break;
      case 'ink_stale': Jarvis.ink?.stale(); break;
      // A drawn list's items after the user added or edited one on the card.
      case 'list_items': Jarvis.ink?.listItems?.(e.part, e.items); break;
      case 'tool_target': {
        // The real window being captured, in global screen points → this overlay's coordinates.
        const job = current?.id === e.id ? current : jobs.find((j) => j.id === e.id);
        if (!job || !e.window?.bounds) break;
        const [x, y, w, h] = e.window.bounds, o = Jarvis.origin ?? { x: 0, y: 0 };
        const rect = [x - o.x, y - o.y, x - o.x + w, y - o.y + h];
        job.target = rect; job.targetName = e.window.app;
        job.h?.target(rect, e.window.app);
        break;
      }
      case 'tool_image': {
        // The shot it actually took: the screenshot prints it into its frame and onto the photo it carries back.
        const job = current?.id === e.id ? current : jobs.find((j) => j.id === e.id);
        if (!job || !e.src) break;
        const img = new Image();
        img.onload = () => { job.image = img; if (job.h?.state) job.h.state.image = img; };
        img.src = e.src;
        break;
      }
      // The parts of a "do this, then that" request, ticking off.
      case 'trail': a.cards?.trail(e); break;
      case 'emote':
        nextMood = MOODS[e.action] ?? null;
        if (!capR()) a.act(e.action);
        break;
      case 'done':
        responding = false;
        a.working?.(false);
        if (agentish) { agentish = false; Jarvis.agentHome?.hatchOff(); }
        if (research) panel()?.end(fromWeb ? 'From the web' : 'Answer');
        research = waveTurn = false;
        endTalk();
        if (notchOn()) N().done({ speech: e.speech });
        if (e.listen) waitThenListen(e.listen);
        reportSaid(e.speech);
        break;
      case 'error':
        dropAutoListen();
        responding = false;
        a.working?.(false);
        if (agentish) { agentish = false; Jarvis.agentHome?.hatchOff(); }
        if (research) panel()?.fail(e.message);
        research = waveTurn = false;
        endTalk();
        reportSaid(e.speech);
        for (const j of [current, ...jobs]) if (j && j.result === undefined) settle(j.id, true);
        if (capR()) N().fail(e.message);
        else if (notchOn()) N().close();
        else a.say(e.message, { mood: 'concerned' });
        break;
    }
  }

  // ---------- voice (⌃⌥) ----------
  function onVoice(m) {
    // Windows: the pen trail while the talk keys are held (pen.js).
    if (m.type === 'ink') { Jarvis.pen?.(m); return; }
    const a = getAgent();
    if (!a) return;
    if ((m.type === 'state' && m.state !== 'listening') || m.type === 'final') hearing = false;
    if (m.type === 'state' && m.state === 'listening') {
      hearing = true;
      dropAutoListen();
      if (ask) finishAsk(null);
      endTalk();
      heard = null;
      panel()?.close();
      listenTake++;
      // Notch mode: the capsule listens (the cursor pill is switched off then, voice/wave.swift).
      if (notchOn()) {
        waveTurn = false;
        thought?.end(); thought = null;
        if (a.visible) a.hide();
        N().listen();
        Jarvis.sfx?.play('listen');
        return;
      }
      // macOS: the listening shows as voice bars beside the cursor, so the sidekick steps away until it answers.
      if (m.wave) {
        waveTurn = true;
        thought?.end(); thought = null;
        if (a.visible) a.hide();
        Jarvis.sfx?.play('listen');
        return;
      }
      listen = a.listen({ placeholder: m.mode === 'handsfree' ? 'Listening… tap again to send' : 'Listening…' });
      a.setBanner?.('LISTENING…', 15);
    } else if (m.type === 'partial') { listen?.set(m.text); a?.setBanner?.(m.text || 'LISTENING…', 15); if (notchOn()) N().heard(m.text); }
    else if (m.type === 'level') { listen?.level(m.v); if (notchOn()) N().level(m.v); }
    else if (m.type === 'state' && m.state === 'processing') { listen?.processing(); a?.setBanner?.('THINKING…', 15); }
    else if (m.type === 'final') {
      heardText = true;
      a?.setBanner?.(m.text || 'HEARD', 6);
      if (notchOn()) { N().heard(m.text); N().think(); }
      // Keep what was heard on screen until the agent starts thinking.
      if (listen) { listen.set(m.text).processing(); heard = listen; listen = null; }
      Jarvis.sfx?.play('heard');
    } else if (m.type === 'state' && m.state === 'idle') {
      if (m.cancelled || !heardText) a?.setBanner?.('', 0);
      // Nothing was heard (or it was cancelled): no answer is coming for that talk.
      if (m.cancelled || !heardText) { waveTurn = false; if (notchOn() && !responding) N().close(); }
      // Heard, but no turn ever started (or it never ended): don't leave 'Thinking' up for good.
      // Only for this take: a newer one (talking again within the 20 s) keeps its capsule.
      else if (notchOn()) { const take = listenTake; setTimeout(() => { if (take === listenTake && !responding && Jarvis.notch?.active) N().close(); }, 20000); }
      heardText = false;
      listen?.close(); listen = null;
      if (heard) { const h = heard; setTimeout(() => { if (heard === h) { h.close(); heard = null; } }, 4000); }
    }
  }

  // ---------- Live mode (a Gemini Live call) ----------
  // The call has its own listening bubble, never the voice helper's listening state, so an Allow that's open stays
  // open (in Classic, starting to talk closes it as a no). Her words come through the agent stream, as in Classic.
  // The bubble opens when the call does and again when they speak; between turns her reply stays up.
  // liveOn: a call is open or being made (Esc hangs it up, so Esc is held meanwhile).
  let liveHint = 'Live · Listening…', liveFresh = false, liveOn = false; // fresh: the bubble still says Connecting
  function onLive(m) {
    const a = getAgent();
    if (m.state) liveOn = m.state !== 'closed';
    if (m.turn) { liveFresh = false; if (!notchOn()) { listen?.close(); listen = null; } return; }
    if (m.state === 'closed') { liveFresh = false; listen?.close(); listen = null; if (notchOn() && !responding) N().close(); return; }
    if (m.hint) liveHint = m.hint;
    const open = () => { if (!listen && !ask) { endTalk(); listen = a.listen({ placeholder: liveHint }); } };
    if (m.heard != null) { liveFresh = false; if (notchOn()) N().heard(m.heard); else { open(); listen?.set(m.heard); } return; }
    if (m.state === 'connecting' || (m.state === 'listening' && liveFresh)) {
      liveFresh = m.state === 'connecting';
      if (notchOn()) { N().listen(); return; }
      listen?.close(); listen = null; open();
    } else if (m.state === 'thinking') { if (notchOn()) N().think(); else listen?.processing(); }
  }

  // Moved to the screen the cursor is on: drop the sidekick from its old spot and hold messages until
  // the page has its new size and the cursor's new position, so it appears right beside the cursor.
  let held = null, synthResize = false;
  const flush = (mine) => {
    if (!held || (mine && held !== mine)) return;
    const h = held; held = null;
    clearTimeout(h.t);
    removeEventListener('resize', h.onResize);
    synthResize = true;
    try { dispatchEvent(new Event('resize')); } finally { synthResize = false; } // the screen's scale may differ even when its size doesn't
    for (const m of h.q) window.__jarvisHost(m);
  };
  window.__jarvisMoved = () => {
    dropAutoListen();
    const a = getAgent();
    if (ask) finishAsk(null);
    endTalk(); listen?.close(); listen = null;
    if (a?.visible) a.hide({ instant: true });
    Jarvis.notch?.close();
    if (held) return;
    const mine = { q: [], t: 0, onResize: null };
    mine.onResize = () => { if (!synthResize) requestAnimationFrame(() => requestAnimationFrame(() => flush(mine))); };
    mine.t = setTimeout(() => flush(mine), 150);
    held = mine;
    addEventListener('resize', mine.onResize);
  };

  window.__jarvisHost = (m) => {
    Jarvis.wake?.(); // the frame loop naps while the sidekick is hidden
    if (m.kind === 'speech') { Jarvis.voiceOut?.handle(m); return; } // plays on, even while it changes screens
    if (held) { held.q.push(m); return; }
    if (m.kind === 'notch') { if (Jarvis.notch) { Jarvis.notch.enabled = !!m.on; if (m.style) Jarvis.notch.style = m.style; if (!m.on) Jarvis.notch.close(); } return; }
    if (m.kind === 'sound') { if (Jarvis.sfx) Jarvis.sfx.enabled = m.on; return; }
    if (m.kind === 'size') { for (const t of Jarvis.tiles ?? []) t.creature.setForm?.(m.size); return; }
    if (m.kind === 'look') {
      for (const t of Jarvis.tiles ?? []) t.creature.setLook?.(m.look);
      Jarvis.applyLookTheme?.(m.look);
      field.setAttribute('aria-label', `Message for ${NAMES[m.look] ?? NAMES.jarvis}`);
      if (Jarvis.notch) { Jarvis.notch.name = NAMES[m.look] ?? NAMES.jarvis; Jarvis.notch.look = m.look; }
      return;
    }
    if (m.kind === 'pixel_style') {
      const style = m.style === 'dots' ? 'dots' : 'squares';
      for (const t of Jarvis.tiles ?? []) t.creature.setPixelStyle?.(style);
      if (Jarvis.notch) Jarvis.notch.pixelStyle = style;
      return;
    }
    if (!getAgent()) return;
    if (m.kind === 'agents') {
      // A launch flies out of the visible Jarvis (or from the cursor); the hatch, when there is one, wins.
      const a = getAgent();
      Jarvis.agentHome?.event(m.e, { from: a.visible ? [a.pos.x, a.pos.y] : cursor });
      return;
    }
    if (m.kind === 'hands') {
      // on/off: it is acting in another app. In between: where each step lands (global screen points) and when a
      // step takes the real cursor; the Sidekick hops there in its cursor form instead of chasing the cursor.
      const hand = getAgent().hand;
      if (m.step) {
        const [x, y, w, h] = m.step.bounds, o = Jarvis.origin ?? { x: 0, y: 0 }, px = x + w / 2 - o.x, py = y + h / 2 - o.y;
        // A spot on another display isn't this overlay's to show.
        if (px >= 0 && py >= 0 && px <= innerWidth && py <= innerHeight) { hand?.begin(); hand?.at(px, py); }
      } else if (m.borrow) hand?.begin();
      else { handsBusy = !!m.on; if (handsBusy) setHot(false); else hand?.end(); }
      return;
    }
    if (m.kind === 'rest_timeout') {
      getAgent()?.setRestTimeout?.(m.minutes);
      return;
    }
    if (m.kind === 'rest_spot') {
      getAgent()?.setRestSpot?.(m.spot);
      return;
    }
    if (m.kind === 'roam_mode') {
      getAgent()?.setRoamMode?.(m.mode);
      return;
    }
    if (m.kind === 'orb_actions') {
      if (m.actions) Object.assign(orbActions, m.actions);
      return;
    }
    if (m.kind === 'orb_feedback') {
      getAgent()?.showFeedback?.(m.kindTag || m.text);
      return;
    }
    if (m.kind === 'orb_hud_state') {
      Object.assign(orbHud, m);
      if (orbMenuEl) renderOrbMenu();
      if (m.updateReady) showOrbRestart(m.updateVersion || '');
      else if (m.updateReady === false) hideOrbRestart();
      return;
    }
    if (m.kind === 'wake_config') {
      Object.assign(wakeCfg, {
        on: !!m.on,
        wakeName: String(m.wakeName || 'Jarvis'),
        allNames: Array.isArray(m.allNames) && m.allNames.length ? m.allNames : ['Jarvis'],
        sttMode: m.sttMode === 'webspeech' ? 'webspeech' : 'whisper',
        lang: String(m.lang || 'auto'),
      });
      syncWakeWatcher();
      return;
    }
    if (m.kind === 'orb_update_ready') {
      orbHud.updateReady = !!m.ready;
      orbHud.updateVersion = m.version || '';
      if (m.ready) showOrbRestart(m.version || '');
      else hideOrbRestart();
      if (orbMenuEl) renderOrbMenu();
      return;
    }
    if (m.kind === 'dock') {
      const a = getAgent();
      if (m.where === 'center-bottom' || m.where === 'cursor') { a?.wakeToCenter?.(m.label || 'LISTENING…'); if (m.wave) a?.act?.('wave'); }
      else a?.park?.(m.where === 'top-center' ? 'top-center' : 'bottom-left');
      return;
    }
    if (m.kind === 'local_listen_start') {
      startLocalMic(m.mode || 'whisper', { continuous: m.continuous !== false, lang: m.lang || 'auto' });
      return;
    }
    if (m.kind === 'local_listen_stop') {
      stopLocalMic();
      return;
    }
    if (m.kind === 'sapi_speak') {
      speakBrowserSapi(m.text, m.rate, m.pitch, m.voice, { append: !!m.append, id: m.id });
      return;
    }
    if (m.kind === 'sapi_stop') {
      stopBrowserSapi();
      return;
    }
    if (m.kind === 'greet') { getAgent().act('wave'); return; }
    if (m.kind === 'intro') { if (capR()) N().say(m.text); else getAgent().intro(m.x, m.text); return; }
    if (m.kind === 'esc') { onEsc(); return; }
    if (m.kind === 'summon') {
      // ⌃⌥S toggles; the menu's Show Sidekick only ever shows.
      const a = getAgent();
      if (m.show || !a.visible) { if (a.show({ summoned: true })) a.act('wave'); }
      else {
        // Sent away mid-answer: it stops talking too, like Esc (#108).
        if (responding || isAiSpeaking()) { send({ type: 'menu', id: 'stop', via: 'hide' }); stopAllSpeech(); }
        a.hide();
      }
      return;
    }
    if (m.kind === 'say') { if (!ask || ask.bar) { if (capR()) N().say(m.text); else getAgent().say(m.text, { mood: m.mood ?? null }); } } // the field leaves the bubble free
    else if (m.kind === 'ask') openAsk(m);
    else if (m.kind === 'cancel_ask') { if (ask?.id === m.id) { ask.id = null; finishAsk(null); } }
    else if (m.kind === 'agent') onAgent(m.e);
    else if (m.kind === 'voice') onVoice(m);
    else if (m.kind === 'live') onLive(m);
    else if (m.kind === 'list') Jarvis.ink?.reminders(m);
    else if (m.kind === 'front_window') Jarvis.sidebar?.front(m);
    else if (m.kind === 'doc_scan') handleDocScan(m);
    else if (m.kind === 'convo_listen') scheduleConvoListen(m);
    else if (m.kind === 'convo_state' && !m.active) cancelConvoListen();
    else if (m.kind === 'clipboard_alchemist') showAlchemistPill(m);
    else if (m.kind === 'ghost_pill') showGhostPill(m);
    else if (m.kind === 'ghost_pill_close') hideGhostPill(m.id);
    else if (m.kind === 'council_event') handleCouncilEvent(m);
  };

  // ---------- Esc ----------
  // While it's on screen, Esc stops an answer (and the voice), or sends it away when it's idle. The shell holds a
  // global Esc only meanwhile (other apps don't get Esc while it does), so this overlay says when it's up.
  // A drawing counts while it plays and while its marks are still on the screen (frames, loops: Esc is their only
  // way out once Jarvis has gone). Cards left on screen have their own close button and don't hold Esc. The
  // reminders card does while it shows (it goes by itself in a few seconds).
  // A voice turn counts too: on macOS the sidekick steps away while the mic is on and until the answer shows.
  // So does a Live call, open or being made: Esc hangs it up, the same hang-up as a tap of the talk chord.
  const up = () => !!(liveOn || docScanEl || councilEl || orbMenuEl || ghostEl || getAgent()?.visible || Jarvis.notch?.active || ask || Jarvis.panel?.isOpen || Jarvis.ink?.playing || Jarvis.ink?.loose || Jarvis.ink?.reminding || hearing || waveTurn || isAiSpeaking());
  function onEsc() {
    dropAutoListen();
    cancelConvoListen();
    hideAlchemistPill();
    if (orbMenuEl) { closeOrbMenu(); return; }
    if (ghostEl) { const gid = ghostCurId; hideGhostPill(gid); if (gid) send({ type: 'ghost_decision', id: gid, approved: false }); return; }
    if (councilEl) { hideCouncil(); return; }
    if (docScanEl) { hideDocScan(); send({ type: 'doc_scan_stop' }); return; }
    const a = getAgent();
    if (!a || !up()) return;
    if (ask) { finishAsk(null); return; }
    if (liveOn) { send({ type: 'live_hangup', via: 'esc' }); return; }
    if (hearing) { hearing = false; send({ type: 'listen_cancel' }); return; }
    if (responding || isAiSpeaking()) { send({ type: 'menu', id: 'stop', via: 'esc' }); stopAllSpeech(); return; }
    // A drawing on screen: Esc takes it all away (and the sidecar forgets its parts).
    if (Jarvis.ink?.busy) { Jarvis.ink.clear({ all: true }); send({ type: 'ink_cleared' }); return; }
    if (Jarvis.panel?.isOpen) Jarvis.panel.close();
    endTalk(); listen?.close(); listen = null;
    Jarvis.notch?.close();
    if (a.visible) a.hide();
  }
  let escUp = null;
  setInterval(() => {
    const on = up();
    if (on !== escUp) { escUp = on; invoke('esc_watch', { on }).catch(() => { escUp = null; }); }
  }, 150);

  // ---------- built-in zero-download local mic capture (Offline Whisper Small + Windows Web Speech / SAPI) ----------
  let micRec = null, micGen = 0;
  function encodeWav16k(chunks, srcRate) {
    const total = chunks.reduce((n, c) => n + c.length, 0);
    const merged = new Float32Array(total);
    let off = 0;
    for (const c of chunks) { merged.set(c, off); off += c.length; }
    const ratio = srcRate / 16000;
    const outLen = Math.max(1, Math.floor(merged.length / ratio));
    const buf = new ArrayBuffer(44 + outLen * 2);
    const dv = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); dv.setUint32(4, 36 + outLen * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, 16000, true); dv.setUint32(28, 32000, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    str(36, 'data'); dv.setUint32(40, outLen * 2, true);
    for (let i = 0; i < outLen; i++) {
      const s = Math.max(-1, Math.min(1, merged[Math.min(merged.length - 1, Math.floor(i * ratio))]));
      dv.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  // ---------- Hands-Free Real-Time Wake Word ("Hey Jarvis" / "Hello Sarah" / "Good morning Jarvis") ----------
  const wakeCfg = { on: false, wakeName: 'Jarvis', allNames: ['Jarvis'], sttMode: 'whisper', lang: 'auto' };
  let wakeRec = null, wakeRestartTimer = 0, lastWakeAt = 0, lastSpeechPlayAt = 0;
  let sapiSpeaking = false, sapiPending = 0, sapiVoiceCache = [];
  const refreshSapiVoices = () => { try { sapiVoiceCache = window.speechSynthesis?.getVoices?.() || []; } catch {} };
  refreshSapiVoices();
  try { window.speechSynthesis?.addEventListener?.('voiceschanged', refreshSapiVoices); } catch {}
  const isAiSpeaking = () => !!(Jarvis.voiceOut?.playing?.() || sapiSpeaking || window.speechSynthesis?.speaking);
  const stopBrowserSapi = () => {
    sapiPending = 0;
    sapiSpeaking = false;
    try { window.speechSynthesis?.cancel(); } catch {}
  };
  const stopAllSpeech = () => { Jarvis.voiceOut?.stop?.(); stopBrowserSapi(); };
  const isEchoBlocked = () => {
    const playing = isAiSpeaking();
    if (playing) { lastSpeechPlayAt = Date.now(); return true; }
    return (Date.now() - lastSpeechPlayAt) < 900;
  };
  const BCP47 = { en: 'en-US', hi: 'hi-IN', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', ja: 'ja-JP', ko: 'ko-KR', ar: 'ar-SA', pt: 'pt-BR', zh: 'zh-CN' };
  const resolveSrLang = (code) => {
    const c = String(code || 'auto').toLowerCase().trim();
    if (!c || c === 'auto') return navigator.language || 'en-US';
    if (c.includes('-')) return c;
    return BCP47[c] || 'en-US';
  };
  const WAKE_PHONETICS = {
    jarvis: 'jarvis|jarves|jarvish',
    sarah: 'sarah|sara',
    ultren: 'ultren|ultron',
    adrian: 'adrian',
    glayos: 'glayos|glados',
    'rita x': 'rita(?:\\s*x)?',
    rita: 'rita(?:\\s*x)?',
  };
  function matchWakePhrase(transcript) {
    const raw = String(transcript || '').trim();
    if (!raw) return null;
    const baseName = String(wakeCfg.wakeName || 'Jarvis').toLowerCase().trim();
    const alt = WAKE_PHONETICS[baseName] || baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Match "Hey Jarvis ...", "Hello Jarvis ...", "Good morning Jarvis ...", "Hi Sarah ...", or bare "Jarvis ..."
    const re = new RegExp(`(?:^|\\b)(?:(?:hey|hi|hello|ok(?:ay)?|yo|good\\s+(?:morning|afternoon|evening))\\s+)?(?:${alt})\\b[,:.!?\\s]*(.*)$`, 'i');
    const m = re.exec(raw);
    if (!m) return null;
    return { command: String(m[1] || '').trim() };
  }
  function stopWakeWatcher() {
    clearTimeout(wakeRestartTimer); wakeRestartTimer = 0;
    if (wakeRec) { const r = wakeRec; wakeRec = null; try { r.onend = null; r.stop(); } catch {} }
  }
  function syncWakeWatcher() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR || !wakeCfg.on || micRec) { stopWakeWatcher(); return; }
    if (wakeRec) return;
    const sr = new SR();
    sr.continuous = true;
    sr.interimResults = true;
    sr.lang = resolveSrLang(wakeCfg.lang);
    wakeRec = sr;
    sr.onresult = (ev) => {
      if (micRec || isEchoBlocked()) return;
      let latest = '', isFin = false;
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        latest += ev.results[i][0]?.transcript || '';
        if (ev.results[i].isFinal) isFin = true;
      }
      const hit = matchWakePhrase(latest);
      if (!hit) return;
      const nowMs = Date.now();
      // Same-breath command: wait for isFinal (or >= 4 words after wake word) so the whole command lands cleanly!
      if (hit.command && (isFin || hit.command.split(/\s+/).length >= 4)) {
        if (nowMs - lastWakeAt < 1400) return;
        lastWakeAt = nowMs;
        stopWakeWatcher();
        const a = getAgent();
        if (a?.parked) a.wakeToCenter('ON IT…');
        else if (a && !a.visible) a.show({ summoned: true });
        Jarvis.sfx?.play('listen');
        onVoice({ type: 'final', text: hit.command });
        send({ type: 'local_stt_text', text: hit.command, wake: true });
        wakeRestartTimer = setTimeout(syncWakeWatcher, 1200);
        return;
      }
      if (isFin && !hit.command) {
        if (nowMs - lastWakeAt < 1400) return;
        lastWakeAt = nowMs;
        stopWakeWatcher();
        const a = getAgent();
        if (a?.parked) a.wakeToCenter('LISTENING…');
        else if (a && !a.visible) a.show({ summoned: true });
        Jarvis.sfx?.play('listen');
        // Hands-free single-turn auto-send capture (no second keypress needed!)
        startLocalMic(wakeCfg.sttMode, { continuous: false, autoSend: true, lang: wakeCfg.lang });
      }
    };
    sr.onerror = (ev) => {
      if (wakeRec === sr) wakeRec = null;
      if (wakeCfg.on && !micRec && ev?.error !== 'not-allowed' && ev?.error !== 'service-not-allowed') {
        clearTimeout(wakeRestartTimer);
        wakeRestartTimer = setTimeout(syncWakeWatcher, 900);
      }
    };
    sr.onend = () => {
      if (wakeRec === sr) wakeRec = null;
      if (wakeCfg.on && !micRec) {
        clearTimeout(wakeRestartTimer);
        wakeRestartTimer = setTimeout(syncWakeWatcher, 350);
      }
    };
    try { sr.start(); } catch { wakeRec = null; }
  }

  async function startLocalMic(mode = 'whisper', { continuous = true, autoSend = false, lang = 'auto' } = {}) {
    if (micRec) return;
    const gen = ++micGen;
    stopWakeWatcher();
    const a = getAgent();
    if (a?.parked) a.wakeToCursor();
    else if (a && !a.visible) a.show({ summoned: true });
    onVoice({ type: 'state', state: 'listening', mode: continuous ? 'live' : 'hold' });
    // Option A: Live Streaming Web Speech API (only when explicitly chosen as webspeech).
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (mode === 'webspeech' && SR) {
      let stopped = false, srRestartTimer = 0, srSoftErr = false;
      const launchSr = () => {
        if (stopped || gen !== micGen) return;
        srSoftErr = false;
        const sr = new SR();
        sr.continuous = !!continuous;
        sr.interimResults = true;
        sr.lang = resolveSrLang(lang);
        let finalBuf = '', lastInterimAt = 0;
        sr.onresult = (ev) => {
          if (isEchoBlocked()) return;
          let interim = '', newlyFinal = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const t = ev.results[i][0]?.transcript || '';
            if (ev.results[i].isFinal) { newlyFinal += t; finalBuf += t; }
            else interim += t;
          }
          const livePreview = (newlyFinal || interim).trim();
          if (livePreview) {
            onVoice({ type: 'partial', text: livePreview });
            const nowMs = Date.now();
            if (livePreview.length >= 10 && nowMs - lastInterimAt >= 180) {
              lastInterimAt = nowMs;
              send({ type: 'local_stt_interim', text: livePreview });
            }
          }
          if (continuous && newlyFinal.trim()) {
            const phrase = newlyFinal.trim();
            onVoice({ type: 'final', text: phrase });
            send({ type: 'local_stt_text', text: phrase, streaming: true });
          }
        };
        sr.onend = () => {
          clearTimeout(srRestartTimer); srRestartTimer = 0;
          if (continuous && !stopped && gen === micGen) {
            srRestartTimer = setTimeout(launchSr, srSoftErr ? 240 : 120);
            return;
          }
          const text = finalBuf.trim();
          if (gen === micGen) micRec = null;
          if (!continuous && text) { onVoice({ type: 'final', text }); send({ type: 'local_stt_text', text }); }
          onVoice({ type: 'state', state: 'idle', cancelled: !text && !continuous });
          setTimeout(syncWakeWatcher, 450);
        };
        sr.onerror = (ev) => {
          if (continuous && !stopped && (ev?.error === 'no-speech' || ev?.error === 'aborted')) {
            srSoftErr = true; // onend fires right after and schedules the single restart timer
            return;
          }
          stopped = true;
          clearTimeout(srRestartTimer); srRestartTimer = 0;
          if (gen === micGen) micRec = null;
          onVoice({ type: 'state', state: 'idle', cancelled: true });
          setTimeout(syncWakeWatcher, 650);
        };
        micRec = {
          continuous: !!continuous,
          stop: () => {
            stopped = true;
            clearTimeout(srRestartTimer); srRestartTimer = 0;
            micRec = null;
            try { sr.stop(); } catch {}
            onVoice({ type: 'state', state: 'idle', cancelled: false });
            setTimeout(syncWakeWatcher, 450);
          },
        };
        try { sr.start(); } catch { stopped = true; micRec = null; }
      };
      launchSr();
      if (micRec) return;
    }
    // Option B (Default): Real-time Continuous VAD Streaming into bundled offline sherpa-onnx-whisper-small!
    // Keeps mic open continuously, detects each spoken clause/command with an adaptive noise floor, and flushes
    // it to Whisper after ~480ms of pause (or 5.8s max clause) so the AI acts LIVE side-by-side as you speak!
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (gen !== micGen) {
        try { stream.getTracks().forEach((tr) => tr.stop()); } catch {}
        return;
      }
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const rate = ctx.sampleRate || 48000;
      let phraseChunks = [];
      const preroll = [];
      let noiseFloor = 0.015;
      let inSpeech = false;
      let speechStartAt = 0;
      let lastVoiceAt = 0;
      let stopped = false;

      const flushPhrase = (isStop = false) => {
        if (phraseChunks.length < 2) { phraseChunks = []; inSpeech = false; return; }
        const take = phraseChunks;
        phraseChunks = [];
        inSpeech = false;
        const wav = encodeWav16k(take, rate);
        if (!continuous || isStop) onVoice({ type: 'state', state: 'processing' });
        send({ type: 'local_stt_audio', wav, streaming: !!continuous && !isStop });
      };

      proc.onaudioprocess = (ev) => {
        if (stopped) return;
        const d = ev.inputBuffer.getChannelData(0);
        let sum = 0;
        for (let i = 0; i < d.length; i += 8) sum += d[i] * d[i];
        const rms = Math.sqrt(sum / (d.length / 8));
        const lvl = Math.min(1, rms * 5);
        onVoice({ type: 'level', v: lvl });
        const t = performance.now();
        // Echo-gate while the AI itself is speaking: raise threshold so speaker bleed doesn't self-trigger,
        // while still allowing loud direct user barge-in!
        const aiSpeaking = isAiSpeaking();
        const gate = Math.max(aiSpeaking ? 0.075 : 0.022, noiseFloor * (aiSpeaking ? 3.8 : 2.35));
        const copy = new Float32Array(d);
        if (rms > gate) {
          if (!inSpeech) {
            inSpeech = true;
            speechStartAt = t;
            phraseChunks = preroll.slice();
            if (aiSpeaking) { stopAllSpeech(); send({ type: 'speech_stop' }); } // live barge-in!
          }
          lastVoiceAt = t;
          phraseChunks.push(copy);
          if (continuous && t - speechStartAt >= 5800) {
            // Long continuous monologue: flush chunk live so AI starts acting while you keep talking!
            flushPhrase(false);
          }
        } else {
          // Track ambient room noise floor smoothly while silent
          noiseFloor = noiseFloor * 0.94 + rms * 0.06;
          if (inSpeech) {
            phraseChunks.push(copy);
            if ((continuous || autoSend) && t - lastVoiceAt >= 480) {
              // Ultra-snappy 480ms pause after spoken command -> dispatch immediately!
              flushPhrase(!continuous);
              if (autoSend && !continuous) stopLocalMic();
            }
          } else {
            preroll.push(copy);
            if (preroll.length > 3) preroll.shift();
          }
        }
      };
      src.connect(proc); proc.connect(ctx.destination);
      micRec = {
        continuous: !!continuous,
        stop: () => {
          if (stopped) return;
          stopped = true;
          micRec = null;
          try { proc.disconnect(); src.disconnect(); stream.getTracks().forEach((tr) => tr.stop()); } catch {}
          try { ctx.close(); } catch {}
          if (phraseChunks.length > 1) {
            flushPhrase(true);
          } else {
            onVoice({ type: 'state', state: 'idle', cancelled: !continuous });
          }
        },
      };
    } catch (e) {
      micRec = null;
      onVoice({ type: 'state', state: 'idle', cancelled: true });
      send({ type: 'local_stt_error', error: e?.message || 'Microphone access unavailable' });
    }
  }
  function stopLocalMic() {
    micGen++;
    if (micRec) micRec.stop();
    setTimeout(syncWakeWatcher, 450);
  }
  // ---------- Catalaize v3.2.1: Stay-With-Me Conversational Flow + Live Document Scan HUD ----------
  let convoWaitTimer = 0, convoTimeoutTimer = 0;
  function cancelConvoListen() {
    clearTimeout(convoWaitTimer); convoWaitTimer = 0;
    clearTimeout(convoTimeoutTimer); convoTimeoutTimer = 0;
  }
  function scheduleConvoListen(m) {
    cancelConvoListen();
    const waitStart = Date.now();
    const tryOpen = () => {
      if (micRec || liveOn || getAgent()?.parked) return;
      // Wait smoothly until spoken voice finishes playing so the AI never hears itself
      if (isAiSpeaking() && Date.now() - waitStart < 25_000) {
        convoWaitTimer = setTimeout(tryOpen, 220);
        return;
      }
      const secs = Math.max(6, Math.min(20, Number(m.windowSecs) || 13));
      const a = getAgent();
      if (a && !a.visible) a.show({ summoned: true });
      startLocalMic(m.mode || wakeCfg.sttMode, { continuous: false, autoSend: true, lang: m.lang || wakeCfg.lang });
      convoTimeoutTimer = setTimeout(() => {
        if (micRec && !micRec.continuous) stopLocalMic();
      }, secs * 1000);
    };
    convoWaitTimer = setTimeout(tryOpen, 320);
  }

  let docScanEl = null;
  function hideDocScan() {
    if (docScanEl) { docScanEl.remove(); docScanEl = null; }
  }
  function handleDocScan(m) {
    if (m.phase === 'done' || m.phase === 'stop') { hideDocScan(); return; }
    if (!docScanEl) {
      const box = document.createElement('div');
      box.className = 'doc-scan-box';
      box.innerHTML = '<div class="doc-scan-beam"></div><div class="doc-scan-hud"><span class="doc-scan-dot"></span><span class="doc-scan-txt"></span><span class="doc-scan-esc">ESC</span></div>';
      document.body.appendChild(box);
      docScanEl = box;
      Jarvis.sfx?.play('scan');
    }
    const o = Jarvis.origin ?? { x: 0, y: 0 };
    const b = Array.isArray(m.bounds) && m.bounds.length === 4
      ? [Math.max(8, m.bounds[0] - o.x), Math.max(8, m.bounds[1] - o.y), Math.min(innerWidth - 16, m.bounds[2]), Math.min(innerHeight - 16, m.bounds[3])]
      : [Math.round(innerWidth * 0.14), Math.round(innerHeight * 0.08), Math.round(innerWidth * 0.72), Math.round(innerHeight * 0.78)];
    docScanEl.style.left = `${Math.round(b[0])}px`;
    docScanEl.style.top = `${Math.round(b[1])}px`;
    docScanEl.style.width = `${Math.max(240, Math.round(b[2]))}px`;
    docScanEl.style.height = `${Math.max(180, Math.round(b[3]))}px`;
    const txt = docScanEl.querySelector('.doc-scan-txt');
    if (txt) {
      const pg = m.page && m.totalPages ? `PAGE ${m.page}/${m.totalPages} · ` : '';
      txt.textContent = `${pg}${m.finding || 'Scanning document…'}`;
    }
  }

  // ---------- Catalaize v3.3.0: Clipboard Alchemist, Ghost Hands Pill & Multi-Avatar Council Overlay ----------
  let alchEl = null, alchRect = null, alchTimer = 0;
  function hideAlchemistPill() {
    clearTimeout(alchTimer); alchTimer = 0;
    if (alchEl) { alchEl.remove(); alchEl = null; }
    alchRect = null;
  }
  function showAlchemistPill(m) {
    if (getAgent()?.parked) return;
    hideAlchemistPill();
    const wrap = document.createElement('div');
    wrap.className = 'reflex-pill alch-pill';
    const head = document.createElement('div');
    head.className = 'reflex-head';
    const ico = document.createElement('span');
    ico.className = 'reflex-ico';
    ico.textContent = String(m.icon || '✨');
    const titleEl = document.createElement('strong');
    titleEl.textContent = String(m.title || 'Smart Action');
    head.append(ico, titleEl);
    const closeB = document.createElement('button');
    closeB.type = 'button'; closeB.className = 'orb-restart-x'; closeB.textContent = '×';
    closeB.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); hideAlchemistPill(); });
    head.appendChild(closeB);
    const prev = document.createElement('div');
    prev.className = 'reflex-prev';
    prev.textContent = String(m.preview || '');
    const btns = document.createElement('div');
    btns.className = 'reflex-btns';
    for (const a of (m.actions || []).slice(0, 3)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'reflex-btn'; b.textContent = a.label;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        Jarvis.sfx?.play('menu_pick');
        hideAlchemistPill();
        send({ type: 'alchemist_action', prompt: a.prompt });
      });
      btns.appendChild(b);
    }
    wrap.append(head, prev, btns);
    document.body.appendChild(wrap);
    alchEl = wrap;
    const a = getAgent();
    const pos = a?.pos ?? { x: innerWidth - 180, y: innerHeight - 160, r: 34 };
    const pw = wrap.offsetWidth || 256, ph = wrap.offsetHeight || 86;
    const rx = Math.max(12, Math.min(pos.x - pw / 2, innerWidth - pw - 12));
    const ry = Math.max(12, pos.y - (pos.r || 34) - ph - 16);
    wrap.style.transform = `translate(${Math.round(rx)}px, ${Math.round(ry)}px)`;
    alchRect = [rx, ry, pw, ph];
    alchTimer = setTimeout(hideAlchemistPill, 9000);
  }
  function inAlch(x, y) { return !!(alchRect && x >= alchRect[0] && x <= alchRect[0] + alchRect[2] && y >= alchRect[1] && y <= alchRect[1] + alchRect[3]); }

  let ghostEl = null, ghostRect = null, ghostCurId = '';
  function hideGhostPill(id) {
    if (id && ghostCurId && id !== ghostCurId) return;
    if (ghostEl) { ghostEl.remove(); ghostEl = null; }
    ghostRect = null; ghostCurId = '';
  }
  function showGhostPill(m) {
    hideGhostPill();
    ghostCurId = m.id;
    const wrap = document.createElement('div');
    wrap.className = 'reflex-pill ghost-pill';
    const head = document.createElement('div');
    head.className = 'reflex-head';
    const ico = document.createElement('span');
    ico.className = 'reflex-ico';
    ico.textContent = '👻';
    const titleEl = document.createElement('strong');
    titleEl.textContent = String(m.title || 'Ghost Hands');
    head.append(ico, titleEl);
    const sum = document.createElement('div');
    sum.className = 'reflex-prev';
    sum.textContent = String(m.summary || '');
    const btns = document.createElement('div');
    btns.className = 'reflex-btns';
    const ok = document.createElement('button');
    ok.type = 'button'; ok.className = 'reflex-btn primary'; ok.textContent = m.approveLabel || 'Approve';
    ok.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); Jarvis.sfx?.play('menu_pick'); hideGhostPill(m.id); send({ type: 'ghost_decision', id: m.id, approved: true }); });
    const no = document.createElement('button');
    no.type = 'button'; no.className = 'reflex-btn'; no.textContent = m.cancelLabel || 'Dismiss';
    no.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); Jarvis.sfx?.play('menu_close'); hideGhostPill(m.id); send({ type: 'ghost_decision', id: m.id, approved: false }); });
    btns.append(ok, no);
    wrap.append(head, sum, btns);
    document.body.appendChild(wrap);
    ghostEl = wrap;
    const pw = wrap.offsetWidth || 276, ph = wrap.offsetHeight || 96;
    const rx = Math.max(12, Math.round((innerWidth - pw) / 2));
    const ry = Math.max(12, innerHeight - ph - 110);
    wrap.style.transform = `translate(${rx}px, ${ry}px)`;
    ghostRect = [rx, ry, pw, ph];
    Jarvis.sfx?.play('menu_open');
  }
  function inGhost(x, y) { return !!(ghostRect && x >= ghostRect[0] && x <= ghostRect[0] + ghostRect[2] && y >= ghostRect[1] && y <= ghostRect[1] + ghostRect[3]); }

  let councilEl = null, councilRect = null;
  function hideCouncil() {
    if (councilEl) { councilEl.remove(); councilEl = null; }
    councilRect = null;
  }
  function handleCouncilEvent(m) {
    if (m.phase === 'error') { hideCouncil(); return; }
    if (!councilEl) {
      const box = document.createElement('div');
      box.className = 'council-card';
      document.body.appendChild(box);
      councilEl = box;
    }
    const safeColor = (c) => (/^#[0-9a-fA-F]{3,8}$/.test(String(c || '')) ? String(c) : '#ffd644');
    const head = document.createElement('div');
    head.className = 'council-head';
    const headTitle = document.createElement('strong');
    headTitle.textContent = '⚡ MULTI-AVATAR COUNCIL';
    const topicEl = document.createElement('span');
    topicEl.className = 'council-topic';
    topicEl.textContent = String(m.topic || '');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'orb-restart-x';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); hideCouncil(); });
    head.append(headTitle, topicEl, closeBtn);
    const bodyNodes = [head];
    if (m.phase === 'start') {
      const loading = document.createElement('div');
      loading.className = 'council-loading';
      loading.textContent = 'JARVIS · Ultren · Sarah are debating…';
      bodyNodes.push(loading);
    } else {
      const turnsWrap = document.createElement('div');
      turnsWrap.className = 'council-turns';
      for (const t of (m.turns || [])) {
        const col = safeColor(t.color);
        const turnEl = document.createElement('div');
        turnEl.className = 'council-turn';
        turnEl.style.borderLeftColor = col;
        const who = document.createElement('div');
        who.className = 'council-who';
        who.style.color = col;
        who.append(document.createTextNode(`${String(t.name || '')} `));
        const roleSpan = document.createElement('span');
        roleSpan.textContent = `· ${String(t.role || '')}`;
        who.appendChild(roleSpan);
        const p = document.createElement('p');
        p.textContent = String(t.text || '');
        turnEl.append(who, p);
        turnsWrap.appendChild(turnEl);
      }
      bodyNodes.push(turnsWrap);
      if (m.verdict) {
        const verd = document.createElement('div');
        verd.className = 'council-verdict';
        const vLabel = document.createElement('strong');
        vLabel.textContent = 'VERDICT: ';
        verd.append(vLabel, document.createTextNode(String(m.verdict)));
        bodyNodes.push(verd);
      }
      Jarvis.sfx?.play('menu_open');
    }
    councilEl.replaceChildren(...bodyNodes);
    const cw = councilEl.offsetWidth || 420, ch = councilEl.offsetHeight || 260;
    const cx = Math.max(16, Math.round((innerWidth - cw) / 2));
    const cy = Math.max(20, Math.round((innerHeight - ch) * 0.24));
    councilEl.style.transform = `translate(${cx}px, ${cy}px)`;
    councilRect = [cx, cy, cw, ch];
  }
  function inCouncil(x, y) { return !!(councilRect && x >= councilRect[0] && x <= councilRect[0] + councilRect[2] && y >= councilRect[1] && y <= councilRect[1] + councilRect[3]); }
  function speakBrowserSapi(text, rate = 1, pitch = 1, voiceName = '', { append = false } = {}) {
    try {
      if (!window.speechSynthesis || !text) return;
      if (!append) {
        sapiPending = 0;
        window.speechSynthesis.cancel();
      }
      const u = new SpeechSynthesisUtterance(String(text));
      u.rate = Math.max(0.6, Math.min(1.6, Number(rate) || 1));
      u.pitch = Math.max(0.6, Math.min(1.5, Number(pitch) || 1));
      if (voiceName) {
        const voices = sapiVoiceCache.length ? sapiVoiceCache : (window.speechSynthesis.getVoices() || []);
        const hit = voices.find((v) => v.name.toLowerCase().includes(String(voiceName).toLowerCase()));
        if (hit) u.voice = hit;
      }
      sapiPending++;
      sapiSpeaking = true;
      lastSpeechPlayAt = Date.now();
      const finish = () => {
        sapiPending = Math.max(0, sapiPending - 1);
        if (sapiPending === 0) {
          sapiSpeaking = false;
          lastSpeechPlayAt = Date.now();
        }
      };
      u.onend = finish;
      u.onerror = finish;
      window.speechSynthesis.speak(u);
    } catch { sapiPending = 0; sapiSpeaking = false; }
  }

  // ---------- Orb Mouse Actions & Compact Pixel Icon-Switch Quick Menu ----------
  const orbActions = { rightClick: 'menu', middleClick: 'mute' };
  const orbHud = { parked: false, size: 'default', sfxOn: true, micMuted: false, screenHidden: false, liveVoice: true, updateReady: false, updateVersion: '' };
  let orbMenuEl = null, orbMenuRect = null, orbMenuAnchor = null;
  let orbRestartEl = null, orbRestartRect = null, orbRestartTimer = 0, orbRestartLast = '';

  function positionOrbRestart() {
    if (!orbRestartEl) return;
    const a = getAgent();
    const pos = a?.pos ?? { x: innerWidth / 2, y: innerHeight - 96, r: 34 };
    const pw = orbRestartEl.offsetWidth || 196;
    const ph = orbRestartEl.offsetHeight || 34;
    const rad = Math.max(24, Number(pos.r) || 34);
    const rx = Math.round(Math.max(12, Math.min(pos.x - pw / 2, innerWidth - pw - 12)));
    // Sit right above the hovering orb (or below if orb is pinned at the very top edge).
    const above = pos.y - rad - ph - 14;
    const ry = Math.round(above >= 12 ? above : Math.min(innerHeight - ph - 12, pos.y + rad + 14));
    const key = `${rx},${ry},${pw},${ph}`;
    if (key === orbRestartLast) return;
    orbRestartLast = key;
    orbRestartEl.style.transform = `translate(${rx}px, ${ry}px)`;
    orbRestartRect = [rx, ry, pw, ph];
  }
  function hideOrbRestart() {
    clearInterval(orbRestartTimer); orbRestartTimer = 0; orbRestartLast = '';
    if (orbRestartEl) { orbRestartEl.remove(); orbRestartEl = null; }
    orbRestartRect = null;
  }
  function showOrbRestart(version = '') {
    hideOrbRestart();
    const wrap = document.createElement('div');
    wrap.className = 'orb-restart-pill';
    const verLabel = version ? ` v${String(version).replace(/^v/i, '')}` : '';
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'orb-restart-btn';
    go.textContent = `↻ Restart to Apply${verLabel}`;
    go.title = `Restart Catalaize to apply update${verLabel}`;
    go.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      Jarvis.sfx?.play('menu_pick');
      hideOrbRestart();
      send({ type: 'orb_action', action: 'restart_update' });
    });
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'orb-restart-x';
    dismiss.textContent = '×';
    dismiss.title = 'Hide from orb (you can still restart from Past Updates)';
    dismiss.setAttribute('aria-label', 'Dismiss update button');
    dismiss.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      Jarvis.sfx?.play('menu_close');
      hideOrbRestart();
    });
    wrap.append(go, dismiss);
    document.body.appendChild(wrap);
    orbRestartEl = wrap;
    positionOrbRestart();
    orbRestartTimer = setInterval(positionOrbRestart, 100);
    Jarvis.sfx?.play('menu_open');
  }
  function inOrbRestart(x, y) { return !!(orbRestartRect && x >= orbRestartRect[0] && x <= orbRestartRect[0] + orbRestartRect[2] && y >= orbRestartRect[1] && y <= orbRestartRect[1] + orbRestartRect[3]); }
  const SVG_ICONS = {
    wake: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><circle cx="8" cy="8" r="3.5"/><path d="M7.2 1h1.6v2.4H7.2zm0 11.6h1.6V15H7.2zM1 7.2h2.4v1.6H1zm11.6 0H15v1.6h-2.4zM2.8 3.9l1.1-1.1 1.7 1.7-1.1 1.1zm7.6 7.6l1.1-1.1 1.7 1.7-1.1 1.1zM12.1 2.8l1.1 1.1-1.7 1.7-1.1-1.1zm-7.6 7.6l1.1 1.1-1.7 1.7-1.1-1.1z"/></svg>',
    sleep: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M8 1.5A6.5 6.5 0 1 0 14.5 8 6.5 6.5 0 0 0 8 1.5zm0 1.6a4.9 4.9 0 0 1 4.7 3.6H9.9a2.1 2.1 0 0 0-3.8 0H3.3A4.9 4.9 0 0 1 8 3.1zm0 6.1a1.2 1.2 0 1 1 1.2-1.2A1.2 1.2 0 0 1 8 9.2zm0 3.7a4.9 4.9 0 0 1-4.7-3.6h2.8a2.1 2.1 0 0 0 3.8 0h2.8A4.9 4.9 0 0 1 8 12.9z"/></svg>',
    micOn: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><rect x="6" y="1.5" width="4" height="7" rx="2"/><path d="M3.5 7.5h1.4a3.1 3.1 0 0 0 6.2 0h1.4a4.5 4.5 0 0 1-3.8 4.4V14h2.1v1.3H5.2V14h2.1v-2.1a4.5 4.5 0 0 1-3.8-4.4z"/></svg>',
    micOff: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M2.2 1.2L14.8 13.8l-1 1L11 12a4.5 4.5 0 0 1-2.3.9V14h2.1v1.3H5.2V14h2.1v-1.1A4.5 4.5 0 0 1 3.5 7.5h1.4a3.1 3.1 0 0 0 4.2 2.9L7.6 8.9A2 2 0 0 1 6 7V5.3L1.2 2.2zM6 3.1a2 2 0 0 1 4 0v4.1L6 3.2z"/></svg>',
    sfxOn: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M2 5.5h3l4-3.2v11.4l-4-3.2H2zM11.3 5.2a4.2 4.2 0 0 1 0 5.6l-1.1-1a2.7 2.7 0 0 0 0-3.6zm2.1-2a7 7 0 0 1 0 9.6l-1.1-1a5.5 5.5 0 0 0 0-7.6z"/></svg>',
    sfxOff: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M2 5.5h3l4-3.2v11.4l-4-3.2H2zM10.7 6l1.7 1.7L14.1 6l1 1-1.7 1.7 1.7 1.7-1 1-1.7-1.7-1.7 1.7-1-1 1.7-1.7-1.7-1.7z"/></svg>',
    scrOn: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M8 3.2C4.2 3.2 1.3 6 0.6 8c.7 2 3.6 4.8 7.4 4.8s6.7-2.8 7.4-4.8C14.7 6 11.8 3.2 8 3.2zm0 7.5A2.7 2.7 0 1 1 10.7 8 2.7 2.7 0 0 1 8 10.7zm0-4.1A1.4 1.4 0 1 0 9.4 8 1.4 1.4 0 0 0 8 6.6z"/></svg>',
    scrOff: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M2.2 1.2L14.8 13.8l-1 1-2.1-2.1A8 8 0 0 1 8 12.8C4.2 12.8 1.3 10 .6 8a8.8 8.8 0 0 1 2.7-3.4L1.2 2.2zm5.8 2c3.8 0 6.7 2.8 7.4 4.8a8.6 8.6 0 0 1-1.9 2.7l-1.5-1.5A2.7 2.7 0 0 0 6.8 4L5.6 2.8A8 8 0 0 1 8 3.2z"/></svg>',
    size: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M2 2h4.5v1.6H4.7l2.5 2.5-1.1 1.1-2.5-2.5v1.8H2zm12 12H9.5v-1.6h1.8l-2.5-2.5 1.1-1.1 2.5 2.5V9.5H14z"/></svg>',
  };
  const SIZE_TAG = { small: 'S', default: 'M', large: 'L', cursor: 'CUR' };
  function closeOrbMenu(silent = false) {
    if (orbMenuEl) { orbMenuEl.remove(); orbMenuEl = null; orbMenuRect = null; orbMenuAnchor = null; if (!silent) Jarvis.sfx?.play('menu_close'); }
  }
  function renderOrbMenu() {
    if (!orbMenuEl) return;
    const a = getAgent();
    const parked = typeof orbHud.parked === 'boolean' ? orbHud.parked : !!a?.parked;
    const switches = [
      { id: parked ? 'wake' : 'sleep', icon: parked ? SVG_ICONS.wake : SVG_ICONS.sleep, tag: parked ? 'WAKE' : 'SLEEP', title: parked ? 'Wake Orb to Center' : 'Put to Sleep (Pokeball Shell)', active: !parked, warn: false },
      { id: 'cycle_size', icon: SVG_ICONS.size, tag: SIZE_TAG[orbHud.size] || 'M', title: `Orb Size: ${orbHud.size} (click to cycle S / M / L / Cursor)`, active: true, warn: false },
      { id: 'toggle_mute', icon: orbHud.micMuted ? SVG_ICONS.micOff : SVG_ICONS.micOn, tag: orbHud.micMuted ? 'MUTED' : 'MIC', title: orbHud.micMuted ? 'Unmute Mic & Voice' : 'Mute Mic & Voice', active: !orbHud.micMuted, warn: orbHud.micMuted },
      { id: 'toggle_sfx', icon: orbHud.sfxOn ? SVG_ICONS.sfxOn : SVG_ICONS.sfxOff, tag: orbHud.sfxOn ? 'SFX' : 'SILENT', title: orbHud.sfxOn ? 'Mute Orb SFX' : 'Unmute Orb SFX', active: orbHud.sfxOn, warn: !orbHud.sfxOn },
      { id: 'toggle_screen', icon: orbHud.screenHidden ? SVG_ICONS.scrOff : SVG_ICONS.scrOn, tag: orbHud.screenHidden ? 'HIDDEN' : 'SCREEN', title: orbHud.screenHidden ? 'Show Screen to AI' : 'Hide Screen from AI', active: !orbHud.screenHidden, warn: orbHud.screenHidden },
    ];
    const row = document.createElement('div');
    row.className = 'orb-icons';
    for (const sw of switches) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `orb-ico${sw.active ? ' on' : ''}${sw.warn ? ' off' : ''}`;
      b.title = sw.title;
      b.setAttribute('aria-label', sw.title);
      b.innerHTML = `<span class="orb-svg">${sw.icon}</span><span class="orb-tag">${sw.tag}</span>`;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        Jarvis.sfx?.play('menu_pick');
        // Optimistic immediate flip so cycling icons feels snappy & alive
        if (sw.id === 'toggle_mute') orbHud.micMuted = !orbHud.micMuted;
        else if (sw.id === 'toggle_sfx') { orbHud.sfxOn = !orbHud.sfxOn; if (Jarvis.sfx) Jarvis.sfx.enabled = orbHud.sfxOn; }
        else if (sw.id === 'toggle_screen') orbHud.screenHidden = !orbHud.screenHidden;
        else if (sw.id === 'cycle_size') { const o = ['small', 'default', 'large', 'cursor']; orbHud.size = o[(o.indexOf(orbHud.size) + 1) % o.length]; }
        else if (sw.id === 'sleep' || sw.id === 'wake') { orbHud.parked = sw.id === 'sleep'; closeOrbMenu(true); }
        if (orbMenuEl) renderOrbMenu();
        send({ type: 'orb_action', action: sw.id });
      });
      row.appendChild(b);
    }
    const actions = [
      ...(orbHud.updateReady ? [[`↻ Restart to Apply${orbHud.updateVersion ? ` v${String(orbHud.updateVersion).replace(/^v/i, '')}` : ''}`, 'restart_update', true]] : []),
      [orbHud.liveVoice ? 'Mode: Live Voice  ⇄  Text' : 'Mode: Text Only  ⇄  Voice', 'toggle_mode', false],
      ['Open Dashboard', 'open_dashboard', true],
      ['Open User Profile', 'open_profile', true],
    ];
    const list = document.createElement('div');
    list.className = 'orb-list';
    for (const [label, actId, shouldClose] of actions) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'orb-mi'; b.textContent = label;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        Jarvis.sfx?.play('menu_pick');
        if (actId === 'toggle_mode') orbHud.liveVoice = !orbHud.liveVoice;
        if (shouldClose) closeOrbMenu(true); else renderOrbMenu();
        send({ type: 'orb_action', action: actId });
      });
      list.appendChild(b);
    }
    orbMenuEl.replaceChildren(row, list);
    if (orbMenuAnchor) {
      const mw = orbMenuEl.offsetWidth || 276, mh = orbMenuEl.offsetHeight || 168;
      const mx = Math.max(12, Math.min(orbMenuAnchor[0] + 12, innerWidth - mw - 12));
      const my = Math.max(12, Math.min(orbMenuAnchor[1] - mh / 2, innerHeight - mh - 12));
      orbMenuEl.style.transform = `translate(${Math.round(mx)}px, ${Math.round(my)}px)`;
      orbMenuRect = [mx, my, mw, mh];
    }
  }
  function openOrbMenu(x, y) {
    closeOrbMenu(true);
    const el = document.createElement('div');
    el.className = 'orb-menu';
    document.body.appendChild(el);
    orbMenuEl = el;
    orbMenuAnchor = [x, y];
    renderOrbMenu();
    Jarvis.sfx?.play('menu_open');
  }
  document.addEventListener('pointerdown', (e) => {
    if (orbMenuEl && !orbMenuEl.contains(e.target)) closeOrbMenu();
  }, true);
  const origIsHot = Jarvis.isHot;
  function inOrbMenu(x, y) { return !!(orbMenuRect && x >= orbMenuRect[0] && x <= orbMenuRect[0] + orbMenuRect[2] && y >= orbMenuRect[1] && y <= orbMenuRect[1] + orbMenuRect[3]); }
  Jarvis.isHot = (x, y) => inOrbMenu(x, y) || inOrbRestart(x, y) || inAlch(x, y) || inGhost(x, y) || inCouncil(x, y) || !!(origIsHot ? origIsHot(x, y) : Jarvis.ptr?.(x, y));
  Jarvis.onOrbMouse = (btn, x, y) => {
    if (btn === 'middle') {
      if (orbActions.middleClick === 'sleep') {
        send({ type: 'orb_action', action: getAgent()?.parked ? 'wake' : 'sleep' });
        return;
      }
      if (getAgent()?.parked) return;
      const act = orbActions.middleClick === 'toggle_mode' ? 'toggle_mode' : 'toggle_mute';
      send({ type: 'orb_action', action: act });
    } else if (btn === 'right') {
      if (orbActions.rightClick === 'toggle_mode') send({ type: 'orb_action', action: 'toggle_mode' });
      else if (orbActions.rightClick === 'sleep') send({ type: 'orb_action', action: getAgent()?.parked ? 'wake' : 'sleep' });
      else openOrbMenu(x, y);
    } else if (btn === 'dblclick') {
      send({ type: 'hotkey_talk', toggle: true });
    }
  };

  Jarvis.onOrbState = (parked) => send({ type: 'orb_state', parked: !!parked });

  // Start ACTIVE on screen beside the cursor and tell the brain we're listening.
  // Never vanishes after 5–10s — glides smoothly down to hover OVER the bottom-left taskbar after the user's Rest Timer.
  const ready = () => {
    const a = getAgent();
    if (!a) return setTimeout(ready, 150);
    a.setAuto(true);
    a.show({ summoned: true });
    send({ type: 'ui_ready' });
  };
  ready();
})();
