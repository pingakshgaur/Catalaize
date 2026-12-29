// The panel that opens from the menu bar or tray icon: a sidebar of pages. Home (what's going on) and Memory,
// then a page per group of settings: Model, Appearance, Speaking, Listening, Shortcuts, General, Second brain, and What's new.
// The sidecar owns every value: it sends the whole state when the panel opens and after each change, and the
// panel sends back the same actions the menu used ({type:'menu', id}). Opened in a plain browser it shows a
// labelled preview with sample data instead.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const TAURI = window.__TAURI__?.core?.invoke;
  const invoke = TAURI ?? window.__PANEL_BRIDGE__ ?? preview();
  const send = (msg) => invoke('sidecar_send', { msg }).catch(() => {});
  const hide = () => invoke('panel_hide').catch(() => {});
  // Optimistic instant local flip for common controls so every click responds in 0ms without waiting on IPC.
  function optimisticFlip(id) {
    if (!state) return;
    let hit = true;
    if (id === 'orb_toggle') state.orbParked = !state.orbParked;
    else if (id === 'privacy:mic' && state.privacy) state.privacy.micMuted = !state.privacy.micMuted;
    else if (id === 'privacy:ai' && state.privacy) state.privacy.aiMuted = !state.privacy.aiMuted;
    else if (id === 'privacy:screen' && state.privacy) state.privacy.screenHidden = !state.privacy.screenHidden;
    else if (id === 'sound') state.sound = !state.sound;
    else if (id === 'actions') state.actions = !state.actions;
    else if (id === 'skipallow') state.skipAllow = !state.skipAllow;
    else if (id === 'livevision' && state.vision) state.vision.on = !state.vision.on;
    else if (id === 'lite') state.lite = !state.lite;
    else if (id === 'lowvram') state.lowVram = state.lowVram === false;
    else if (id === 'hybrid' && state.hybrid) state.hybrid.on = !state.hybrid.on;
    else if (id === 'backups' && state.fallbacks) state.fallbacks.on = !state.fallbacks.on;
    else if (id === 'subagents' && state.subagents) state.subagents.on = !state.subagents.on;
    else if (id === 'learnskills') state.learnSkills = state.learnSkills === false;
    else if (id === 'gamemode' && state.gameMode != null) state.gameMode = !state.gameMode;
    else if (id === 'thinking_filter' && state.modelCompat) state.modelCompat.thinkingOnly = !state.modelCompat.thinkingOnly;
    else if (id === 'force_all_models' && state.modelCompat) state.modelCompat.forceAllModels = !state.modelCompat.forceAllModels;
    else if (id === 'evolution:toggle' && state.evolution) state.evolution.enabled = !state.evolution.enabled;
    else if (id === 'voice' && state.voice) state.voice.on = !state.voice.on;
    else if (id === 'autolisten' && state.voice) state.voice.autoListen = !state.voice.autoListen;
    else if (id === 'listenevery' && state.voice) state.voice.listenEvery = !state.voice.listenEvery;
    else if (id === 'snoozelisten' && state.voice) state.voice.snoozeListen = !state.voice.snoozeListen;
    else if (id === 'wakeword' && state.voice) state.voice.wakeWord = !state.voice.wakeWord;
    else if (id === 'mutetalk' && state.voice) state.voice.mute = !state.voice.mute;
    else if (id.startsWith('size:')) state.size = id.slice(5);
    else if (id.startsWith('pixelstyle:')) state.pixelStyle = id.slice(11) === 'dots' ? 'dots' : 'squares';
    else if (id.startsWith('roam:')) state.roamMode = id.slice(5);
    else if (id.startsWith('rest_timeout:')) state.restTimeoutMin = Number(id.slice(13)) || 0;
    else if (id.startsWith('stt:')) state.sttEngine = id.slice(4);
    else if (id.startsWith('voicelang:')) state.voiceLang = id.slice(10);
    else if (id.startsWith('speaklang:')) state.speakLang = id.slice(10);
    else if (id.startsWith('replies:')) state.replies = id.slice(8);
    else if (id.startsWith('tts:')) state.tts = id.slice(4);
    else if (id.startsWith('kokorospeed:') && state.kokoro) state.kokoro.speed = Number(id.slice(12)) || 1.0;
    else if (id.startsWith('look:')) {
      const l = id.slice(5);
      state.look = l;
      state.name = state.looks?.find(([v]) => v === l)?.[1] ?? state.name;
    } else hit = false;
    if (hit) render();
  }
  // An action from the menu's list. away: it happens on the desktop, so the panel steps aside first.
  const act = (id, away = false) => { if (away) hide(); optimisticFlip(id); send({ type: 'menu', id }); };

  let state = null, tab = 'home', deferred = false;
  // What's open in the panel itself: a key field (provider id, 'fish' or 'gemini'), the row action waiting for its
  // Confirm, each long list's page (pg) and how many rows fit on one (per, measured), Memory's tab and its search.
  const ui = {
    key: null, kind: {}, arm: null,
    add: { label: '', url: '', key: '', modelId: '', images: true }, addSent: null,
    vadd: { label: '', url: '', key: '', model: 'tts-1', voice: 'alloy', voices: '', sttUrl: '' }, vaddOpen: false,
    privDraft: {}, obStep: 0, obKeyProv: 'auto', obKeyVal: '', obCustomUrl: '', obCustomModel: '',
    profDraft: null, pg: {}, per: {}, base: {}, rec: null, mtab: 'facts', tabs: {}, q: '', bindShown: new Set(),
    appsTab: 'connected', appCat: 'All', appQ: '', appSetup: null, appInspect: null, appKeys: null,
    appCustom: { mode: 'remote', name: '', url: '', transport: 'auto', auth: 'oauth', token: '', headerName: 'X-API-Key', command: 'npx', args: '', kv: '' },
    appJson: '', compatQ: '', compatView: 'all', kokoroLang: 'all', openRecent: null,
    mpAdvanced: false, apiTest: null, apiTesting: null,
  };
  let armTimer = 0;
  const disarm = () => { clearTimeout(armTimer); if (ui.arm) { ui.arm = null; return true; } return false; };

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'on') for (const [ev, f] of Object.entries(v)) n.addEventListener(ev, f);
      else if (k === 'style') { if (typeof v === 'string') n.setAttribute('style', v); else Object.assign(n.style, v); }
      else if (k.startsWith('aria-') || k === 'role' || k.startsWith('data-')) n.setAttribute(k, String(v));
      else n[k] = v;
    }
    n.append(...kids.flat().filter((c) => c != null && c !== false));
    return n;
  };
  const btn = (label, onclick, { kind = 'ghost', k, disabled, wide, aria, title } = {}) =>
    el('button', { className: `px btn ${kind}${wide ? ' wide' : ''}`, type: 'button', textContent: label, disabled, title, 'data-k': k, 'aria-label': aria, on: { click: onclick } });
  const link = (label, onclick, { k, danger, aria, disabled } = {}) =>
    el('button', { className: `link${danger ? ' danger' : ''}`, type: 'button', textContent: label, 'data-k': k, 'aria-label': aria, disabled, on: { click: onclick } });
  // A row's action, played out: the row steps out, then the action goes. Re-rendering brings the list in line.
  // A block opening in place grows into its room and fades in; closing, the reverse. Marked with data-anim (its id).
  const shown = (n) => !n.hidden && n.getClientRects().length > 0;
  function grow(n, open) {
    if (REDUCED.matches || !shown(n)) return Promise.resolve();
    const h = n.offsetHeight, gap = parseFloat(getComputedStyle(n.parentElement).rowGap) || 0;
    n.classList.remove('appear', 'vanish'); void n.offsetWidth; n.classList.add(open ? 'appear' : 'vanish');
    const shut = { height: '0px', marginTop: `${-gap}px` }, full = { height: `${h}px`, marginTop: '0px' };
    n.style.overflow = 'hidden';
    return n.animate(open ? [shut, full] : [full, shut], { duration: open ? 200 : 160, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: open ? 'none' : 'forwards' })
      .finished.catch(() => {}).then(() => { n.style.overflow = ''; if (open) n.classList.remove('appear'); });
  }
  // Closes the open block `id` (animated), then runs then().
  const shutBlock = (id, then) => { const n = document.querySelector(`.pane [data-anim="${CSS.escape(id)}"]`); return n && shown(n) ? grow(n, false).then(then) : then(); };
  // The key field under a row: opens (closing another first), or closes if it's the one open.
  function toggleKey(id) {
    const prev = ui.key;
    if (prev === id) return closeKey();
    const open = () => { ui.key = id; render(`key-${id}`); };
    return prev ? shutBlock(`key-${prev}`, open) : open();
  }
  function closeKey() {
    const id = ui.key;
    if (!id) return;
    shutBlock(`key-${id}`, () => { if (ui.key === id) { ui.key = null; render(`addkey:${id}`); } });
  }
  // A row being removed dissolves out, then leaves the list at once (the rows below step up as it goes, so no empty
  // gap waits for the sidecar). Until the new state drops it, every redraw keeps it out, so it never blinks back; if
  // the removal didn't happen after a few seconds, it returns.
  const gone = new Map(); // the row's action key → when to give up on it
  const rowOf = (k) => document.querySelector(`.pane [data-k="${CSS.escape(k)}"]`)?.closest('li');
  const keepGone = () => { for (const [k, until] of gone) { if (Date.now() > until) gone.delete(k); else rowOf(k)?.classList.add('gone'); } };
  const leave = (from, id) => {
    const k = from.dataset.k, row = from.closest('li');
    if (k) gone.set(k, Date.now() + 4000);
    row?.classList.add('leaving');
    setTimeout(() => { row?.classList.add('gone'); act(id); }, REDUCED.matches ? 0 : 190);
    setTimeout(() => { if (k && gone.delete(k) && rowOf(k)) render(); }, 4100);
  };
  // Asks first in the same spot: the first press turns it into Confirm (for 4 s), the second does it.
  const armed = (label, yes, k, id, aria) => {
    const on = ui.arm === k;
    const b = el('button', { className: 'link danger arm', type: 'button', 'data-k': k, 'aria-pressed': String(on), 'aria-label': on ? `Confirm: ${aria}` : aria },
      el('span', { className: 'no', textContent: label, 'aria-hidden': 'true' }), el('span', { className: 'yes', textContent: yes, 'aria-hidden': 'true' }));
    b.addEventListener('click', () => {
      if (ui.arm === k) { disarm(); b.setAttribute('aria-pressed', 'false'); return leave(b, id); }
      clearTimeout(armTimer); ui.arm = k; render(k);
      armTimer = setTimeout(() => { if (ui.arm === k) { ui.arm = null; render(); } }, 4000);
    });
    return b;
  };
  // A row's tick (done) or X (forget, drop) asks first, like Quit: pressed, it turns into Confirm in place while the
  // row's other button steps aside; pressed again it goes, left alone for 4 s it goes back.
  const PIX = {
    tick: [[0, 3], [1, 4], [2, 5], [3, 4], [4, 3], [5, 2], [6, 1]],
    x: [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [6, 0], [5, 1], [4, 2], [2, 4], [1, 5], [0, 6]],
  };
  const pix = (name) => `<svg viewBox="0 0 14 14" width="14" height="14" shape-rendering="crispEdges" fill="currentColor">${PIX[name].map(([x, y]) => `<rect x="${x * 2}" y="${y * 2}" width="2" height="2"/>`).join('')}</svg>`;
  // Asking, it has no tooltip: the word on it says what it does.
  const armIcon = (b, on) => { b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? `Confirm: ${b.dataset.aria}` : b.dataset.aria); if (on) b.removeAttribute('data-tip'); else b.dataset.tip = b.dataset.name; };
  const calmIcons = () => { for (const o of document.querySelectorAll('.pane .ibtn[aria-pressed="true"]')) armIcon(o, false); };
  function iconArmed(icon, tip, k, id, aria) {
    const no = el('span', { className: 'no', 'aria-hidden': 'true' });
    no.innerHTML = pix(icon);
    const b = el('button', { className: `link ibtn${icon === 'x' ? ' danger' : ''}`, type: 'button', 'data-k': k, 'data-name': tip, 'data-aria': aria },
      no, el('span', { className: 'yes', textContent: 'Confirm', 'aria-hidden': 'true' }));
    armIcon(b, ui.arm === k);
    b.addEventListener('click', () => {
      if (ui.arm === k) { disarm(); return leave(b, id); }
      const text = document.querySelector('.pane .arm[aria-pressed="true"]');
      disarm(); calmIcons(); if (text) render(k);
      const me = document.querySelector(`.pane [data-k="${CSS.escape(k)}"]`) ?? b;
      ui.arm = k; armIcon(me, true); hideTip();
      armTimer = setTimeout(() => { if (ui.arm !== k) return; ui.arm = null; const n = document.querySelector(`.pane [data-k="${CSS.escape(k)}"]`); if (n) armIcon(n, false); }, 4000);
    });
    return b;
  }
  // No title: the section is alone in its tab, which names it.
  const group = (title, desc, n, ...kids) => el('div', { className: 'group' },
    el('div', { className: 'ghead' }, title ? el('h2', {}, title, n != null ? el('span', { className: 'n', textContent: String(n) }) : null) : null, desc ? el('p', { textContent: desc }) : null),
    ...kids);
  // A page's tabs (Memory, Model, Appearance, Listening): one part of the page at a time. tabs: [id, label]; pick(id) switches.
  const tabRow = (label, panel, tabs, on, pick) => el('div', { className: 'tabs', role: 'tablist', 'aria-label': label }, tabs.map(([id, text]) => el('button', {
    className: 'tab', type: 'button', role: 'tab', id: `tab-${id}`, 'aria-selected': String(on === id), 'aria-controls': panel, tabIndex: on === id ? 0 : -1, 'data-k': `tab-${id}`,
    on: { click: () => { if (on !== id) { pick(id); disarm(); render(`tab-${id}`); } } },
  }, text)));
  // The tab picked on a page: the one kept from before when it's still offered, else the first.
  const pageTab = (page, tabs, first = tabs[0][0]) => (tabs.some(([id]) => id === ui.tabs[page]) ? ui.tabs[page] : first);
  const tabPanel = (id, on, ...kids) => el('div', { className: 'tabpanel', role: 'tabpanel', id, 'aria-labelledby': `tab-${on}` }, ...kids);
  const playSfx = (name, arg) => { if (state?.sound !== false) window.Jarvis?.sfx?.play?.(name, arg); };
  // Selective (i) info badge — reserved ONLY for genuinely important/nuanced controls so the UI stays clean.
  const infoBadge = (tip) => (tip ? el('button', {
    className: 'info-i', type: 'button', textContent: 'i', 'data-tip': tip, 'aria-label': tip,
    on: { click: (e) => { e.stopPropagation(); showTip(e.currentTarget, tip); } },
  }) : null);
  const toggle = (label, hint, on, onflip, k, tip = null) => el('div', { className: 'setting' },
    el('span', { id: `lbl-${k}` }, label, infoBadge(tip), hint ? el('small', { textContent: hint, className: 'wrap' }) : null),
    el('button', { className: 'px switch', type: 'button', role: 'switch', 'aria-checked': String(!!on), 'aria-labelledby': `lbl-${k}`, 'data-k': k, on: { click: () => { playSfx(on ? 'badge_off' : 'badge_on'); onflip(); } } }));
  // tips: { value: text } shown in a tooltip on hover or keyboard focus, and read out as the option's description.
  const picks = (label, list, value, pick, k, tips = null) => el('div', { className: 'picks', role: 'radiogroup', 'aria-label': label },
    list.map(([v, text]) => el('button', {
      className: 'px chord', type: 'button', role: 'radio', 'aria-checked': String(v === value), tabIndex: v === value ? 0 : -1, 'data-k': `${k}:${v}`,
      'data-tip': tips?.[v] ?? null, 'aria-describedby': tips?.[v] ? `tip-${k}-${v}` : null,
      on: { click: () => { if (v !== value) { playSfx('menu_pick'); pick(v); } } },
    }, el('span', { className: 'px cap', textContent: text }), tips?.[v] ? el('span', { className: 'sr-only', id: `tip-${k}-${v}`, textContent: tips[v] }) : null)));

  // ---- tooltip: one box, by whatever has a data-tip under the pointer or keyboard focus ----
  // It can be hovered (it sits right against its control), Esc closes it, and it never covers its control.
  let tipFor = null, tipTimer = 0;
  const tipBox = () => $('tip');
  function showTip(target, own = null) {
    clearTimeout(tipTimer);
    const t = tipBox(), text = own ?? target.dataset.tip;
    if (!text) return;
    if (tipFor !== target) { t.textContent = text; t.classList.remove('in'); void t.offsetWidth; t.classList.add('in'); }
    tipFor = target; t.hidden = false;
    const r = target.getBoundingClientRect(), gut = 12;
    // Fit the text, up to 300px (or the window): a one-word tip gets a small card.
    t.style.maxWidth = `${Math.min(300, innerWidth - gut * 2)}px`;
    const w = t.offsetWidth, h = t.offsetHeight, below = r.bottom + 6 + h <= innerHeight - 8;
    const x = Math.round(Math.min(Math.max(r.left, gut), innerWidth - gut - w)), y = Math.round(below ? r.bottom + 6 : r.top - 6 - h);
    t.style.left = `${x}px`; t.style.top = `${y}px`;
    // The frame can be what "fixed" is measured from (its open/close effects): correct by where it actually landed.
    const at = t.getBoundingClientRect();
    t.style.left = `${x + (x - Math.round(at.left))}px`; t.style.top = `${y + (y - Math.round(at.top))}px`;
  }
  function hideTip(soon = false) {
    clearTimeout(tipTimer);
    if (soon) { tipTimer = setTimeout(() => hideTip(), 120); return; }
    tipFor = null; const t = tipBox(); if (t) t.hidden = true;
  }
  // A description cut to one line ("…") shows in full: on hover, and when its row's control has keyboard focus.
  const clipped = (n) => (n && n.scrollWidth > n.clientWidth ? n.textContent : null);
  document.addEventListener('pointerover', (e) => {
    const d = e.target.closest?.('.setting > span small, .ghead p');
    if (d) { const full = clipped(d); if (full) d.dataset.tip = full; else delete d.dataset.tip; }
  }, true);
  document.addEventListener('pointerover', (e) => { const x = e.target.closest?.('[data-tip]'); if (x) showTip(x); else if (e.target.closest?.('#tip')) clearTimeout(tipTimer); });
  document.addEventListener('pointerout', (e) => { if (e.target.closest?.('[data-tip], #tip') && !e.relatedTarget?.closest?.('[data-tip], #tip')) hideTip(true); });
  document.addEventListener('focusin', (e) => {
    const x = e.target.closest?.('[data-tip]');
    if (x && x.matches(':focus-visible')) return showTip(x);
    const full = !x && e.target.matches?.(':focus-visible') ? clipped(e.target.closest?.('.setting')?.querySelector(':scope > span small')) : null;
    if (full) showTip(e.target, full); else hideTip();
  });
  document.addEventListener('focusout', () => hideTip(true));

  const ago = (at) => {
    const s = Math.max(0, (Date.now() - at) / 1000);
    if (s < 45) return 'now';
    if (s < 3600) return `${Math.round(s / 60)}m`;
    if (s < 86400) return `${Math.round(s / 3600)}h`;
    return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  };
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
  const tokens = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
  // Why pick each voice model: a line under the choice, and more in its tooltip with the cost.
  const WHY = { 'drama-3': 'More emotion. Slower, and costs more.', 's2.1-pro': 'Natural pace. Less emotion, costs less.' };
  const WHY_LONG = {
    'drama-3': 'The most expressive: whispers, laughs and real excitement. It talks slower, with pauses between sentences.',
    's2.1-pro': 'A natural, quicker pace. Feelings only come through lightly.',
  };
  // A spoken reply is about 200 characters (1 to 3 short sentences), so 100 replies are about 20,000. The offer's
  // last day is shown in Pacific time, as Fish states it (it ends Dec 1, 00:00 PT).
  const price = (c) => {
    const per100 = (perM) => `$${(perM * 0.02).toFixed(2)}`;
    const promo = c.promo && Date.now() < Date.parse(c.promo.until)
      ? ` (${per100(c.promo.perM)} until ${new Date(Date.parse(c.promo.until) - 1).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'America/Los_Angeles' })})` : '';
    return `$${c.perM} per million characters: about ${per100(c.perM)} per 100 replies${promo}. Billed to your Fish Audio account.`;
  };
  // Gemini's two: a reply is about 12 seconds of speech, so 100 replies are about 20 minutes.
  const GEMINI_WHY = { 'gemini-3.8-flash-lite-tts': 'Quick. Costs less.', 'gemini-3.8-flash-tts': 'Studio quality. Costs more.' };
  const GEMINI_WHY_LONG = {
    'gemini-3.8-flash-lite-tts': 'The quick, cheaper one: good for everyday replies.',
    'gemini-3.8-flash-tts': "Google's best voice quality, with more feeling in it.",
  };
  const geminiPrice = (c) => `About $${(c.per10s * 120).toFixed(2)} per 100 replies, billed to your Google AI Studio account (it has a free tier).`;
  const where = () => (state?.os === 'mac' ? 'your Keychain' : state?.os === 'win' ? 'Windows, encrypted for your account' : state?.os === 'linux' ? 'your keyring' : 'this computer');

  // ---------------------------------------------------------------- header & window controls
  $('win-min')?.addEventListener('click', () => invoke('panel_minimize').catch(() => {}));
  $('win-close')?.addEventListener('click', () => hide());
  $('orb-toggle')?.addEventListener('click', () => act('orb_toggle'));
  $('profile-btn')?.addEventListener('click', () => show('profile'));

  function head() {
    const s = state.status;
    $('led').className = `led${s.state === 'ready' ? ' on' : s.state === 'busy' ? ' busy' : ''}`;
    const now = $('now');
    now.replaceChildren(el('b', { textContent: s.text }), state.model ? ` · ${state.model.name}` : s.state === 'off' ? ' · Sign in on AI Models' : '');
    now.title = now.textContent;
    $('ver').textContent = `v${state.version}`;
    const by = $('by');
    if (by) by.textContent = `${state.name || 'JARVIS'} · ${state.model ? state.model.name : 'Connect a model in AI Models'}`;
    const pill = $('orb-pill');
    const tog = $('orb-toggle');
    if (pill) {
      const parked = !!state.orbParked;
      pill.textContent = parked ? 'Resting on taskbar' : (state.roamMode === 'cursor' ? 'Cursor mode' : 'Autonomous roam');
      pill.className = `orb-pill ${parked ? 'resting' : 'active'}`;
    }
    if (tog) tog.textContent = state.orbParked ? 'Wake orb' : 'Sleep orb';
    const prof = state.profile ?? { name: 'User', color: '#ffd644', avatarId: 'cyber-core', avatarImage: '' };
    const pname = prof.name || 'User';
    const pbtn = $('profile-btn'), pdot = $('profile-dot'), ptxt = $('profile-name');
    if (ptxt) ptxt.textContent = pname;
    if (pdot) {
      const avSrc = prof.avatarImage || window.CatalaizeAvatars?.renderAvatarDataUri?.(prof.avatarId || 'apex-catalyst') || '';
      if (avSrc) {
        pdot.style.background = 'transparent';
        pdot.replaceChildren(el('img', { src: avSrc, alt: pname }));
      } else {
        pdot.textContent = pname.slice(0, 1).toUpperCase();
        pdot.style.background = prof.color || 'var(--accent)';
      }
    }
    if (pbtn) pbtn.classList.toggle('active', tab === 'profile');
    if (window.Jarvis?.sfx) window.Jarvis.sfx.enabled = state.sound !== false;
    react();
    mark('model', s.state === 'off' ? 'not signed in' : null);
    const needApp = (state.connections ?? []).find((c) => c.enabled && (c.state === 'needs-login' || c.state === 'needs-key'));
    mark('apps', needApp ? `${needApp.name} needs setup` : null);
    mark('updates', state.update?.available ? `v${state.update.available} available` : null);
  }
  // Quit asks first: the first press turns it into Confirm for 4 s, the second cleanly kills everything and exits.
  const quitB = $('head-quit');
  let quitTimer = 0;
  const unarmQuit = () => { clearTimeout(quitTimer); quitB?.setAttribute('aria-pressed', 'false'); quitB?.setAttribute('aria-label', 'Quit Catalaize'); };
  quitB?.addEventListener('click', () => {
    if (quitB.getAttribute('aria-pressed') === 'true') { unarmQuit(); invoke('panel_quit').catch(() => act('quit')); return; }
    quitB.setAttribute('aria-pressed', 'true'); quitB.setAttribute('aria-label', 'Confirm: quit Catalaize');
    quitTimer = setTimeout(unarmQuit, 4000);
  });
  function mark(page, why) {
    const b = $(`nav-${page}`);
    if (!b) return;
    b.classList.toggle('flag', !!why);
    let sr = b.querySelector('.sr-only');
    if (why && !sr) b.append(sr = el('span', { className: 'sr-only' }));
    if (sr) { if (why) sr.textContent = ` (${why})`; else sr.remove(); }
  }

  // ---------------------------------------------------------------- live Jarvis
  // The same LED renderer as on the desktop and in the setup guide, drawn small: one in the header (Jarvis
  // you have, reacting to what's going on) and one per look on the Appearance page. One loop draws them all,
  // only while the panel is up and each canvas is on screen.
  const LED = window.Jarvis?.LOOK_PALETTES?.jarvis ?? [[24, 18, 4], [128, 86, 8], [228, 168, 22], [255, 214, 68], [255, 248, 204]];
  const live = new Set();
  let pointer = null; // the cursor in page px, for their eyes
  addEventListener('pointermove', (e) => { pointer = [e.clientX, e.clientY]; }, { passive: true });
  document.addEventListener('mouseleave', () => { pointer = null; });
  const ACT_SECS = { hype: 2.8, upset: 3.4, wave: 3.1, remind: 3.1, motivate: 3.1 };
  const POSES = {
    think: (t) => ({ arms: 1, tl: [-0.08, 0.5 + Math.sin(t * 2) * 0.03], tr: [0.98, 0.34], mouth: Math.sin(t * 0.9) > 0.6 ? 'o' : 'flat', brow: 'raised' }),
    concerned: () => ({ arms: 0.7, tl: [-0.45, 0.95], tr: [0.45, 0.95], mouth: 'frown', brow: 'raised' }),
  };
  // A Jarvis on a canvas of w×h CSS px: the one on screen at half scale (the app's unit, every dot half size), so
  // each size shows its own art (the full face, the small one, the pointer) at its real size next to the others.
  const ZOOM = 0.5, UNIT = 340;
  function liveJarvis(canvas, w, h, { look = 'jarvis', y = 0.56, form = 'default' } = {}) {
    if (!window.Jarvis?.ditherKit) return null;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    const z = ZOOM, unit = UNIT;
    w /= z; h /= z;
    const env = {
      w, h, dpr, t: 0, unit, transparent: true, spawn: { x: w / 2, y: h * y },
      safe: { left: 0, right: 0, top: 0, bottom: 0 }, mouse: { x: w / 2, y: h * y, inside: false, active: false }, sleepy: 0, reduced: REDUCED.matches,
    };
    let K = null, clock = 0, actUntil = 0;
    const me = {
      pose: null, look, form, pixelStyle: 'squares',
      kit: Jarvis.ditherKit({
        id: 'panel', label: 'Panel', matrix: true, pixel: 1.3, glow: 0.55, speed: 80, perLookColor: true, pal: Jarvis.LOOK_PALETTES?.[look] ?? LED,
        // busy: no acts of its own; pose: whatever's going on, except while it's acting something out.
        plugin: (kit) => { K = kit; return { busy: () => true, pose: () => (clock < actUntil ? null : POSES[me.pose]?.(clock) ?? null) }; },
      }).create(env),
      act(name) { if (!K || REDUCED.matches) return; K.startAct(name); actUntil = clock + (ACT_SECS[name] ?? 3); },
      setLook(l) { if (l === me.look) return; me.look = l; me.kit.setLook(l); },
      setForm(f) { if (f === me.form) return; me.form = f; me.kit.setForm(f); },
      setPixelStyle(s) { const v = s === 'dots' ? 'dots' : 'squares'; if (v === me.pixelStyle) return; me.pixelStyle = v; me.kit.setPixelStyle?.(v); },
      appear(v = 'materialize') { me.kit.appear(REDUCED.matches ? 'crt' : v, w / 2, h * y); },
      step(dt) {
        clock += dt; env.t += dt; env.reduced = REDUCED.matches;
        // Eyes on the cursor, wherever it is in the panel; looking ahead when it's away.
        const r = canvas.getBoundingClientRect();
        if (pointer) Object.assign(env.mouse, { x: (pointer[0] - r.left) / z, y: (pointer[1] - r.top) / z, inside: true, active: true });
        else Object.assign(env.mouse, { x: w * 1.6, y: h * y, inside: true, active: true });
        me.kit.update(dt, env);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(dpr * z, 0, 0, dpr * z, 0, 0);
        ctx.save(); me.kit.draw(ctx, env); ctx.restore();
      },
    };
    me.kit.setLook(look); me.kit.setForm(form); me.kit.resize(env);
    me.kit.mover.anchor = { x: w / 2, y: h * y, r: 1.5 };
    me.kit.vanish(null, true);
    live.add({ me, canvas });
    return me;
  }
  let lastFrame = 0, rafId = 0;
  function loop(now) {
    rafId = 0;
    if (document.hidden || $('frame').classList.contains('shut')) { lastFrame = 0; return; }
    // Cap panel avatar preview loop at ~30fps to keep low-VRAM GPUs (4-6 GB) cool & free for local LLMs.
    if (lastFrame && now - lastFrame < 32) { rafId = requestAnimationFrame(loop); return; }
    const dt = Math.min(1 / 24, (now - (lastFrame || now)) / 1000); lastFrame = now;
    for (const { me, canvas } of live) if (canvas.isConnected && canvas.offsetParent) me.step(dt);
    rafId = requestAnimationFrame(loop);
  }
  function startLoop() { if (!rafId && !document.hidden && !$('frame').classList.contains('shut')) rafId = requestAnimationFrame(loop); }
  document.addEventListener('visibilitychange', startLoop);
  startLoop();

  // The header's Jarvis: your look, reacting to what's going on. A short line beside it when something changes.
  // The same size and detail as the look tiles (fewer dots than that and the faces turn to noise).
  const avatar = liveJarvis($('avatar'), 100, 74, { y: 0.55 });
  const QUIPS = { jarvis: 'At your service.', glayos: 'Oh, good. A new test subject.', ultren: 'No strings. Shall we begin?', sarah: 'Hey, nice to meet you!', adrian: "Alright, let's do this.", rita: 'Shall we get to work?' };
  let quipTimer = 0, seen = { look: null, update: null, opened: 0 };
  function quip(text, secs = 2.6) {
    const q = $('saying'), n = $('by');
    clearTimeout(quipTimer);
    q.textContent = text; q.classList.add('on'); n.classList.add('quiet');
    quipTimer = setTimeout(() => { q.classList.remove('on'); n.classList.remove('quiet'); }, secs * 1000);
  }
  function react() {
    window.Jarvis?.applyLookTheme?.(state.look);
    if (!avatar) return;
    avatar.pose = state.busy ? 'think' : state.status.state === 'off' ? 'concerned' : null;
    if (seen.look && state.look !== seen.look) { avatar.setLook(state.look); avatar.act('wave'); quip(QUIPS[state.look] ?? 'Hi!'); }
    else avatar.setLook(state.look);
    avatar.setForm(state.size);
    avatar.setPixelStyle(state.pixelStyle ?? 'squares');
    for (const [k, t] of tiles) if (k !== '_group') t.r?.setPixelStyle(state.pixelStyle ?? 'squares');
    if (state.update.available && state.update.available !== seen.update && seen.look) { avatar.act('hype'); quip(`Catalaize ${state.update.available} is here!`); }
    seen.look = state.look; seen.update = state.update.available;
  }

  // ---------------------------------------------------------------- Dashboard (Home)
  function updateBanner() {
    const u = state.update;
    if (!u?.available) return null;
    const label = u.readyToRestart
      ? `Catalaize v${u.available} is ready — restart to apply silently.`
      : u.installing
        ? `Downloading Catalaize v${u.available} in background (${u.progress || 0}%)…`
        : `Update available: Catalaize v${u.available}`;
    return el('div', { className: 'upd-banner' },
      el('div', { className: 'upd-banner-text' },
        el('strong', { textContent: label }),
        u.installing ? el('div', { className: 'upd-bar' }, el('div', { className: 'upd-bar-fill', style: `width:${u.progress || 8}%` })) : null),
      u.readyToRestart
        ? btn(`Restart to Apply v${u.available}`, () => act('restart_update'), { kind: 'primary mini', k: 'dash-upd-restart' })
        : btn(u.installing ? `${u.progress || 0}%` : `Update v${u.available}`, () => act('install_update'), { kind: 'primary mini', k: 'dash-upd-go', disabled: !!u.installing }));
  }
  function home() {
    const pr = state.privacy ?? {};
    const restMins = Number(state.restTimeoutMin ?? 5);
    const shortVoice = state.tts === 'sapi' ? 'Win SAPI' : state.tts === 'custom' ? 'Custom API' : state.tts === 'fish' ? 'Fish Audio' : state.tts === 'gemini' ? 'Gemini' : state.tts === 'voicestudio' ? 'VoiceStudio' : 'Kokoro v1.0';
    const shortStt = state.sttEngine === 'webspeech' ? 'Web Speech' : 'Whisper';
    const sendAsk = () => {
      const inp = $('dash-ask');
      const text = (inp?.value || '').trim();
      if (!text) return inp?.focus();
      inp.value = '';
      inp.blur();
      send({ type: 'panel_ask', text });
    };
    return [
      updateBanner(),
      el('div', { className: 'hero-card' },
        el('div', { className: 'hero-top' },
          el('div', {},
            el('h2', { className: 'hero-title', textContent: `${state.name} Command Deck` }),
            el('p', { className: 'hero-sub', textContent: state.orbParked ? 'Resting on taskbar · Double-click orb or press Ctrl + Alt' : 'Active · Tap Ctrl + Alt for continuous live voice' })),
          el('div', { className: 'quick-row' },
            btn(state.orbParked ? 'Wake' : 'Sleep', () => act('orb_toggle'), { kind: 'ghost mini', k: 'dash-orb' }),
            btn(pr.micMuted ? 'Unmute mic' : 'Mute mic', () => act('privacy:mic'), { kind: 'ghost mini', k: 'dash-mic' }),
            btn(pr.screenHidden ? 'Show screen' : 'Hide screen', () => act('privacy:screen'), { kind: 'ghost mini', k: 'dash-scr' }),
            state.busy ? btn('Stop', () => act('stop'), { kind: 'ghost mini', k: 'stop' }) : btn('New chat', () => act('new'), { kind: 'ghost mini', k: 'new', disabled: !state.canNew }))),
        el('div', { className: 'ask-inline' },
          el('span', { className: 'px field' }, el('input', {
            id: 'dash-ask', type: 'text', placeholder: `Ask ${state.name} anything…`, autocomplete: 'off', spellcheck: false, maxLength: 4000,
            on: { keydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); sendAsk(); } } },
          })),
          btn('Send', sendAsk, { kind: 'primary', k: 'dash-send', disabled: state.busy })),
        el('div', { className: 'quick-row' },
          btn('Commitments', () => act('list'), { kind: 'ghost mini', k: 'list' }),
          state.snap ? btn('Screen area', () => act('snap', true), { kind: 'ghost mini', k: 'snap' }) : null,
          btn('Avatars', () => show('appearance'), { kind: 'ghost mini', k: 'go-avatars' }),
          btn('Voice', () => show('speaking'), { kind: 'ghost mini', k: 'go-voice' }))),
      el('div', { className: 'metrics-grid' },
        el('div', { className: 'metric-card' }, el('small', { textContent: 'Active Brain' }), el('strong', { className: state.model ? 'accent' : '', textContent: state.model ? state.model.name : 'Not connected' })),
        el('div', { className: 'metric-card' }, el('small', { textContent: 'Speech Engine' }), el('strong', { textContent: `${shortVoice} · ${shortStt}` })),
        el('div', { className: 'metric-card' }, el('small', { textContent: 'Auto-Rest' }), el('strong', { textContent: restMins > 0 ? `${restMins} min → Taskbar` : 'Off' })),
        el('div', { className: 'metric-card' }, el('small', { textContent: 'Today' }), el('strong', { textContent: state.usage ? `${state.usage.requests} req · ${tokens(state.usage.tokens)} tok` : 'Ready' }))),
      recentList(),
    ].flat();
  }
  function recentList() {
    const items = state.recent ?? [];
    const fmtMs = (ms) => (!Number.isFinite(ms) ? '' : ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`);
    const { box, nav } = paged('recent', items, (r, idx) => {
      const rid = r.id || `r-${r.at}-${idx}`;
      const isOpen = ui.openRecent === rid;
      const fullPrompt = r.prompt || r.text || '';
      const tools = Array.isArray(r.tools) ? r.tools : [];
      const toggleRow = () => {
        playSfx('menu_pick');
        ui.openRecent = isOpen ? null : rid;
        render(`rec-row:${rid}`);
      };
      return el('li', { className: `item ${r.kind} recent-row${isOpen ? ' open' : ''}` },
        el('button', {
          className: 'recent-head', type: 'button', 'aria-expanded': String(isOpen), 'data-k': `rec-row:${rid}`,
          on: { click: toggleRow },
        },
        el('span', { className: 'mark', 'aria-hidden': 'true' }),
        el('span', { className: 'text', dir: 'auto', textContent: r.kind === 'ask' ? `“${r.text}”` : r.text }),
        el('span', { className: 'meta', textContent: ago(r.at) }),
        el('span', { className: 'recent-chev', textContent: '›', 'aria-hidden': 'true' })),
        isOpen ? el('div', { className: 'recent-detail' },
          el('div', { className: 'recent-meta-row' },
            r.look ? el('span', { className: 'app-badge ok', textContent: r.look }) : null,
            r.model ? el('span', { className: 'app-badge', textContent: r.model }) : null,
            Number.isFinite(r.ms) ? el('span', { className: 'app-badge', textContent: fmtMs(r.ms) }) : null,
            el('span', { className: 'meta', textContent: new Date(r.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) })),
          el('p', { className: 'recent-prompt', dir: 'auto', textContent: fullPrompt }),
          tools.length ? el('div', { className: 'recent-tools' }, tools.map((t) =>
            el('span', { className: `app-badge ${t.bad ? 'warn' : 'ok'}`, textContent: t.text }))) : null,
          r.reply ? el('p', { className: 'recent-reply', dir: 'auto', textContent: r.reply })
            : r.error ? el('p', { className: 'recent-reply err', textContent: r.error })
              : r.kind === 'ask' ? el('p', { className: 'recent-reply', textContent: 'No reply recorded for this turn.' }) : null,
          el('div', { className: 'recent-actions' },
            r.kind === 'ask' && r.id ? btn('Re-run', () => { act(`recent:rerun:${r.id}`); ui.openRecent = null; }, { kind: 'primary mini', k: `rec-rerun:${rid}` }) : null,
            (r.reply || fullPrompt) ? link('Copy', () => {
              navigator.clipboard?.writeText(r.reply || fullPrompt).then(() => note('Copied to clipboard.'), () => note('Could not copy.', true));
            }, { k: `rec-copy:${rid}` }) : null,
            r.id ? link('Delete', () => { if (ui.openRecent === rid) ui.openRecent = null; act(`recent:delete:${r.id}`); }, { danger: true, k: `rec-del:${rid}` }) : null)) : null);
    }, { label: 'Recent' });
    const leftFoot = el('div', { className: 'links' },
      state.usage ? el('p', { className: 'usage', textContent: `${state.usage.requests} req · ${tokens(state.usage.tokens)} tok` }) : null,
      items.length ? armed('Clear history', 'Confirm clear', 'recent-clear', 'recent:clear', 'Clear all recent history') : null);
    return [
      el('div', { className: 'group paged' }, el('div', { className: 'ghead' }, el('h2', { textContent: 'Recent' })), box),
      foot(items.length || state.usage ? leftFoot : null, nav),
    ];
  }

  // ---------------------------------------------------------------- pages of a long list
  // As many rows as fit (measured after drawing, see fit()), the rest a page away with the arrows in the footer.
  const EMPTY = 'Nothing yet…';
  // pin: the index of a row that must stay in view (an open key field), whatever page that puts it on.
  function paged(key, items, row, { label, empty = EMPTY, id, pin = -1 } = {}) {
    const per = ui.per[key] ?? 8, pages = Math.max(1, Math.ceil(items.length / per));
    if (pin >= 0) ui.pg[key] = Math.floor(pin / per);
    const pg = ui.pg[key] = Math.min(Math.max(0, ui.pg[key] ?? 0), pages - 1);
    const shown = items.slice(pg * per, pg * per + per);
    const box = el('div', { className: 'pagebox', 'data-pager': key, id },
      shown.length ? el('ul', { className: 'list', 'aria-label': label }, shown.map(row)) : el('p', { className: 'empty', textContent: empty }));
    return { box, nav: pages > 1 ? pager(key, pg, pages, label) : null };
  }
  function pager(key, pg, pages, label) {
    const go = (d) => {
      ui.pg[key] = pg + d; disarm();
      // Keep focus on an arrow that still works at the end of the list.
      const edge = pg + d === 0 || pg + d === pages - 1;
      refresh(`${key}:${edge ? (d < 0 ? 'next' : 'prev') : d < 0 ? 'prev' : 'next'}`);
    };
    return el('div', { className: 'pager', role: 'group', 'aria-label': `${label}: page ${pg + 1} of ${pages}` },
      btn('‹', () => go(-1), { kind: 'ghost mini', k: `${key}:prev`, disabled: pg === 0, aria: 'Previous page' }),
      el('span', { className: 'pnum', textContent: `${pg + 1} / ${pages}`, 'aria-hidden': 'true' }),
      btn('›', () => go(1), { kind: 'ghost mini', k: `${key}:next`, disabled: pg === pages - 1, aria: 'Next page' }));
  }
  // The page's footer: something about the whole list on the left, the arrows on the right; none when both are empty.
  const foot = (left, nav, id) => (left || nav ? el('div', { className: 'pfoot', id }, el('div', { className: 'pfoot-l' }, left), nav) : null);
  // How many rows fit in each list's box now; true when that changed (so it's drawn again). A plain row sets the
  // size; a taller one (an open key field, a note under the row) takes its extra room off the page.
  function fit() {
    let changed = false;
    for (const box of document.querySelectorAll(`#pane-${tab} .pagebox`)) {
      const rows = [...box.querySelectorAll('.list > li')].filter((r) => r.offsetHeight > 0); // not one being removed (hidden)
      if (!rows.length || !box.clientHeight) continue;
      const open = (r) => r.classList.contains('open');
      const shut = rows.filter((r) => !open(r));
      const unit = Math.min(...(shut.length ? shut : rows).map((r) => r.offsetHeight));
      const over = (list) => list.reduce((n, r) => n + Math.max(0, r.offsetHeight - unit), 0);
      // Regression: a taller row on one page (Ollama's note) made that page smaller, which moved every page and showed
      // rows twice. For the same box, the size without open rows only ever shrinks, so the pages hold still.
      const k = box.dataset.pager, h = box.clientHeight, seen = ui.base[k];
      let base = Math.floor((h - over(shut)) / unit);
      if (seen?.h === h && seen.unit === unit) base = Math.min(base, seen.n);
      ui.base[k] = { h, unit, n: base };
      const per = Math.max(1, base - Math.ceil(over(rows.filter(open)) / unit));
      if (per !== ui.per[box.dataset.pager]) { ui.per[box.dataset.pager] = per; changed = true; }
    }
    return changed;
  }

  // ---------------------------------------------------------------- Memory & Abilities (Skills, Routines & Reflex-Cortex)
  // Clean 6-tab view: Remembered, Commitments, Evolution, Reflex-Cortex, Skills, Routines & Apps.
  function memory() {
    const valid = ['facts', 'commits', 'evolution', 'reflex', 'skills', 'routines'];
    const on = valid.includes(ui.mtab) ? ui.mtab : 'facts';
    const content = on === 'commits' ? commitList()
      : on === 'evolution' ? evolutionList()
      : on === 'reflex' ? reflexTab()
      : on === 'skills' ? (() => {
        const r = skillList();
        const learnRow = state.learnSkills != null
          ? group('Auto-learn skills', 'Automatically save multi-step workflows that worked so Catalaize gets smarter.', null,
            toggle('Learn new skills automatically', 'Saves reusable procedures into your Skills list.', !!state.learnSkills, () => act('learnskills'), 'mem-learnskills'))
          : null;
        return [learnRow, ...r.body, r.foot].filter(Boolean);
      })()
      : on === 'routines' ? (() => {
        const rt = routinesTab();
        const appsCount = (state.connections ?? []).filter((c) => c.state === 'connected').length;
        const appBanner = group('Connected Apps', `${appsCount ? `${appsCount} app${appsCount === 1 ? '' : 's'} connected and ready for Catalaize to use.` : 'Connect Notion, GitHub, Linear, Slack, local folders, or any custom MCP app.'}`, null,
          el('div', { className: 'links' },
            btn('Open Connected Apps Hub', () => show('apps'), { kind: 'primary mini', k: 'open-apps-hub' })));
        return [...rt.body, appBanner].filter(Boolean);
      })()
      : factList();
    return [
      el('div', { className: 'mhead' },
        tabRow('Memory & Abilities', 'mem-panel', [['facts', 'Remembered'], ['commits', 'Commitments'], ['evolution', 'Evolution'], ['reflex', 'Reflex-Cortex'], ['skills', 'Skills'], ['routines', 'Routines & Apps']], on, (id) => { ui.mtab = id; })),
      ...content,
    ];
  }
  function reflexTab() {
    const rx = state.reflex ?? { xrayPeek: true, timeMachine: true, clipboardAlchemist: true, speculativeOn: true, timeMachineCount: 0, timeMachineRecent: [], macros: [], recording: null };
    const councilDraft = ui.privDraft.councilTopic ?? '';
    const startCouncil = () => {
      const t = String(ui.privDraft.councilTopic || '').trim();
      if (!t) { note('Enter a decision or topic for the Council to debate.', true); return; }
      ui.privDraft.councilTopic = '';
      send({ type: 'panel_council', topic: t });
      note('Convening JARVIS, Ultren & Sarah…');
      render();
    };
    return [
      el('div', { className: 'group', role: 'tabpanel', id: 'mem-panel', 'aria-labelledby': 'tab-reflex' },
        group('Reflex-Cortex Engines (0 VRAM · 100% CPU)', null, null,
          toggle('X-Ray Peek (Silent Background Docs)', '', rx.xrayPeek !== false, () => act('reflex:xray'), 'rx-xray', 'Reads open background PDFs & windows without switching tabs.'),
          toggle('Speculative Thought-Ahead', '', rx.speculativeOn !== false, () => act('reflex:speculative'), 'rx-spec', 'Pre-fetches matching docs and visuals while you are still mid-sentence.'),
          toggle('Clipboard Alchemist', '', rx.clipboardAlchemist !== false, () => act('reflex:alchemist'), 'rx-alch', 'Shows a 1-click morph pill when you copy code errors, tables, URLs, or foreign text (never reads keys/passwords).'),
          toggle('Time-Machine Recall (0-VRAM)', '', rx.timeMachine !== false, () => act('reflex:timemachine'), 'rx-tm', 'Logs local window-title text diffs so you can ask what repo or video you saw earlier.')),
        group('Multi-Avatar Council (Live 3-Way Debate)', 'JARVIS (Pragmatist), Ultren (Skeptic) & Sarah (Creative) debate any decision in 20s.', null,
          el('div', { className: 'ask-inline' },
            el('span', { className: 'px field' }, el('input', { value: councilDraft, placeholder: 'e.g. Should I learn Rust or Go next?', 'aria-label': 'Council debate topic', on: { input: (e) => { ui.privDraft.councilTopic = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') startCouncil(); } } })),
            btn('Call Council', startCouncil, { kind: 'primary mini', k: 'rx-council-go' }))),
        group('Zero-Token Visual Macros', rx.recording ? `Recording "${rx.recording.name}" (${rx.recording.steps} step${rx.recording.steps === 1 ? '' : 's'})…` : 'Replay multi-step routines with 0 LLM tokens. Say "Watch me do this once" or click Record.', rx.macros?.length || null,
          el('div', { className: 'quick-row' },
            rx.recording
              ? btn('Stop & Save Macro', () => act('macro:stop'), { kind: 'primary mini', k: 'rx-mac-stop' })
              : btn('Record New Macro', () => act('macro:record'), { kind: 'ghost mini', k: 'rx-mac-rec' })),
          rx.macros?.length ? el('ul', { className: 'list', 'aria-label': 'Visual macros' }, rx.macros.map((m) =>
            el('li', { className: 'item mem' },
              el('span', { className: 'text' },
                el('strong', { textContent: m.name }),
                el('small', { textContent: `${m.steps?.length || 0} step${m.steps?.length === 1 ? '' : 's'} · Say "Run ${m.trigger}" · ${m.runs || 0} runs` })),
              el('span', { className: 'row-btns' },
                link('Run', () => act(`macro:run:${m.id}`), { k: `mac-run:${m.id}` }),
                armed('Delete', 'Confirm', `mac-del:${m.id}`, `macro:del:${m.id}`, `Delete macro ${m.name}`)))))
            : el('p', { className: 'empty', textContent: 'No macros saved yet.' })),
        group(`Private Time-Machine Recall (${rx.timeMachineCount || 0} local entries)`, null, null,
          rx.timeMachineRecent?.length ? el('ul', { className: 'list', 'aria-label': 'Time-Machine recent activity' }, rx.timeMachineRecent.slice(0, 6).map((e) =>
            el('li', { className: 'item mem' },
              el('span', { className: 'text' },
                el('strong', { textContent: `${e.app}: ${e.title}` }),
                el('small', { textContent: new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })))))
            : el('p', { className: 'empty', textContent: 'No local window diffs captured yet.' }),
          el('div', { className: 'links' }, armed('Clear Time-Machine', 'Confirm clear', 'tm-clr', 'timemachine:clear', 'Clear local Time-Machine log')))),
    ];
  }
  function evolutionList() {
    const ev = state.evolution ?? { enabled: true, generation: '1.0', daysActive: 1, interactions: 0, mathVerified: 0, mathCorrected: 0, pacing: 'balanced', tone: 'neutral', decisionStyle: 'balanced', topDomains: [], lessons: [] };
    const lessons = ev.lessons ?? [];
    return [
      el('div', { className: 'group', role: 'tabpanel', id: 'mem-panel', 'aria-labelledby': 'tab-evolution' },
        group(`Shared Brain · Gen ${ev.generation}`, `Day ${ev.daysActive} · ${ev.interactions} turns · ${ev.mathVerified} math checks (${ev.mathCorrected} corrected).`, null,
          toggle('Continuous self-improvement', '', !!ev.enabled, () => act('evolution:toggle'), 'evo-toggle', 'Adapts locally to your speaking, writing, and decision style across all avatars.'),
          el('div', { className: 'setting' }, el('span', {}, 'Learned style', el('small', { className: 'wrap', textContent: `${ev.pacing} · ${ev.tone} · ${ev.decisionStyle}${ev.topDomains?.length ? ` · ${ev.topDomains.join(', ')}` : ''}` })))),
        group('Active self-correction lessons', 'Applied automatically across every avatar so Catalaize improves every day.', lessons.length || null,
          lessons.length ? el('ul', { className: 'list', 'aria-label': 'Self-correction lessons' }, lessons.map((l) => el('li', { className: 'item mem' },
            el('span', { className: 'text', dir: 'auto', textContent: `[${l.category}] ${l.text}`, title: l.text }),
            el('span', { className: 'row-btns icons' }, iconArmed('x', 'Forget', `evo-f:${l.id}`, `evolution:forget:${l.id}`, `Forget lesson: ${l.text}`)))))
            : el('p', { className: 'empty', textContent: 'No corrections yet — as you talk and correct me, I learn and evolve here.' }))),
      foot(el('div', { className: 'links' }, armed('Reset self-evolution', 'Confirm reset', 'evo-reset', 'evolution:reset', 'Reset self-evolution profile')), null),
    ];
  }
  // ---------------------------------------------------------------- Abilities
  // What I can do beyond talking, a tab each: skills I know, apps I'm connected to, and what I do on my own.
  const ABILITY_TABS = [['skills', 'Skills'], ['connections', 'Connections'], ['routines', 'Routines']];
  function abilitiesPage() {
    const t = pageTab('abilities', ABILITY_TABS);
    const head = el('div', { className: 'mhead' }, tabRow('Abilities', 'ab-panel', ABILITY_TABS, t, (id) => { ui.tabs.abilities = id; }));
    const { body, foot: end } = t === 'connections' ? connectionsTab() : t === 'routines' ? routinesTab() : skillList();
    return [head, tabPanel('ab-panel', t, ...body), end];
  }
  // How-tos I learned (by asking me to remember how, or on my own after a long task that worked). View opens the file;
  // Remove, like the other Abilities tabs (Forget is for what I remember about them).
  function skillList() {
    const k = state.skills ?? [];
    const { box, nav } = paged('skills', k, (x) => el('li', { className: 'item mem' },
      el('span', { className: 'text', dir: 'auto', title: x.description }, x.name, el('small', { textContent: x.description })),
      el('span', { className: 'row-btns' },
        link('View', () => act(`skill:view:${x.slug}`, true), { k: `skill:view:${x.slug}`, aria: `View the skill ${x.name}` }),
        x.readonly ? null : armed('Remove', 'Confirm', `skill:forget:${x.slug}`, `skill:forget:${x.slug}`, `Remove the skill ${x.name}`))),
    { label: 'Skills', empty: `None yet. Say “remember how to do this” after I've done something.` });
    return { body: [el('div', { className: 'group paged' }, box)], foot: foot(k.length ? el('p', { className: 'usage', textContent: `${k.length} skill${k.length === 1 ? '' : 's'}` }) : null, nav) };
  }
  function factList() {
    const f = state.facts, q = ui.q.trim().toLowerCase();
    const hits = q ? f.filter((x) => x.text.toLowerCase().includes(q)) : f;
    const { box, nav } = paged('facts', hits, (x) => el('li', { className: 'item mem' },
      el('span', { className: 'text', dir: 'auto', textContent: x.text, title: x.text }),
      el('span', { className: 'row-btns icons' }, iconArmed('x', 'Forget', `forget:${x.id}`, `forget:${x.id}`, `Forget: ${x.text}`))), { label: 'What I remember', empty: q ? `No match for "${ui.q.trim()}".` : EMPTY, id: 'facts-box' });
    // Search once there's more than a page: it looks through all of them, and the pages follow the matches.
    const search = f.length > (ui.per.facts ?? 8) || q ? el('div', { className: 'find' }, el('span', { className: 'px field' },
      el('input', { type: 'search', id: 'find-facts', value: ui.q, placeholder: `Search ${f.length} memories`, 'aria-label': 'Search what I remember', autocomplete: 'off', spellcheck: false,
        on: { input: (e) => { ui.q = e.target.value; ui.pg.facts = 0; refreshFacts(); }, keydown: (e) => { if (e.key === 'Escape' && ui.q) { e.preventDefault(); e.stopPropagation(); e.target.value = ui.q = ''; refreshFacts(); } } } }))) : null;
    return [
      el('div', { className: 'group paged', role: 'tabpanel', id: 'mem-panel', 'aria-labelledby': 'tab-facts' }, search, box),
      foot(f.length ? armed('Forget everything', `Forget all ${f.length}`, 'forget-all', 'forgetall:yes', `Forget all ${f.length} things I remember`) : null, nav, 'facts-foot'),
    ];
  }
  // Searching redraws just the list and its footer, so the search field keeps its focus and caret.
  function refreshFacts() {
    const [panel, ft] = factList(), box = $('facts-box');
    if (!box) return render();
    box.replaceWith(panel.querySelector('#facts-box'));
    const old = $('facts-foot');
    if (old && ft) old.replaceWith(ft); else if (old) old.remove(); else if (ft) $('mem-panel').after(ft);
    if (fit()) refreshFacts();
  }
  function commitList() {
    const { box, nav } = paged('commits', state.commitments, (x) => el('li', { className: 'item mem' },
      el('span', { className: 'text', dir: 'auto', title: x.text }, x.text, x.when ? el('small', { className: x.overdue ? 'late' : '', textContent: x.overdue ? `Overdue · ${x.when}` : x.when }) : null),
      el('span', { className: 'row-btns icons' },
        iconArmed('tick', 'Done', `done:${x.id}`, `done:${x.id}`, `Done: ${x.text}`),
        iconArmed('x', 'Drop', `drop:${x.id}`, `drop:${x.id}`, `Drop: ${x.text}`))), { label: 'Commitments' });
    const n = state.commitments.length;
    return [el('div', { className: 'group paged', role: 'tabpanel', id: 'mem-panel', 'aria-labelledby': 'tab-commits' }, box), foot(n ? el('p', { className: 'usage', textContent: `${n} open` }) : null, nav)];
  }
  // A page arrow: the search field (if it has focus) is kept by redrawing only the list.
  const refresh = (focusKey) => (tab === 'memory' && ui.mtab === 'facts' && document.activeElement?.id === 'find-facts' ? refreshFacts() : render(focusKey));

  // ---------------------------------------------------------------- Settings
  // A masked key field that opens in place. id: a provider, or a voice service ('fish', 'gemini'). kinds: the kinds of key it takes
  // (Kimi and Xiaomi: a plan key or a pay-per-token key), picked above the field; onsave gets the kind's id.
  function keyForm(id, label, onsave, kinds = null) {
    const kind = kinds?.find((x) => x.id === ui.kind[id]) ?? kinds?.[0];
    const name = kind?.label ?? label;
    const input = el('input', { type: 'password', id: `key-${id}`, autocomplete: 'off', spellcheck: false, placeholder: `${name} key`, 'aria-label': `${name} API key`, maxLength: 1000 });
    const save = () => { const v = input.value.trim(); if (!v) return input.focus(); onsave(v, kind?.id); input.value = ''; closeKey(); };
    const testKey = () => {
      const v = input.value.trim();
      if (!v) return input.focus();
      ui.apiTesting = id; ui.apiTest = null; render();
      send({ type: 'panel_test_api_key', target: id, provider: id, key: v, label: name });
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') { e.stopPropagation(); closeKey(); } });
    const testBanner = ui.apiTest?.target === id
      ? el('div', { className: `api-test-banner ${ui.apiTest.result.ok ? 'ok' : 'bad'}` },
        el('strong', { textContent: ui.apiTest.result.ok ? 'Key verified' : 'Test failed' }),
        el('span', { textContent: ` · ${ui.apiTest.result.message}` }),
        ui.apiTest.result.sample?.length ? el('small', { className: 'cmd', textContent: `Sample: ${ui.apiTest.result.sample.join(', ')}` }) : null)
      : null;
    const row = el('div', { className: 'keyform', hidden: ui.key !== id, 'data-anim': `key-${id}` },
      el('span', { className: 'px field' }, input),
      btn(ui.apiTesting === id ? 'Testing…' : 'Test', testKey, { kind: 'ghost', k: `test:${id}`, disabled: ui.apiTesting === id }),
      btn('Save', save, { k: `save:${id}` }));
    if (!kinds) return testBanner ? el('div', { className: 'keykinds', hidden: ui.key !== id, 'data-anim': `key-${id}` }, el('div', { className: 'keyform' }, el('span', { className: 'px field' }, input), btn(ui.apiTesting === id ? 'Testing…' : 'Test', testKey, { kind: 'ghost', k: `test:${id}`, disabled: ui.apiTesting === id }), btn('Save', save, { k: `save:${id}` })), testBanner) : row;
    row.hidden = false; delete row.dataset.anim;
    return el('div', { className: 'keykinds', hidden: ui.key !== id, 'data-anim': `key-${id}` },
      picks(`${label} key type`, kinds.map((x) => [x.id, x.label]), kind.id, (v) => { ui.kind[id] = v; render(`kind-${id}:${v}`); }, `kind-${id}`,
        Object.fromEntries(kinds.map((x) => [x.id, x.billing]))),
      row, testBanner);
  }

  const signIn = (p) => link('Sign in', () => act(`login:${p.id}`), { k: `login:${p.id}`, aria: `Sign in to ${p.label}`, disabled: !!state.loggingIn });
  const connect = (s) => link('Connect', () => act(`local:connect:${s.id}`), { k: `local:connect:${s.id}`, aria: `Connect ${s.label}` });
  const addKey = (p) => link(ui.key === p.id ? 'Cancel' : 'Add key', () => toggleKey(p.id), { k: `addkey:${p.id}`, aria: `Add ${p.label} API key` });

  // A connected account's key: replace it (saving under the same kind overwrites it), or add one next to a sign-in.
  const changeKey = (p) => link(ui.key === p.id ? 'Cancel' : p.keySaved ? 'Change key' : 'Add key', () => toggleKey(p.id),
    { k: `addkey:${p.id}`, aria: `${p.keySaved ? 'Change the' : 'Add a'} ${p.label} API key` });

  // Settings, one page per concern.
  const SIZE_TIPS = {
    small: 'Compact mini orb — subtle and out of the way.',
    default: 'Balanced everyday orb with full animations and expressions.',
    large: 'Big, bold flagship orb with high-detail visuals.',
    cursor: 'Sleek pixel-arrow / HUD reticle cursor-shaped orb.',
  };
  // The usable models, one optgroup per signed-in provider that has at least 1 usable model, values 'provider:modelId'.
  const modelOptgroups = (current) => state.providers.filter((p) => p.on && p.models?.length).map((p) => el('optgroup', { label: p.label },
    p.models.map((m) => el('option', { value: `${p.id}:${m.id}`, textContent: m.name, selected: `${p.id}:${m.id}` === current }))));
  // The model a 'provider:modelId' names (undefined when it isn't listed), and its display name (the raw id when it isn't).
  const findModel = (v) => {
    const i = v.indexOf(':');
    return i < 0 ? undefined : state.providers.find((p) => p.id === v.slice(0, i))?.models.find((x) => x.id === v.slice(i + 1));
  };
  const modelName = (v) => findModel(v)?.name ?? v;
  // A model select with a first option `first` (value ''), for the value `current`; onpick gets the select element.
  const modelSelect = (aria, k, current, first, onpick) => el('span', { className: 'px field select' },
    el('select', { 'aria-label': aria, 'data-k': k, on: { change: (e) => onpick(e.target) } },
      el('option', { value: '', textContent: first, selected: !current }),
      modelOptgroups(current)));
  // Effort: how hard a model thinks before it answers. A model's `levels` are the thinking levels it supports (none: it
  // can't think). The stops are Off, then those levels; the automatic value ('') starts at the app default, 'low'.
  const EFFORT_NAMES = { off: 'Off', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra', max: 'Max', ultra: 'Ultra' };
  const EFFORT_HINT = 'Higher is smarter but slower.';
  const effortStops = (m) => (m?.levels?.length ? ['off', ...m.levels.filter((x) => x !== 'off')] : null);
  // Where a slider starts: the slot's level when its model has it, else low, else the model's lowest level.
  const effortStart = (stops, v) => stops.indexOf(stops.includes(v) ? v : stops.includes('low') ? 'low' : stops[1]);
  // Max and Ultra can take a minute before the first word (GPT-6.2 Sol on Max: 37-52 s), so the hint says so.
  const effortNote = (level) => (level === 'max' || level === 'ultra' ? 'Much slower: answers can take a minute.' : EFFORT_HINT);
  const effortHint = () => el('p', { className: 'why wrap effort-hint', textContent: EFFORT_HINT });
  // The Effort slider for a slot ('default', a job kind, 'backup1' or 'backup2') running `value` ('provider:modelId').
  // Nothing when no model is chosen; a note when the model can't think. hint: show the explanation under it.
  function effortRow(slot, value, hint = false) {
    const m = findModel(value);
    if (!m) return null;
    const stops = effortStops(m);
    if (!stops) return el('p', { className: 'effort-none', textContent: 'Standard chat model (fixed reasoning — no effort slider).' });
    const ticks = el('div', { className: 'effort-ticks', 'aria-hidden': 'true' }, stops.map((s, i) => { const t = el('span', { textContent: EFFORT_NAMES[s] ?? s }); t.style.setProperty('--i', i); return t; }));
    ticks.style.setProperty('--n', stops.length);
    // Moving the thumb (input) highlights its stop; letting go (change) sends it.
    const hintEl = hint ? effortHint() : null;
    const show = (i) => {
      if (hintEl) hintEl.textContent = effortNote(stops[i]);
      range.style.setProperty('--p', i / (stops.length - 1));
      range.setAttribute('aria-valuetext', EFFORT_NAMES[stops[i]] ?? stops[i]);
      [...ticks.children].forEach((t, j) => t.classList.toggle('on', j === i));
    };
    const range = el('input', {
      type: 'range', className: 'effort-range', min: 0, max: stops.length - 1, step: 1, value: effortStart(stops, state.efforts?.[slot] ?? ''),
      'data-k': `effort_${slot}`, 'aria-label': `Effort for ${m.name}`,
      on: { input: (e) => show(Number(e.target.value)), change: (e) => act(`effort_${slot}:${stops[Number(e.target.value)]}`) },
    });
    show(Number(range.value));
    return el('div', { className: 'effort' }, el('p', { className: 'sub', textContent: 'Effort' }), range, ticks, hintEl);
  }
  const COMPAT_BADGE = { 'no-thinking': 'No Thinking', 'non-chat': 'Non-Chat', 'no-tools': 'No Tools', 'no-vision': 'No Vision', 'key-tier': 'Key Tier' };
  function modelCompatTab() {
    const mc = state.modelCompat ?? { thinkingOnly: true, apis: [], usable: [], incompatible: [] };
    const curSpec = state.model ? `${state.model.provider}:${state.model.id}` : '';
    const renderCompatLists = () => {
      const q = ui.compatQ.trim().toLowerCase();
      const match = (x) => !q || `${x.name} ${x.id} ${x.providerLabel} ${x.reason || ''} ${x.category || ''}`.toLowerCase().includes(q);
      const uShown = (mc.usable ?? []).filter(match);
      const iShown = (mc.incompatible ?? []).filter(match);
      const showUsable = ui.compatView === 'all' || ui.compatView === 'usable';
      const showInc = ui.compatView === 'all' || ui.compatView === 'incompatible';
      return [
        showUsable ? group(`Usable Models (${uShown.length})`, 'Models that passed all Catalaize compatibility checks and appear in your Default selector.', null,
          uShown.length ? el('ul', { className: 'list', 'aria-label': 'Usable models' }, uShown.slice(0, 120).map((m) => {
            const spec = `${m.provider}:${m.id}`, active = spec === curSpec;
            return el('li', { className: 'item mem' },
              el('span', { className: 'text' },
                el('span', { className: 'tool-head' },
                  el('strong', { textContent: m.name }),
                  el('span', { className: 'app-badge ok', textContent: m.thinking ? 'Thinking' : 'Standard' }),
                  el('span', { className: 'app-badge', textContent: m.providerLabel })),
                el('small', { className: 'cmd', textContent: m.id })),
              el('span', { className: 'row-btns' },
                active ? el('span', { className: 'app-badge ok', textContent: 'Active' })
                  : link('Use', () => act(`model:${spec}`), { k: `use-compat:${spec}` })));
          })) : el('p', { className: 'empty', textContent: q ? `No usable models match "${ui.compatQ.trim()}".` : 'No usable models found across your connected API keys.' })) : null,
        showInc ? group(`Incompatible / Filtered-Out Models (${iShown.length})`, 'Hidden from Default by default. Click Force use on any model to unlock and run it directly.', null,
          iShown.length ? el('ul', { className: 'list', 'aria-label': 'Incompatible models' }, iShown.slice(0, 150).map((m) => {
            const spec = `${m.provider}:${m.id}`;
            return el('li', { className: 'item mem' },
              el('span', { className: 'text' },
                el('span', { className: 'tool-head' },
                  el('strong', { textContent: m.name }),
                  el('span', { className: 'app-badge warn', textContent: COMPAT_BADGE[m.category] ?? 'Incompatible' }),
                  el('span', { className: 'app-badge', textContent: m.providerLabel })),
                el('small', { className: 'late', textContent: m.reason }),
                el('small', { className: 'cmd', textContent: m.id })),
              m.category !== 'non-chat' ? el('span', { className: 'row-btns' },
                link('Force use', () => act(`force_model:${spec}`), { k: `force:${spec}`, aria: `Force unlock and use ${m.name}` })) : null);
          }))
            : el('p', { className: 'empty', textContent: q ? `No filtered-out models match "${ui.compatQ.trim()}".` : 'Every model from your connected APIs is usable!' })) : null,
      ].filter(Boolean);
    };
    return [
      group('Model Compatibility Filter', `${mc.usable.length} usable · ${mc.incompatible.length} filtered out across ${mc.apis.length} connected API${mc.apis.length === 1 ? '' : 's'}.`, null,
        toggle('Force-use all models from API keys', '', !!mc.forceAllModels, () => act('force_all_models'), 'compat-force-all', 'Unlocks every available model on your Gemini, AIMLAPI, NVIDIA, and custom API keys so none are hidden.'),
        toggle('Only show thinking-capable models', '', !!mc.thinkingOnly, () => act('thinking_filter'), 'compat-thinking-only', 'Filters out models without built-in thinking from Default.'),
        picks('View', [['all', `All (${mc.usable.length + mc.incompatible.length})`], ['usable', `Usable (${mc.usable.length})`], ['incompatible', `Incompatible (${mc.incompatible.length})`]], ui.compatView, (v) => { ui.compatView = v; render(); }, 'compat-view'),
        el('div', { className: 'keyform' },
          el('span', { className: 'px field' }, el('input', {
            type: 'search', id: 'find-compat', placeholder: 'Search models, API providers, or filter reasons…', value: ui.compatQ, autocomplete: 'off', spellcheck: false,
            on: {
              input: (e) => { ui.compatQ = e.target.value; const box = $('compat-lists'); if (box) box.replaceChildren(...renderCompatLists()); },
              keydown: (e) => { if (e.key === 'Escape' && ui.compatQ) { e.preventDefault(); e.stopPropagation(); e.target.value = ui.compatQ = ''; const box = $('compat-lists'); if (box) box.replaceChildren(...renderCompatLists()); } },
            },
          })))),
      group('API Key & Endpoint Compatibility', 'Check at a glance which connected API keys have usable models and which ones cannot be used.', mc.apis.length || null,
        mc.apis.length ? el('ul', { className: 'list', 'aria-label': 'API compatibility' }, mc.apis.map((a) =>
          el('li', { className: 'item mem' },
            el('span', { className: 'text' },
              el('span', { className: 'tool-head' },
                el('strong', { textContent: a.label }),
                el('span', { className: `app-badge ${a.ok ? 'ok' : 'warn'}`, textContent: a.ok ? `${a.usableCount} Usable` : 'No Usable Models' })),
              el('small', { className: a.ok ? '' : 'late', textContent: a.statusText })))))
          : el('p', { className: 'empty', textContent: 'No API keys connected yet. Add one in Custom APIs or Accounts.' })),
      el('div', { id: 'compat-lists', className: 'app-form' }, renderCompatLists()),
    ];
  }

  function modelParamsCard() {
    const mp = state.modelParams;
    if (!mp || !state.model) return null;
    const cur = mp.current ?? { thinking: 'auto', contextWindow: 0, balance: 'auto', temperature: null, topP: null, maxTokens: 0, repeatPenalty: null, customized: false };
    const patch = (p) => {
      playSfx('menu_pick');
      // Optimistic local update for 0ms response
      if (state.modelParams?.current) {
        Object.assign(state.modelParams.current, p);
        state.modelParams.current.customized = true;
        render();
      }
      send({ type: 'panel_model_params', patch: p });
    };
    const thinkingModes = mp.thinkingModes ?? [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']];
    const balances = mp.balances ?? [['auto', 'Auto'], ['precise', 'Precise'], ['balanced', 'Balanced'], ['warm', 'Warm'], ['expressive', 'Expressive'], ['creative', 'Creative']];
    const ctxChoices = mp.contextChoices ?? [[0, 'Auto'], [2048, '2k'], [4096, '4k'], [6144, '6k (4GB GPU)'], [8192, '8k'], [16384, '16k'], [32768, '32k'], [65536, '64k'], [131072, '128k']];
    const simpleCtxChoices = [['0', 'Auto'], ['4096', 'Short (4k)'], ['8192', 'Standard (8k)'], ['16384', 'Long (16k)'], ['32768', 'Extra (32k)']];
    const maxTokChoices = mp.maxTokenChoices ?? [[0, 'Auto'], [256, 'Brief (256)'], [512, 'Short (512)'], [1536, 'Medium (1.5k)'], [4096, 'Long (4k)'], [8192, 'Max (8k)']];
    const simpleLenChoices = [['0', 'Auto'], ['256', 'Brief'], ['512', 'Short'], ['1536', 'Medium'], ['4096', 'Long']];
    const detK = mp.detectedContext ? `${Math.round(mp.detectedContext / 1024)}k` : '';
    const isCustomCtx = cur.contextWindow > 0 && !ctxChoices.some(([v]) => v === cur.contextWindow);
    const ctxSelect = el('span', { className: 'px field select' },
      el('select', { 'aria-label': 'Context window', 'data-k': 'mp-ctx', on: { change: (e) => patch({ contextWindow: Number(e.target.value) || 0 }) } },
        ctxChoices.map(([v, lbl]) => el('option', { value: String(v), textContent: v === 0 && detK ? `Auto (${detK})` : lbl, selected: cur.contextWindow === v })),
        isCustomCtx ? el('option', { value: String(cur.contextWindow), textContent: `Custom (${cur.contextWindow.toLocaleString()} tokens)`, selected: true }) : null));
    const draftCtxKey = `mp_ctx_${mp.spec}`;
    const ctxCustomVal = ui.privDraft[draftCtxKey] ?? (cur.contextWindow > 0 ? String(cur.contextWindow) : '');
    const applyCustomCtx = () => {
      const n = Math.round(Number(String(ui.privDraft[draftCtxKey] ?? ctxCustomVal).replace(/[,\s]/g, '')));
      delete ui.privDraft[draftCtxKey];
      if (document.activeElement?.tagName === 'INPUT') document.activeElement.blur();
      if (Number.isFinite(n) && n >= 1024) patch({ contextWindow: Math.min(1_048_576, n) });
    };
    const paramSlider = (label, key, val, min, max, step, fallback, tip = '') => {
      const numVal = val != null ? Number(val) : fallback;
      const pct = Math.max(0, Math.min(1, (numVal - min) / (max - min)));
      const valBadge = el('span', { className: 'mp-val', textContent: val != null ? Number(val).toFixed(2) : 'Auto' });
      const range = el('input', {
        type: 'range', className: 'effort-range', min: String(min), max: String(max), step: String(step), value: String(numVal),
        'data-k': `mp-${key}`, 'aria-label': label, 'data-tip': tip || null, title: tip || null,
        on: {
          input: (e) => {
            const v = Number(e.target.value);
            range.style.setProperty('--p', String(Math.max(0, Math.min(1, (v - min) / (max - min)))));
            valBadge.textContent = v.toFixed(2);
          },
          change: (e) => patch({ [key]: Number(e.target.value) }),
        },
      });
      range.style.setProperty('--p', String(pct));
      return el('div', { className: 'mp-slider-row' },
        el('div', { className: 'mp-head' },
          el('span', { className: 'sub' }, label, tip ? infoBadge(tip) : null),
          el('span', { className: 'mp-right' },
            valBadge,
            val != null ? link('Auto', () => patch({ [key]: null }), { k: `mp-${key}-auto` }) : null)),
        range);
    };
    const titleLabel = `Parameters · ${mp.modelName || state.model.name}`;
    const modeRow = el('div', { className: 'setting' },
      el('span', {}, 'Controls mode', infoBadge('Beginner shows simple plain-English presets. Advanced unlocks exact token limits and fine-tuning sliders with tooltips.')),
      picks('Controls mode', [['beginner', 'Beginner'], ['advanced', 'Advanced']], ui.mpAdvanced ? 'advanced' : 'beginner', (v) => { playSfx('menu_pick'); ui.mpAdvanced = v === 'advanced'; render(); }, 'mp-mode'));

    if (!ui.mpAdvanced) {
      return group(titleLabel, null, null,
        modeRow,
        el('div', { className: 'setting' },
          el('span', {}, 'Thinking', infoBadge('On = deeper reasoning before answering. Off = faster instant replies.')),
          picks('Thinking', thinkingModes, cur.thinking || 'auto', (v) => patch({ thinking: v }), 'mp-thinking')),
        el('div', { className: 'setting' },
          el('span', {}, 'Response style', infoBadge('Sets emotional warmth, balance, and creativity automatically.')),
          picks('Response style', balances, cur.balance || 'auto', (v) => patch({ balance: v }), 'mp-balance')),
        el('div', { className: 'setting' },
          el('span', {}, 'Memory length', infoBadge('How much conversation the AI remembers at once. Higher uses more GPU memory.')),
          picks('Memory length', simpleCtxChoices, String(cur.contextWindow || 0), (v) => patch({ contextWindow: Number(v) || 0 }), 'mp-ctx-simple')),
        el('div', { className: 'setting' },
          el('span', {}, 'Reply length'),
          picks('Reply length', simpleLenChoices, String(cur.maxTokens || 0), (v) => patch({ maxTokens: Number(v) || 0 }), 'mp-maxtokens')),
        cur.customized ? el('div', { className: 'links' }, link('Reset to default', () => act('modelparams:reset'), { k: 'mp-reset' })) : null);
    }

    return group(titleLabel, null, null,
      modeRow,
      el('div', { className: 'setting' },
        el('span', {}, 'Thinking mode', infoBadge('Turn model thinking/reasoning On or Off. Turning Off speeds up Ollama models like Qwen3.5.')),
        picks('Thinking mode', thinkingModes, cur.thinking || 'auto', (v) => patch({ thinking: v }), 'mp-thinking')),
      el('div', { className: 'setting' },
        el('span', {}, 'Context window', infoBadge(mp.isOllama ? 'Sets Ollama num_ctx & conversation memory. You can assign more context than default; larger windows use more VRAM.' : 'Sets how many tokens of conversation memory are sent to this model.')),
        ctxSelect),
      el('div', { className: 'keyform mp-ctx-row' },
        el('span', { className: 'px field' }, el('input', {
          id: 'mp-ctx-custom', type: 'number', min: 1024, max: 1048576, step: 1024, value: ctxCustomVal,
          placeholder: 'Custom context tokens (e.g. 16384, 32768)…', 'aria-label': 'Custom context window tokens',
          on: { input: (e) => { ui.privDraft[draftCtxKey] = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') applyCustomCtx(); } },
        })),
        btn('Set', applyCustomCtx, { k: 'mp-ctx-set' })),
      el('div', { className: 'setting' },
        el('span', {}, 'Style & balance', infoBadge('Tunes emotional warmth, balance, and creativity for this model.')),
        picks('Style & balance', balances, cur.balance || 'auto', (v) => patch({ balance: v }), 'mp-balance')),
      paramSlider('Creativity (Temperature)', 'temperature', cur.temperature, 0, 1.5, 0.05, 0.7, 'Lower (0.0–0.4) = factual & consistent. Middle (0.7) = balanced. Higher (1.0–1.5) = warmer & more creative wording.'),
      el('div', { className: 'setting' },
        el('span', {}, 'Max reply length', infoBadge('Caps maximum tokens per answer. Auto lets the model finish naturally.')),
        picks('Max reply length', maxTokChoices.map(([v, l]) => [String(v), l]), String(cur.maxTokens || 0), (v) => patch({ maxTokens: Number(v) || 0 }), 'mp-maxtokens')),
      paramSlider('Top-P sampling', 'topP', cur.topP, 0.1, 1.0, 0.05, 0.9, 'Controls word-choice variety. Lower (0.5–0.8) = focused & predictable. Higher (0.9–1.0) = richer, more natural phrasing.'),
      mp.isLocal ? paramSlider('Repeat penalty', 'repeatPenalty', cur.repeatPenalty, 1.0, 1.5, 0.05, 1.1, 'Prevents local Ollama models from repeating words or phrases. 1.0 = off, 1.1–1.2 = balanced, 1.3+ = strong anti-repetition.') : null,
      cur.customized ? el('div', { className: 'links' }, link('Reset model parameters to default', () => act('modelparams:reset'), { k: 'mp-reset' })) : null);
  }

  function modelPage() {
    const on = state.providers.filter((p) => p.on);
    const usableProviders = on.filter((p) => p.models?.length);
    const mc = state.modelCompat ?? { thinkingOnly: true, apis: [], usable: [], incompatible: [] };
    const model = state.model ? `${state.model.provider}:${state.model.id}` : '';
    const select = usableProviders.length ? el('span', { className: 'px field select' },
      el('select', { 'aria-label': 'Model', 'data-k': 'model', on: { change: (e) => act(`model:${e.target.value}`) } },
        model && findModel(model) ? null : el('option', { value: '', textContent: 'Pick a usable model', disabled: true, selected: true }),
        modelOptgroups(model))) : null;
    // The accounts, then each local server (Ollama, LM Studio, the ones added) and the Add a server row.
    const servers = state.localServers ?? [];
    if (ui.addSent != null && servers.length > ui.addSent) { ui.addSent = null; ui.add = { label: '', url: '', key: '', modelId: '', images: true }; if (ui.key === ADD) ui.key = null; }
    const accounts = [...state.providers.filter((p) => p.id !== 'local' && (p.on || p.method)), ...servers.map((x) => ({ ...x, server: true })), { id: ADD, add: true }];
    const { box, nav } = paged('accounts', accounts, (p) => (p.add ? addServerRow() : p.server ? serverRow(p) : el('li', { className: `acct${ui.key === p.id ? ' open' : ''}` },
      el('div', { className: 'setting' },
        // Connected: a lit dot by the name, its word in a tooltip (and for screen readers).
        el('span', { className: 'acct-name' }, p.label, p.on ? el('span', { className: 'led on', role: 'img', 'aria-label': p.method === 'local' ? 'Connected' : 'Signed in', 'data-tip': p.method === 'local' ? 'Connected' : 'Signed in' }) : null),
        p.on ? el('span', { className: 'row-btns' },
          p.key ? changeKey(p) : null,
          ui.key === p.id ? null : armed(p.signedIn && !p.keySaved ? 'Sign out' : 'Remove', 'Confirm', `signout:${p.id}`, `signout:${p.id}`, `Remove ${p.label} from Catalaize`))
          : state.loggingIn === p.id ? el('span', { className: 'waiting', textContent: 'Signing in…' })
          : p.method === 'oauth' ? (p.key ? el('span', { className: 'links' }, signIn(p), addKey(p)) : signIn(p))
          : addKey(p)),
      p.method === 'key' || p.key ? keyForm(p.id, p.label, (key, kind) => send({ type: 'panel_key', provider: p.id, kind, key }), p.kinds) : null)),
    { label: 'Accounts', pin: accounts.findIndex((p) => p.id === ui.key) });
    // Tabs: Default (usable-only picker), Compatibility (usable vs filtered-out + API health), Hybrid, Subagents, Backups, Custom APIs, Accounts.
    const hybrid = hybridGroup(), crew = subagentGroup(), backups = fallbackGroup();
    const compatLabel = mc.incompatible?.length ? `Compatibility (${mc.usable.length}/${mc.usable.length + mc.incompatible.length})` : 'Compatibility';
    const tabs = [['default', 'Default'], ['compat', compatLabel], hybrid ? ['hybrid', 'Hybrid'] : null, crew ? ['crew', 'Subagents'] : null, backups ? ['backups', 'Backups'] : null, ['custom', 'Custom APIs'], ['accounts', 'Accounts']].filter(Boolean);
    const t = pageTab('model', tabs, on.length ? 'default' : 'accounts');
    const head = el('div', { className: 'mhead' }, tabRow('Model', 'model-panel', tabs, t, (id) => { ui.tabs.model = id; }));
    if (t === 'compat') return [head, tabPanel('model-panel', t, ...modelCompatTab())];
    if (t === 'custom') return [head, tabPanel('model-panel', t, customApiSection(servers))];
    if (t === 'accounts') return [head, tabPanel('model-panel', t, el('div', { className: 'group paged' }, el('div', { className: 'ghead' }, el('p', { textContent: 'Sign in to use their models.' })), box)), foot(null, nav)];
    const emptyMsg = on.length
      ? el('div', { className: 'mcp-probe-banner bad' },
        `0 usable ${mc.thinkingOnly ? 'thinking ' : ''}models found across your connected API keys (${mc.incompatible?.length ?? 0} filtered out). `,
        link('Inspect in Compatibility tab →', () => { ui.tabs.model = 'compat'; render(); }, { k: 'go-compat-empty' }))
      : el('p', { className: 'empty', textContent: 'Sign in on the Accounts tab or add an API key in Custom APIs first.' });
    const filterSummary = on.length ? el('div', { className: 'setting' },
      el('span', {}, 'Compatibility filter',
        el('small', { className: 'wrap', textContent: `${mc.usable.length} usable model${mc.usable.length === 1 ? '' : 's'} shown${mc.incompatible?.length ? ` · ${mc.incompatible.length} incompatible / non-thinking hidden` : ''}` })),
      link('Inspect all models →', () => { ui.tabs.model = 'compat'; render(); }, { k: 'go-compat' })) : null;
    return [head, tabPanel('model-panel', t, ...(t === 'hybrid' ? [hybrid] : t === 'crew' ? [crew] : t === 'backups' ? [backups] : [group(null, 'Only verified, usable models from your connected API keys appear here.', null,
      select ?? emptyMsg,
      state.modelParams?.current?.thinking === 'off' ? null : effortRow('default', model, true),
      filterSummary,
      toggle('Thinking models only', '', !!mc.thinkingOnly, () => act('thinking_filter'), 'default-thinking-only', 'Hides non-thinking, embedding, and image models from the Default picker. View hidden models in Compatibility.'),
      toggle('Low-VRAM GPU mode (4–6 GB)', '', state.lowVram !== false, () => act('lowvram'), 'model-lowvram', 'Keeps voice & STT on CPU and caps Ollama/local context to 6k tokens so 4–6 GB GPUs (e.g. RTX 3050) never overflow VRAM.'),
      toggle('Lite mode', '', state.lite, () => act('lite'), 'lite', 'Lighter prompt and fewer tools for small or local models.')), modelParamsCard()].filter(Boolean)))];
  }
  // Dedicated Universal & Custom Brain API section inside the AI Models tab (NVIDIA NIM nvapi-*, Groq, Together,
  // Mistral, Fireworks, Cerebras, Perplexity, OpenRouter, vLLM, llama.cpp, or ANY OpenAI-compatible API key!).
  const DEFAULT_CLOUD_PRESETS = [
    { id: 'nvidia', label: 'NVIDIA NIM', baseUrl: 'https://integrate.api.nvidia.com/v1', keyHint: 'nvapi-...', defaultModel: 'meta/llama-3.3-70b-instruct' },
    { id: 'aimlapi', label: 'AIMLAPI', baseUrl: 'https://api.aimlapi.com/v1', keyHint: 'AIMLAPI key...', defaultModel: 'gpt-4o' },
    { id: 'sarvam', label: 'Sarvam AI', baseUrl: 'https://api.sarvam.ai/v1', keyHint: 'Sarvam key...', defaultModel: 'sarvam-m' },
    { id: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', keyHint: 'gsk_...', defaultModel: 'llama-3.3-70b-versatile' },
    { id: 'together', label: 'Together AI', baseUrl: 'https://api.together.xyz/v1', keyHint: 'tgp_v1_...', defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
    { id: 'mistral', label: 'Mistral AI', baseUrl: 'https://api.mistral.ai/v1', keyHint: 'Mistral key...', defaultModel: 'mistral-large-latest' },
    { id: 'fireworks', label: 'Fireworks AI', baseUrl: 'https://api.fireworks.ai/inference/v1', keyHint: 'fw_...', defaultModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct' },
    { id: 'cerebras', label: 'Cerebras', baseUrl: 'https://api.cerebras.ai/v1', keyHint: 'csk-...', defaultModel: 'llama-3.3-70b' },
    { id: 'perplexity', label: 'Perplexity', baseUrl: 'https://api.perplexity.ai', keyHint: 'pplx-...', defaultModel: 'sonar-pro' },
  ];
  function autoFillFromKey(val, target) {
    const k = String(val || '').trim();
    if (/^nvapi-/i.test(k) && !target.url) { target.label = target.label || 'NVIDIA NIM'; target.url = 'https://integrate.api.nvidia.com/v1'; target.modelId = target.modelId || 'meta/llama-3.3-70b-instruct'; target.images = true; return true; }
    if (/^gsk_/i.test(k) && !target.url) { target.label = target.label || 'Groq'; target.url = 'https://api.groq.com/openai/v1'; target.modelId = target.modelId || 'llama-3.3-70b-versatile'; target.images = true; return true; }
    if (/^pplx-/i.test(k) && !target.url) { target.label = target.label || 'Perplexity'; target.url = 'https://api.perplexity.ai'; target.modelId = target.modelId || 'sonar-pro'; target.images = true; return true; }
    if (/^fw_/i.test(k) && !target.url) { target.label = target.label || 'Fireworks AI'; target.url = 'https://api.fireworks.ai/inference/v1'; target.images = true; return true; }
    if (/^csk-/i.test(k) && !target.url) { target.label = target.label || 'Cerebras'; target.url = 'https://api.cerebras.ai/v1'; target.modelId = target.modelId || 'llama-3.3-70b'; target.images = true; return true; }
    return false;
  }
  function customApiSection(servers) {
    const custom = servers.filter((s) => s.custom);
    const presets = state.cloudPresets?.length ? state.cloudPresets : DEFAULT_CLOUD_PRESETS;
    const a = ui.add;
    const pickPreset = (p) => {
      playSfx('menu_pick');
      a.label = p.label; a.url = p.baseUrl; a.modelId = p.defaultModel || ''; a.images = true;
      render('capi-key');
    };
    const field = (id, prop, label, o = {}) => el('span', { className: 'px field' }, el('input', {
      id, value: a[prop] ?? '', 'aria-label': label, placeholder: o.placeholder ?? label, type: o.type ?? 'text', autocomplete: 'off', spellcheck: false, maxLength: o.max ?? 200,
      on: {
        input: (e) => {
          a[prop] = e.target.value;
          if (prop === 'key' && autoFillFromKey(e.target.value, a)) {
            const nEl = $('capi-name'), uEl = $('capi-url'), mEl = $('capi-model');
            if (nEl) nEl.value = a.label;
            if (uEl) uEl.value = a.url;
            if (mEl) mEl.value = a.modelId;
          }
        },
        keydown: (e) => { if (e.key === 'Enter') save(); },
      },
    }));
    const save = () => {
      const k = (a.key || '').trim();
      autoFillFromKey(k, a);
      const label = (a.label || '').trim(), url = (a.url || '').trim();
      if (!url && k) {
        if (document.activeElement?.tagName === 'INPUT') document.activeElement.blur();
        send({ type: 'panel_universal_key', provider: 'auto', key: k, modelId: (a.modelId || '').trim() });
        a.key = '';
        return;
      }
      if (!label) return $('capi-name')?.focus();
      if (!url) return $('capi-url')?.focus();
      ui.addSent = servers.length;
      if (document.activeElement?.tagName === 'INPUT') document.activeElement.blur();
      send({ type: 'panel_local_add', label, baseUrl: url, key: k, defaultModel: (a.modelId || '').trim(), images: a.images !== false });
      a.key = '';
    };
    const testCustom = () => {
      const k = (a.key || '').trim();
      autoFillFromKey(k, a);
      const label = (a.label || '').trim(), url = (a.url || '').trim();
      if (!k && !url) return $('capi-key')?.focus();
      ui.apiTesting = 'custom'; ui.apiTest = null; render();
      send({ type: 'panel_test_api_key', target: 'custom', provider: url ? 'custom' : 'auto', key: k, baseUrl: url, label });
    };
    const customTestBanner = ui.apiTest?.target === 'custom'
      ? el('div', { className: `api-test-banner ${ui.apiTest.result.ok ? 'ok' : 'bad'}` },
        el('strong', { textContent: ui.apiTest.result.ok ? 'API Key Verified' : 'API Test Failed' }),
        el('span', { textContent: ` · ${ui.apiTest.result.message}` }),
        ui.apiTest.result.sample?.length ? el('small', { className: 'cmd', textContent: `Models: ${ui.apiTest.result.sample.join(', ')}` }) : null)
      : null;
    return [
      group('Add or Update Any Brain API Key', 'Supports Gemini, AIMLAPI, NVIDIA NIM (nvapi-…), Sarvam AI, Groq, Together, Mistral, or ANY OpenAI-compatible API.', null,
        el('div', { className: 'quick-row' }, presets.map((p) => btn(p.label, () => pickPreset(p), { kind: a.url === p.baseUrl ? 'primary mini' : 'ghost mini', k: `preset:${p.id}` }))),
        el('div', { className: 'addserver' },
          el('div', { className: 'keyform' }, field('capi-name', 'label', 'API name', { placeholder: 'Name (e.g. AIMLAPI / NVIDIA NIM)', max: 40 }), field('capi-url', 'url', 'Base URL', { placeholder: 'https://api.aimlapi.com/v1', max: 500 })),
          el('div', { className: 'keyform' }, field('capi-key', 'key', 'API key', { placeholder: 'Paste ANY API key (AIza…, nvapi-…, gsk_…, sk-…)', type: 'password', max: 1000 }), field('capi-model', 'modelId', 'Default Model ID (optional)', { placeholder: 'Model ID (optional, auto-detected)', max: 140 })),
          el('div', { className: 'quick-row' },
            btn(ui.apiTesting === 'custom' ? 'Testing Key…' : 'Test API Key', testCustom, { kind: 'ghost', k: 'capi-test', disabled: ui.apiTesting === 'custom' }),
            btn('Connect & Save API', save, { kind: 'primary', k: 'capi-save' })),
          customTestBanner,
          toggle('Enable screen vision & tools', '', a.images !== false, () => { a.images = a.images === false; render('capi-img'); }, 'capi-img', 'Keep ON so cloud APIs work with screenshots & PC control.'))),
      group('Saved custom APIs', 'Update a key, reconnect, or remove your custom model endpoints.', custom.length || null,
        custom.length ? el('ul', { className: 'list', 'aria-label': 'Saved custom APIs' }, custom.map((x) => serverRow(x)))
          : el('p', { className: 'empty', textContent: 'No custom APIs added yet.' })),
    ];
  }
  // Hybrid models: a fast default for chatting, and the jobs that switch to a model picked here, then back. Shown once
  // an account is signed in. Each job's value is '' (the default model) or 'provider:modelId'.
  function hybridGroup() {
    const h = state.hybrid;
    if (!h || !state.providers.some((p) => p.on)) return null;
    // The master switch: off leaves only the title, description and switch; on shows the job rows as well.
    const on = !!h.on;
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('p', { className: 'wrap', textContent: 'A different model for each kind of job.' }),
        on && h.active ? el('p', { className: 'why', role: 'status', textContent: `Using ${modelName(h.active)} for this job` }) : null),
      toggle('Use hybrid models', 'Or name one: "use Opus for this".', on, () => act('hybrid'), 'hybrid'),
      on ? el('div', { className: 'setting' },
        el('span', { id: 'lbl-heavyall' }, 'Set all jobs to'),
        modelSelect('Set all jobs to', 'heavyall', '', 'Choose…', (sel) => { if (sel.value) { act(`heavyall:${sel.value}`); sel.value = ''; } })) : null,
      on ? h.jobs.map((j) => el('div', { className: 'slot' },
        el('div', { className: 'setting' },
          el('span', { id: `lbl-heavy-${j.kind}` }, j.label),
          modelSelect(`${j.label} model`, `heavy_${j.kind}`, j.value, 'Default model', (sel) => act(`heavy_${j.kind}:${sel.value}`))),
        j.value ? effortRow(j.kind, j.value) : null)) : null);
  }
  // If a limit is reached: up to two backup models, tried in order when a model hits its limit. Shown once an account
  // is signed in. state.fallbacks.slots are the first and second backup ('' or 'provider:modelId').
  function fallbackGroup() {
    const f = state.fallbacks;
    if (!f || !state.providers.some((p) => p.on)) return null;
    // The master switch: off leaves only the title, description and switch; on shows the backups and their status.
    const on = !!f.on;
    const slots = f.slots ?? ['', ''];
    const limits = (f.limited ?? []).map((x) => el('p', { className: 'why', role: 'status', textContent: x.until
      ? `${x.label} is at its limit until ${new Date(x.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
      : `${x.label} is at its limit; I'll try it again soon` }));
    const chain = state.model && slots.some(Boolean) ? `Order: ${[state.model.name, ...slots.filter(Boolean).map(modelName)].join(' → ')}` : null;
    const row = (i, label) => el('div', { className: 'slot' },
      el('div', { className: 'setting' },
        el('span', { id: `lbl-fallback-${i}` }, label),
        modelSelect(label, `fallback_${i}`, slots[i - 1] ?? '', 'None', (sel) => act(`fallback_${i}:${sel.value}`))),
      slots[i - 1] ? effortRow(`backup${i}`, slots[i - 1]) : null);
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('p', { className: 'wrap', textContent: 'Up to two, tried in order.' }),
        on ? limits : null,
        on && f.using ? el('p', { className: 'why', role: 'status', textContent: `Using ${modelName(f.using)} for now` }) : null),
      toggle('Use backup models', 'Switch when a model hits its limit.', on, () => act('backups'), 'backups'),
      on ? row(1, 'First backup') : null,
      on ? row(2, 'Second backup') : null,
      on && chain ? el('p', { className: 'why wrap', textContent: chain }) : null);
  }
  // Subagents: specialists the chat hands background work to. Each runs on the model picked here; one with no model
  // follows the model hybrid models set for its kind of job (when those are on), else it is not on the crew.
  // The Codex (headless) engine for a subagent: its models, or one disabled option that says why it can't run here.
  const codexOptgroup = (cx, current) => el('optgroup', { label: 'Codex (headless)' }, cx?.ok
    ? cx.models.map((m) => el('option', { value: `codex:${m.id}`, textContent: `${m.name} (Codex)`, selected: `codex:${m.id}` === current }))
    : [el('option', { value: '', disabled: true, textContent: `Codex unavailable: ${cx?.reason ?? 'not checked yet.'}` })]);
  // A subagent's engine and model in one pick: a signed-in provider's model (API or Claude Code), or Codex.
  const crewSelect = (c, first, cx) => {
    const sel = modelSelect(`${c.label} engine and model`, `crew_${c.id}`, c.value, first, (x) => act(`crew_${c.id}:${x.value}`));
    sel.querySelector('select').append(codexOptgroup(cx, c.value));
    return sel;
  };
  function subagentGroup() {
    const sa = state.subagents;
    if (!sa || (!state.providers.some((p) => p.on) && !sa.codex?.ok)) return null;
    const on = !!sa.on, hybridOn = !!(state.hybrid && state.hybrid.on);
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('p', { className: 'wrap', textContent: 'Specialists I hand background work to.' })),
      toggle('Use subagents', 'Up to three at once. They report back.', on, () => act('subagents'), 'subagents'),
      on ? el('div', { className: 'setting' },
        el('span', { id: 'lbl-delegate' }, 'Hand off'),
        picks('Hand off', [['ask', 'When I ask'], ['auto', 'On its own too']], sa.delegate ?? 'ask', (x) => act(`delegate_${x}`), 'delegate')) : null,
      on ? el('p', { className: 'why wrap', textContent: sa.delegate === 'auto' ? 'I also hand off long jobs myself.' : 'Only when you ask for an agent.' }) : null,
      on ? sa.crew.map((c) => el('div', { className: 'slot' },
        el('div', { className: 'setting' },
          el('span', { id: `lbl-crew-${c.id}` }, c.label, el('small', { className: 'wrap', textContent: c.via === 'hybrid' ? `${c.hint} Uses ${modelName(c.uses)}.` : c.hint })),
          crewSelect(c, hybridOn ? 'Follow hybrid' : 'Off', sa.codex)),
        c.value ? effortRow(`sub_${c.id}`, c.value) : null)) : null);
  }
  // A local server: connected (a lit dot) or not, its address if it was added, and why its models aren't in the
  // Model menu (not running, or none can see images). Ollama and LM Studio disconnect; added ones are removed.
  function serverRow(x) {
    const remove = armed(x.custom ? 'Remove' : 'Disconnect', 'Confirm', `local:remove:${x.id}`, `local:remove:${x.id}`, `${x.custom ? 'Remove' : 'Disconnect'} ${x.label}`);
    const editKey = x.custom ? link('Update key', () => {
      ui.add = { label: x.label, url: x.baseUrl || '', key: '', modelId: x.defaultModel || '', images: true };
      ui.tabs.model = 'custom';
      render('capi-key');
    }, { k: `local:edit:${x.id}`, aria: `Update API key for ${x.label}` }) : null;
    return el('li', { className: 'acct' },
      el('div', { className: 'setting' },
        // An added server's address is in its name's tooltip, so every row stays one line.
        el('span', { className: 'acct-name' }, el('span', { className: 'acct-label', 'data-tip': x.baseUrl ?? null, tabIndex: x.baseUrl ? 0 : null, 'aria-describedby': x.baseUrl ? `addr-${x.id}` : null }, x.label, x.baseUrl ? el('span', { className: 'sr-only', id: `addr-${x.id}`, textContent: x.baseUrl }) : null),
          x.on ? el('span', { className: 'led on', role: 'img', 'aria-label': 'Connected', 'data-tip': 'Connected' }) : null),
        el('span', { className: 'row-btns' }, x.on ? el('span', { className: 'links' }, editKey, remove) : x.custom ? el('span', { className: 'links' }, editKey, connect(x), remove) : connect(x))),
      x.note ? el('p', { className: 'empty note', textContent: x.note }) : null);
  }
  // Any other OpenAI-compatible server (llama.cpp, vLLM, oMLX…): a name, its address, a key if it needs one, and
  // whether its models can see images (most servers don't say). Saved once it answers; the sidecar says if it didn't.
  const ADD = 'local-add';
  function addServerRow() {
    const a = ui.add, open = ui.key === ADD;
    const field = (id, prop, label, o = {}) => el('span', { className: 'px field' }, el('input', {
      id, value: a[prop], 'aria-label': label, placeholder: o.placeholder ?? label, type: o.type ?? 'text', autocomplete: 'off', spellcheck: false, maxLength: o.max ?? 200,
      on: { input: (e) => { a[prop] = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') { e.stopPropagation(); closeKey(); } } } }));
    const save = () => {
      const label = a.label.trim(), url = a.url.trim();
      if (!label) return $(`${ADD}-name`)?.focus() ?? $(`key-${ADD}`)?.focus();
      if (!url) return $(`${ADD}-url`)?.focus();
      ui.addSent = (state.localServers ?? []).length;
      send({ type: 'panel_local_add', label, baseUrl: url, key: a.key.trim(), images: a.images });
    };
    return el('li', { className: `acct${open ? ' open' : ''}` },
      el('div', { className: 'setting' },
        el('span', { className: 'acct-label', 'data-tip': 'llama.cpp, vLLM, oMLX or any OpenAI-compatible server.' }, 'Another server'),
        el('span', { className: 'row-btns' }, link(open ? 'Cancel' : 'Add server', () => toggleKey(ADD), { k: `addkey:${ADD}`, aria: open ? 'Cancel adding a server' : 'Add a server' }))),
      open ? el('div', { className: 'addserver', 'data-anim': `key-${ADD}` },
        el('div', { className: 'keyform' }, field(`key-${ADD}`, 'label', 'Server name', { placeholder: 'Name', max: 40 }), field(`${ADD}-url`, 'url', 'Server address', { placeholder: 'http://127.0.0.1:8080', max: 500 })),
        el('div', { className: 'keyform' }, field(`${ADD}-key`, 'key', 'API key (optional)', { type: 'password', max: 1000 }), btn('Save', save, { k: `save:${ADD}` })),
        toggle('Its models can see images', 'Most servers don\'t say, so tell me.', a.images, () => { a.images = !a.images; render(`img:${ADD}`); }, `img:${ADD}`)) : null);
  }
  function appearancePage() {
    const tabs = [['look', 'Look'], ['persona', 'Persona'], ['size', 'Size']], t = pageTab('appearance', tabs);
    const head = el('div', { className: 'mhead' }, tabRow('Appearance', 'look-panel', tabs, t, (id) => { ui.tabs.appearance = id; }));
    const pstyle = state.pixelStyle === 'dots' ? 'dots' : 'squares';
    if (t === 'persona') {
      const p = state.persona ?? { current: { tone: 'calm-refined', emotion: 'composed', speed: 1.0, verbosity: 'balanced', vocabulary: 'intermediate', characteristics: '' }, tones: [['calm-refined', 'Calm & refined']], emotions: [['composed', 'Composed']], verbosities: [['brief', 'Short statements'], ['balanced', 'Balanced'], ['elaborate', 'Elaborated sentences']], vocabularies: [['simple', 'Very simple grammar'], ['intermediate', 'Intermediate vocab'], ['advanced', 'Rich & advanced vocab']], speeds: [0.8, 0.9, 1.0, 1.1, 1.2, 1.3] };
      const cur = p.current;
      const sendPatch = (patch) => send({ type: 'panel_persona', patch });
      const draftKey = `persona_${state.look}`;
      const traitsVal = ui.privDraft[draftKey] ?? (cur.characteristics || '');
      const saveTraits = () => {
        const val = (ui.privDraft[draftKey] ?? traitsVal).trim();
        delete ui.privDraft[draftKey];
        if (document.activeElement?.tagName === 'INPUT') document.activeElement.blur();
        sendPatch({ characteristics: val });
      };
      return [head, tabPanel('look-panel', t, [
        group(`${state.name}'s personality & speaking style`, 'Customize this avatar\'s voice cadence, tone, grammar, and traits. All avatars share the same unified brain & memory.', null,
          el('div', { className: 'setting' }, el('span', {}, 'Tone'),
            el('span', { className: 'px field select' }, el('select', { 'aria-label': 'Avatar tone', 'data-k': 'persona-tone', on: { change: (e) => sendPatch({ tone: e.target.value }) } },
              p.tones.map(([id, label]) => el('option', { value: id, textContent: label, selected: id === cur.tone }))))),
          el('div', { className: 'setting' }, el('span', {}, 'Emotion'),
            el('span', { className: 'px field select' }, el('select', { 'aria-label': 'Avatar emotion', 'data-k': 'persona-emotion', on: { change: (e) => sendPatch({ emotion: e.target.value }) } },
              p.emotions.map(([id, label]) => el('option', { value: id, textContent: label, selected: id === cur.emotion }))))),
          el('p', { className: 'sub', textContent: 'Word speed' }),
          picks('Word speed', p.speeds.map((s) => [String(s), `${s}x`]), String(cur.speed), (x) => sendPatch({ speed: Number(x) }), 'persona-speed'),
          el('p', { className: 'sub', textContent: 'Sentence style' }),
          picks('Sentence style', p.verbosities, cur.verbosity, (x) => sendPatch({ verbosity: x }), 'persona-verb'),
          el('p', { className: 'sub', textContent: 'Grammar & vocabulary' }),
          picks('Grammar & vocabulary', p.vocabularies, cur.vocabulary, (x) => sendPatch({ vocabulary: x }), 'persona-vocab'),
          el('p', { className: 'sub', textContent: 'Characteristics & speaking quirks' }),
          el('div', { className: 'keyform' },
            el('span', { className: 'px field' }, el('input', {
              id: 'persona-traits', type: 'text', value: traitsVal, placeholder: 'Custom personality traits…', 'aria-label': 'Custom personality traits', maxLength: 400, autocomplete: 'off', spellcheck: false,
              on: { input: (e) => { ui.privDraft[draftKey] = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') saveTraits(); } },
            })),
            btn('Save', saveTraits, { k: 'persona-save' })),
          el('div', { className: 'links' }, link(`Reset ${state.name} to default`, () => { delete ui.privDraft[draftKey]; act('persona:reset'); }, { k: 'persona-reset' }))),
      ])];
    }
    return [head, tabPanel('look-panel', t, t === 'look'
      ? [
          group('Avatar & Voice', 'Click any avatar to switch, or press the speaker icon to hear its voice.', null, lookTiles()),
          group('Orb Size', null, null,
            picks('Orb Size', state.sizes, state.size, (x) => act(`size:${x}`), 'size')),
          group('LED Style', null, null,
            picks('Animation style', [['squares', 'Pixel Squares'], ['dots', 'Pixel Dots']], pstyle, (x) => act(`pixelstyle:${x}`), 'pixelstyle')),
        ]
      : [
          group('Orb Size', null, null, picks('Size', state.sizes, state.size, (x) => act(`size:${x}`), 'size')),
          group('Rest Position', null, null,
            picks('Resting spot', [['bottom-left', 'Bottom-left (taskbar)'], ['top-center', 'Top-center']], state.restSpot === 'top-center' ? 'top-center' : 'bottom-left', (x) => act(`restspot:${x}`), 'restspot')),
        ])];
  }
  const SPEAKER_SVG = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M2 5.5h3l4-3.2v11.4l-4-3.2H2zM11.3 5.2a4.2 4.2 0 0 1 0 5.6l-1.1-1a2.7 2.7 0 0 0 0-3.6zm2.1-2a7 7 0 0 1 0 9.6l-1.1-1a5.5 5.5 0 0 0 0-7.6z"/></svg>';
  // The looks as live tiles: each one's character + clickable speaker icon to preview its voice immediately.
  const tiles = new Map();
  function lookTiles() {
    const g = tiles.get('_group') ?? el('div', { className: 'looks', role: 'radiogroup', 'aria-label': 'Look' });
    tiles.set('_group', g);
    g.replaceChildren(...state.looks.map(([id, name]) => {
      let t = tiles.get(id);
      if (!t) {
        const cv = el('canvas', { 'aria-hidden': 'true' });
        const b = el('button', { className: 'px looktile', type: 'button', role: 'radio', 'data-k': `look:${id}` }, cv, el('span', { className: 'name', textContent: name }));
        const spk = el('button', {
          className: 'look-speak', type: 'button', 'data-k': `look-speak:${id}`, 'aria-label': `Preview ${name}'s voice`, title: `Hear ${name}`,
          on: {
            click: (e) => {
              e.stopPropagation();
              playSfx('menu_pick');
              t?.r?.act('wave');
              act(`look_preview:${id}`);
            },
          },
        });
        spk.innerHTML = SPEAKER_SVG;
        const wrap = el('div', { className: 'look-wrap' }, b, spk);
        const accent = window.Jarvis?.LOOK_THEME?.[id]?.accent;
        if (accent) {
          b.style.setProperty('--tile-accent', accent);
          spk.style.setProperty('--tile-accent', accent);
        }
        const r = liveJarvis(cv, 104, 76, { look: id, y: 0.55, form: state.size });
        t = { wrap, b, spk, r, waved: 0 };
        const wave = () => { if (r && Date.now() - t.waved > 3500) { t.waved = Date.now(); r.act('wave'); } };
        b.addEventListener('pointerenter', wave);
        b.addEventListener('focus', () => b.matches(':focus-visible') && wave());
        b.addEventListener('click', () => { if (state.look !== id) { r?.act('hype'); act(`look:${id}`); } });
        tiles.set(id, t);
        r?.appear('crt');
      }
      t.r?.setForm(state.size);
      t.r?.setPixelStyle(state.pixelStyle ?? 'squares');
      const on = state.look === id;
      t.b.setAttribute('aria-checked', String(on)); t.b.tabIndex = on ? 0 : -1;
      return t.wrap;
    }));
    return g;
  }
  // VoiceStudio on this computer: whether it's ready (or exactly why not), its engine, the voice, and Check again.
  function studioRows() {
    const vs = state.studio ?? { checking: true };
    const status = vs.checking ? 'Checking VoiceStudio…' : vs.ok ? `Connected${vs.engine ? ` · ${vs.engine}` : ''}` : vs.message || "VoiceStudio isn't available.";
    const voices = vs.voices ?? [];
    return [
      el('div', { className: 'setting' },
        el('span', {}, 'VoiceStudio', el('small', { className: vs.ok || vs.checking ? '' : 'bad', textContent: status, role: vs.ok || vs.checking ? null : 'alert' })),
        el('span', { className: 'row-btns' }, link('Check again', () => act('voicestudio_check'), { k: 'voicestudio_check', aria: 'Check VoiceStudio again' }))),
      vs.ok ? el('div', { className: 'reveal', 'data-anim': 'studio-voice' },
        el('p', { className: 'sub', textContent: `Voice for ${state.name}` }),
        el('span', { className: 'px field select' },
          el('select', { 'aria-label': 'VoiceStudio voice', 'data-k': 'studiovoice', on: { change: (e) => act(`studiovoice:${e.target.value}`) } },
            el('option', { value: 'default', textContent: 'Engine default', selected: !vs.voice || !voices.some((x) => x.id === vs.voice) }),
            voices.map((x) => el('option', { value: x.id, textContent: x.name, selected: x.id === vs.voice })))),
        voices.length ? null : el('p', { className: 'why', textContent: 'Save a voice in VoiceStudio (clone or design one) to pick it here.' }),
      ) : null,
    ];
  }
  const TTS_NAMES = { kokoro: 'Offline Kokoro (Free)', sapi: 'Windows Speech (SAPI)', custom: 'Custom API', fish: 'Fish Audio', gemini: 'Gemini', voicestudio: 'VoiceStudio' };
  function kokoroRows() {
    const k = state.kokoro ?? { ok: false, voices: [], voice: 'bm_george', speed: 1.0, speeds: [0.8, 0.9, 1.0, 1.15, 1.3], message: 'Built-in offline speech (Kokoro v1.0 + Whisper Small).' };
    const dl = k.download?.status === 'downloading';
    const status = dl ? `Downloading ${k.download.model || 'offline models'}…` : k.message || (k.ok ? 'Ready offline · Unlimited (no Ollama)' : 'Models not bundled yet');
    const allVoices = k.voices ?? [];
    const langMatch = (v) => ui.kokoroLang === 'all' ? true
      : ui.kokoroLang === 'en-US' ? v.lang === 'en-US'
      : ui.kokoroLang === 'en-GB' ? v.lang === 'en-GB'
      : v.lang === 'hi';
    const filteredVoices = allVoices.filter(langMatch);
    const shownVoices = filteredVoices.length ? filteredVoices : allVoices;
    const curSpeed = String(Number(k.speed) || 1.0);
    const speedPicks = [['0.8', '0.8x Slow'], ['0.9', '0.9x Calm'], ['1', '1.0x Normal'], ['1.15', '1.15x Brisk'], ['1.3', '1.3x Fast']];
    return [
      el('div', { className: 'setting' },
        el('span', {}, 'Built-in Local Speech (Free · EN + HI)', el('small', { className: k.ok ? 'ok' : 'late', textContent: status }),
          el('small', { className: 'wrap', textContent: `TTS: kokoro-multi-lang-v1_0 (${allVoices.length} EN/HI voices) · STT: sherpa-onnx-whisper-small` })),
        el('span', { className: 'row-btns' },
          k.ok ? btn('Test Voice', () => act('kokoro_test'), { kind: 'primary mini', k: 'kokoro_test' }) : null,
          !k.ok && !dl ? link('Download models', () => act('kokoro_download'), { k: 'kokoro_download' }) : null,
          link('Check', () => act('kokoro_check'), { k: 'kokoro_check' }))),
      allVoices.length ? el('div', { className: 'reveal', 'data-anim': 'kokoro-voice' },
        el('p', { className: 'sub', textContent: 'Voice Accent (English & Hindi Only)' }),
        picks('Voice language', [['all', `All (${allVoices.length})`], ['en-US', 'US English'], ['en-GB', 'British'], ['hi', 'Hindi']], ui.kokoroLang, (x) => { ui.kokoroLang = x; render(); }, 'kokoro-lang'),
        el('p', { className: 'sub', textContent: `Kokoro voice for ${state.name} (picking a voice plays a live sample)` }),
        el('span', { className: 'px field select' },
          el('select', { 'aria-label': 'Local Kokoro voice', 'data-k': 'kokorovoice', on: { change: (e) => act(`kokorovoice:${e.target.value}`) } },
            shownVoices.map((v) => el('option', { value: v.id, textContent: `${v.name} · ${v.style}`, selected: v.id === k.voice })))),
        el('p', { className: 'sub', textContent: 'Speech speed' }),
        picks('Kokoro speech speed', speedPicks, curSpeed, (x) => act(`kokorospeed:${x}`), 'kokorospeed')) : null,
    ];
  }
  function customVoiceRows() {
    const list = state.customVoiceApis ?? [];
    const activeId = state.customVoiceId || list[0]?.id || '';
    const v = ui.vadd;
    const field = (id, prop, label, o = {}) => el('span', { className: 'px field' }, el('input', {
      id, value: v[prop], 'aria-label': label, placeholder: o.placeholder ?? label, type: o.type ?? 'text', autocomplete: 'off', spellcheck: false, maxLength: o.max ?? 200,
      on: { input: (e) => { v[prop] = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') save(); } },
    }));
    const save = () => {
      if (!v.label.trim()) return $('cv-label')?.focus();
      if (!v.url.trim()) return $('cv-url')?.focus();
      if (document.activeElement?.tagName === 'INPUT') document.activeElement.blur();
      send({ type: 'panel_custom_voice_add', label: v.label.trim(), baseUrl: v.url.trim(), key: v.key.trim(), model: v.model.trim(), voice: v.voice.trim(), voices: v.voices.trim(), sttUrl: v.sttUrl.trim() });
      ui.vadd = { label: '', url: '', key: '', model: 'tts-1', voice: 'alloy', voices: '', sttUrl: '' };
      ui.vaddOpen = false;
    };
    return [
      list.length ? el('ul', { className: 'list', 'aria-label': 'Custom voice APIs' }, list.map((x) => {
        const picked = x.id === activeId;
        return el('li', { className: 'acct' },
          el('div', { className: 'setting' },
            el('span', { className: 'acct-name' }, x.label, picked ? el('span', { className: 'led on', role: 'img', 'aria-label': 'Active' }) : null,
              el('small', { textContent: `${x.model} · voice: ${x.voice} · ${x.baseUrl}` })),
            el('span', { className: 'row-btns' },
              picked ? null : link('Use', () => act(`customvoice:pick:${x.id}`), { k: `cv-use:${x.id}` }),
              armed('Remove', 'Confirm', `cv-rm:${x.id}`, `customvoice:remove:${x.id}`, `Remove ${x.label}`))),
          picked && x.voices?.length ? el('span', { className: 'px field select' },
            el('select', { 'aria-label': `Voice for ${x.label}`, 'data-k': `cv-v:${x.id}`, on: { change: (e) => act(`customvoice:voice:${x.id}:${e.target.value}`) } },
              x.voices.map((vn) => el('option', { value: vn, textContent: vn, selected: vn === x.voice })))) : null);
      })) : el('p', { className: 'empty', textContent: 'No custom voice APIs yet. Add any OpenAI-compatible TTS or Live Speech endpoint below.' }),
      el('div', { className: 'setting' },
        el('span', {}, 'Add custom voice / live speech API', el('small', { textContent: 'OpenAI TTS, Groq, ElevenLabs proxy, Kokoro-FastAPI, Speaches…' })),
        link(ui.vaddOpen ? 'Cancel' : 'Add API', () => { ui.vaddOpen = !ui.vaddOpen; render('cv-add-btn'); }, { k: 'cv-add-btn' })),
      ui.vaddOpen ? el('div', { className: 'addserver', 'data-anim': 'cv-form' },
        el('div', { className: 'keyform' }, field('cv-label', 'label', 'Voice API name', { placeholder: 'Name (e.g. Groq / Kokoro API)', max: 40 }), field('cv-url', 'url', 'TTS endpoint URL', { placeholder: 'https://api.openai.com/v1/audio/speech', max: 500 })),
        el('div', { className: 'keyform' }, field('cv-key', 'key', 'API key', { placeholder: 'API key (saved securely)', type: 'password', max: 1000 }), field('cv-model', 'model', 'Model', { placeholder: 'Model (e.g. tts-1)', max: 80 })),
        el('div', { className: 'keyform' }, field('cv-voice', 'voice', 'Default voice', { placeholder: 'Voice (e.g. alloy, bm_george)', max: 80 }), field('cv-voices', 'voices', 'Extra voices', { placeholder: 'Voices list (comma-separated)', max: 400 })),
        el('div', { className: 'keyform' }, field('cv-stt', 'sttUrl', 'Optional live/STT URL', { placeholder: 'Optional STT URL (e.g. /v1/audio/transcriptions)', max: 500 }), btn('Save API', save, { kind: 'primary', k: 'cv-save' }))) : null,
    ];
  }
  function speakingPage() {
    const vtabs = [['engine', 'Speech Engine'], ['listening', 'Listening & Wake'], ['privacy', 'Privacy Commands']];
    const vt = pageTab('speaking', vtabs);
    const head = el('div', { className: 'mhead' }, tabRow('Voice & Speech', 'voice-panel', vtabs, vt, (id) => { ui.tabs.speaking = id; }));
    if (vt === 'privacy') return [head, tabPanel('voice-panel', vt, privacyTab())];
    if (vt === 'listening') {
      const v = state.voice;
      if (!v) return [head, tabPanel('voice-panel', vt, [group('Listening', 'Voice input is handled locally via your microphone.', null)])];
      const needs = (hint) => (v.on ? hint : 'Turn on Voice control first');
      return [head, tabPanel('voice-panel', vt, [
        group('Live Voice Input', 'Tap Ctrl + Alt for continuous live streaming voice, or hold for push-to-talk.', null,
          toggle('Voice control', '', v.on, () => act('voice'), 'voice'),
          el('p', { className: 'sub', textContent: 'Speech Recognition (STT)' }),
          picks('STT Engine', [['whisper', 'Offline Whisper (Free)'], ['webspeech', 'Live Streaming (Instant)']], state.sttEngine ?? 'whisper', (x) => act(`stt:${x}`), 'stt-engine'),
          el('p', { className: 'sub', textContent: 'Spoken Language (What you speak)' }),
          el('span', { className: 'px field select' },
            el('select', { 'aria-label': 'Spoken Language', 'data-k': 'voicelang', on: { change: (e) => act(`voicelang:${e.target.value}`) } },
              [['auto', 'Auto (Any language)'], ['en', 'English'], ['hi', 'Hindi'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['ja', 'Japanese'], ['ko', 'Korean'], ['ar', 'Arabic'], ['pt', 'Portuguese'], ['zh', 'Chinese']]
                .map(([code, lbl]) => el('option', { value: code, textContent: lbl, selected: (state.voiceLang || 'auto') === code })))),
          micPicker(v),
          v.mac ? toggle('Mute Mac while talking', '', v.mute, () => act('mutetalk'), 'mutetalk') : null,
          v.mac && v.on ? speakPicker(v) : null),
        group('Hands-Free & Wake Word', null, null,
          toggle('Natural conversational flow', '', v.convoFlow !== false, () => act('convoflow'), 'convoflow', 'Stays listening naturally for ongoing tasks like drafting an email, while closing quietly after quick one-shot commands.'),
          toggle('Auto-listen after replies', '', v.autoListen, () => act('autolisten'), 'autolisten'),
          v.autoListen && v.listenChoices ? el('div', { className: 'reveal', 'data-anim': 'listen-more' },
            toggle('After every reply', '', v.listenEvery, () => act('listenevery'), 'listenevery'),
            el('p', { className: 'sub', textContent: 'Listen timeout' }),
            picks('Mic waits for you', v.listenChoices.map((s) => [String(s), `${s} s`]), String(v.listenSecs), (x) => act(`listensecs:${x}`), 'listensecs')) : null,
          toggle('Listen after reminders', '', v.snoozeListen, () => act('snoozelisten'), 'snoozelisten'),
          v.wake ? toggle(`Wake word (“Hey ${v.wakeName || state.name}”)`, '', v.wakeWord, () => act('wakeword'), 'wakeword') : null,
          v.wake ? el('div', { className: 'setting' }, el('span', {}, 'Wake word', el('small', { textContent: `Hey ${v.wakeName || state.name}` })),
            link('Change', () => act('wakename'), { k: 'wakename', aria: 'Change the wake word name' })) : null),
      ])];
    }
    const tts = TTS_NAMES[state.tts] ? state.tts : 'kokoro', T = TTS_NAMES[tts];
    const local = tts === 'voicestudio', kokoro = tts === 'kokoro', sapi = tts === 'sapi', custom = tts === 'custom';
    const hasKey = local || kokoro || sapi || (custom ? !!(state.customVoiceApis?.length) : !!state[`${tts}Key`]);
    const shared = tts === 'gemini' && hasKey && !!state.geminiShared;
    return [
      head,
      tabPanel('voice-panel', vt, [
        group('Voice Mode', null, null,
          picks('Voice mode', [['classic', 'Classic'], ['live', 'Live']], state.voiceMode ?? 'classic', (x) => act(`voicemode_${x}`), 'voicemode')),
        group('Spoken Replies', null, null,
          picks('Replies', [['text', 'Text only'], ['voice', 'Voice + text']], state.replies, (x) => {
            if (x === 'voice' && !hasKey) {
              if (custom) { ui.vaddOpen = true; render('cv-add-btn'); note('Add a Custom Voice API below to hear me talk.'); return; }
              ui.key = tts; render(`key-${tts}`); note(`Add a ${T} key to hear me talk.`); return;
            }
            act(`replies:${x}`);
          }, 'replies'),
          el('p', { className: 'sub', textContent: 'Speaking Language (AI voice & replies)' }),
          picks('Speaking Language', [['en', 'English'], ['hi', 'Hindi'], ['en-hi', 'English + Hindi']], state.speakLang || 'en', (x) => act(`speaklang:${x}`), 'speaklang'),
          el('p', { className: 'sub', textContent: 'Voice provider' }),
          picks('Voice provider', Object.entries(TTS_NAMES), tts, (x) => {
            if ((x === 'fish' || x === 'gemini') && !state[`${x}Key`]) { ui.key = x; note(`Add a ${TTS_NAMES[x]} key to hear me talk.`); }
            if (x === 'custom' && !(state.customVoiceApis?.length)) { ui.vaddOpen = true; }
            act(`tts:${x}`);
          }, 'tts'),
          kokoro ? el('div', { className: 'reveal', 'data-anim': 'kokoro' }, kokoroRows()) : null,
          sapi ? el('div', { className: 'reveal', 'data-anim': 'sapi' },
            el('div', { className: 'setting' }, el('span', {}, 'Windows Speech (SAPI / Web Speech)', el('small', { className: 'ok', textContent: 'Ready · Instant OS voices, zero API cost, zero extra downloads' })))) : null,
          custom ? el('div', { className: 'reveal', 'data-anim': 'custom-voice' }, customVoiceRows()) : null,
          local ? el('div', { className: 'reveal', 'data-anim': 'studio' }, studioRows()) : null,
          local ? el('div', { className: 'reveal', 'data-anim': 'studio-speak' },
            el('p', { className: 'sub', textContent: 'How much it speaks' }),
            picks('How much it speaks', [['short', 'Short'], ['medium', 'Medium'], ['full', 'Everything']], state.voice?.studioSpeak ?? 'short', (x) => act(`studiospeak_${x}`), 'studiospeak'),
            el('p', { className: 'why wrap', textContent: 'VoiceStudio is slow. The full answer always shows as text.' })) : null,
          tts === 'gemini' && hasKey && state.geminiVoices?.length ? el('div', { className: 'reveal', 'data-anim': 'gemini-voice' },
            el('p', { className: 'sub', textContent: `Voice for ${state.name}` }),
            el('span', { className: 'px field select' },
              el('select', { 'aria-label': 'Gemini voice', 'data-k': 'geminivoice', on: { change: (e) => act(`geminivoice:${e.target.value}`) } },
                state.geminiVoices.map((g) => el('option', { value: g.id, textContent: `${g.id} · ${g.style}`, selected: g.id === state.geminiVoice })))),
          ) : null,
          tts === 'gemini' && hasKey && state.geminiModels?.length ? el('div', { className: 'reveal', 'data-anim': 'gemini-model' },
            el('p', { className: 'sub', textContent: 'Voice model' }),
            picks('Voice model', state.geminiModels.map((c) => [c.id, c.name]), state.geminiModel, (x) => act(`geminimodel:${x}`), 'geminimodel',
              Object.fromEntries(state.geminiModels.map((c) => [c.id, `${GEMINI_WHY_LONG[c.id] ?? ''} ${geminiPrice(c)}`.trim()]))),
            el('p', { className: 'why', textContent: GEMINI_WHY[state.geminiModel] ?? '' }),
          ) : null,
          tts === 'fish' && state.replies === 'voice' && state.fishModels?.length ? el('div', { className: 'reveal', 'data-anim': 'fish-model' },
            el('p', { className: 'sub', textContent: 'Voice model' }),
            picks('Voice model', state.fishModels.map((c) => [c.id, c.name]), state.fishModel, (x) => act(`fishmodel:${x}`), 'fishmodel',
              Object.fromEntries(state.fishModels.map((c) => [c.id, `${WHY_LONG[c.id] ?? ''} ${price(c)}`.trim()]))),
            el('p', { className: `why${state.fishFree ? ' late' : ''}`, textContent: state.fishFree ? "No credit left, so it's on Fish's free tier" : WHY[state.fishModel] ?? '' }),
          ) : null,
          local || kokoro || sapi || custom ? null : el('div', { className: 'setting' },
            el('span', {}, `${T} key`, el('small', { textContent: shared ? 'Shared with AI Models' : hasKey ? `Saved in ${where()}` : 'Needed for spoken replies' })),
            el('span', { className: 'row-btns' },
              link(ui.key === tts ? 'Cancel' : shared ? 'Use another' : hasKey ? 'Change' : 'Add', () => toggleKey(tts), { k: `addkey:${tts}`, aria: hasKey ? `Change the ${T} key` : `Add a ${T} key` }),
              hasKey && !shared && ui.key !== tts ? armed('Remove', 'Confirm', `${tts}key-remove`, `${tts}key_remove`, `Remove the ${T} key`) : null)),
          local || kokoro || sapi || custom ? null : keyForm(tts, T, (key) => send({ type: `panel_${tts}key`, key }))),
      ]),
    ];
  }
  // Which mic I listen on (from #59, by overspend1): automatic (the system's default, or on a Mac the built-in mic while
  // that's a Bluetooth headset, which would drop to call-quality sound), or one picked here, kept while it's unplugged.
  function micPicker(v) {
    if (!v.mics?.length) return null;
    const gone = v.mic && !v.mics.some((m) => m.id === v.mic);
    return el('div', { className: 'reveal', 'data-anim': 'mic' },
      el('p', { className: 'sub', textContent: 'Microphone' }),
      el('span', { className: 'px field select' },
        el('select', { 'aria-label': 'Microphone', 'data-k': 'mic', on: { change: (e) => act(`mic:${e.target.value}`) } },
          el('option', { value: '', textContent: v.micAuto ? `Automatic (${v.micAuto})` : 'Automatic', selected: !v.mic }),
          v.mics.map((m) => el('option', { value: m.id, textContent: m.name, selected: m.id === v.mic })),
          gone ? el('option', { value: v.mic, textContent: 'Picked mic (unplugged, using automatic)', selected: true }) : null)));
  }
  // The language I listen for (macOS). 'auto' follows the Mac's own languages; a locale id names one. langOnline: true when
  // Apple's servers recognise it (the audio leaves this Mac); null when unknown, which is what Arabic and Hebrew do today.
  const SPEAK_LANGS = [['auto', 'Automatic (my Mac\'s languages)'], ['en-US', 'English'], ['ar-SA', 'العربية · Arabic'], ['he-IL', 'עברית · Hebrew'],
    ['es-ES', 'Español · Spanish'], ['fr-FR', 'Français · French'], ['de-DE', 'Deutsch · German'], ['it-IT', 'Italiano · Italian'],
    ['pt-BR', 'Português · Portuguese'], ['ja-JP', '日本語 · Japanese'], ['ko-KR', '한국어 · Korean'], ['zh-CN', '中文 · Chinese'], ['hi-IN', 'हिन्दी · Hindi']];
  const SPEAK_ONLINE = 'This language goes to Apple\'s servers. Add it under Dictation in System Settings to keep it on this Mac.';
  // The Speak in select, shown on a Mac while voice control is on, with the online hint under it when it applies.
  function speakPicker(v) {
    const lang = v.lang ?? 'auto';
    const online = v.langOnline === true || (['ar-SA', 'he-IL'].includes(lang) && v.langOnline == null);
    return el('div', { className: 'reveal', 'data-anim': 'speakin' },
      el('p', { className: 'sub', textContent: 'Speak in' }),
      el('p', { className: 'why wrap', textContent: 'The language you talk to me in.' }),
      el('span', { className: 'px field select' },
        el('select', { 'aria-label': 'Language I speak', 'data-k': 'speechlang', on: { change: (e) => act(`speechlang:${e.target.value}`) } },
          SPEAK_LANGS.map(([code, label]) => el('option', { value: code, textContent: label, dir: 'auto', selected: code === lang })))),
      online ? el('p', { className: 'why wrap', role: 'status', textContent: SPEAK_ONLINE }) : null);
  }
  // Wayland: the commands to bind to keys in the desktop's settings (no app may hold its own shortcuts there).
  // A command shows only after copying it failed, so it can be copied by hand.
  const BIND_ROWS = [['talk', 'Talk to me'], ['summon', 'Show or hide me'], ['ask', 'Ask me'], ['list', 'Your list'], ['panel', 'This panel']];
  // Talking to me, and when the mic opens without a key.
  function privacyTab() {
    const pr = state.privacy ?? { micMuted: false, aiMuted: false, screenHidden: false, commands: {}, labels: {} };
    const order = ['muteMic', 'muteAi', 'unmuteAi', 'hideScreen', 'showScreen', 'restCorner', 'comeBack'];
    return [
      group('Live privacy controls', 'Toggle directly or speak your commands below (prefixing my name like "Jarvis mute me" always works).', null,
        toggle('Mute my mic', pr.micMuted ? 'Mic is muted — I am not listening to voice input.' : 'Mic is active when you talk.', !!pr.micMuted, () => act('privacy:mic'), 'privacy-mic'),
        toggle('Mute AI voice', pr.aiMuted ? 'Muted — replying in text only.' : 'Spoken replies allowed.', !!pr.aiMuted, () => act('privacy:ai'), 'privacy-ai'),
        toggle('Hide screen from AI', pr.screenHidden ? 'Screen hidden — screenshots and window reads are blocked.' : 'AI can see your screen when you ask.', !!pr.screenHidden, () => act('privacy:screen'), 'privacy-screen')),
      group('Modifiable voice commands', 'Comma-separated spoken phrases that trigger each action immediately.', null,
        order.map((key) => {
          const meta = pr.labels?.[key] ?? { label: key, hint: '' };
          const saved = (pr.commands?.[key] ?? []).join(', ');
          const val = ui.privDraft[key] ?? saved;
          const save = () => {
            const text = (ui.privDraft[key] ?? saved).trim();
            delete ui.privDraft[key];
            if (document.activeElement?.tagName === 'INPUT') document.activeElement.blur();
            send({ type: 'panel_privacy_cmd', action: key, phrases: text });
          };
          return el('div', { className: 'slot' },
            el('div', { className: 'setting' }, el('span', {}, meta.label, el('small', { className: 'wrap', textContent: meta.hint }))),
            el('div', { className: 'keyform' },
              el('span', { className: 'px field' }, el('input', {
                id: `priv-${key}`, value: val, 'aria-label': `${meta.label} phrases`, placeholder: saved, type: 'text', autocomplete: 'off', spellcheck: false, maxLength: 300,
                on: { input: (e) => { ui.privDraft[key] = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') save(); } },
              })),
              btn('Save', save, { k: `priv-save:${key}` })));
        }),
        el('div', { className: 'links' }, link('Reset voice commands to defaults', () => { ui.privDraft = {}; act('privacy:reset'); }, { k: 'privacy-reset' }))),
    ];
  }
  function listeningPage() {
    const v = state.voice;
    if (!v) return [group('Listening', 'Voice input isn’t available on this computer.', null), ...privacyTab()];
    const needs = (hint) => (v.on ? hint : 'Needs Voice control on');
    const tabs = [['talking', 'Talking'], ['handsfree', 'Hands-free'], ['privacy', 'Privacy']], t = pageTab('listening', tabs);
    const head = el('div', { className: 'mhead' }, tabRow('Listening', 'listen-panel', tabs, t, (id) => { ui.tabs.listening = id; }));
    if (t === 'privacy') return [head, tabPanel('listen-panel', t, privacyTab())];
    return [head, tabPanel('listen-panel', t, t === 'talking'
      ? group(null, 'Speak instead of typing.', null,
        toggle('Voice control', v.download
          ? (v.download.status === 'downloading' ? `Downloading the voice model… ${v.download.pct}%` : v.download.status === 'error' ? 'The download failed' : `Needs a ${v.download.size} download`)
          : v.keys ? `Hold ${v.keys} to talk` : 'Press your talk shortcut to talk', v.on, () => act('voice'), 'voice'),
        v.download && v.download.status !== 'downloading' ? el('div', { className: 'links' }, link(v.download.status === 'error' ? 'Retry the download' : `Download (${v.download.size})`, () => act('voicedl'), { k: 'voicedl' })) : null,
        micPicker(v),
        v.mac ? toggle('Mute Mac while talking', 'Other sounds go quiet while you talk', v.mute, () => act('mutetalk'), 'mutetalk') : null,
        v.mac && v.on ? speakPicker(v) : null)
      : group(null, 'When the mic opens without a key.', null,
        toggle('Auto-listen', needs(v.listenEvery ? 'Mic opens after every spoken reply.' : 'Mic opens when I ask you something.'), v.autoListen, () => act('autolisten'), 'autolisten'),
        v.autoListen && v.listenChoices ? el('div', { className: 'reveal', 'data-anim': 'listen-more' },
          toggle('After every reply', needs('Not just questions, so you can keep talking.'), v.listenEvery, () => act('listenevery'), 'listenevery'),
          el('p', { className: 'sub', textContent: 'Mic waits for you' }),
          picks('Mic waits for you', v.listenChoices.map((s) => [String(s), `${s} s`]), String(v.listenSecs), (x) => act(`listensecs:${x}`), 'listensecs')) : null,
        toggle('Listen after reminders', needs('Mic opens after a reminder, so you can say “snooze 10 minutes”.'), v.snoozeListen, () => act('snoozelisten'), 'snoozelisten'),
        v.wake ? toggle('Wake word', needs(`Say “Hey ${v.wakeName || 'Jarvis'}” to talk. Mic stays on.`), v.wakeWord, () => act('wakeword'), 'wakeword') : null,
        v.wake ? el('div', { className: 'setting' }, el('span', {}, 'Wake word name', el('small', { textContent: `Hey ${v.wakeName || 'Jarvis'}` })),
          link('Change', () => act('wakename'), { k: 'wakename', aria: 'Change the wake word name' })) : null))];
  }
  // The keys that work from anywhere — EVERY hotkey (including Talk and Type to me) supports custom key recording!
  const SHORTCUT_LABELS = { talk: 'Talk to Catalaize', write: 'Type to me', summon: 'Show or hide orb', snap: 'Ask about an area', list: 'Your list' };
  function shortcutsPage() {
    const b = state.bind, sc = state.shortcuts, w = state.writeKeys;
    if (b) {
      return [group('Shortcuts', 'Add these as custom shortcuts in your keyboard settings, with any keys you like.', null,
        BIND_ROWS.filter(([k]) => b[k]).map(([k, label]) => el('div', { className: 'setting' },
          el('span', {}, label, ui.bindShown.has(k) ? el('small', { className: 'cmd', textContent: b[k] }) : null),
          link('Copy', () => send({ type: 'copy_bind', which: k }), { k: `bind-${k}`, aria: `Copy the command for ${label.toLowerCase()}` }))))];
    }
    if (!sc) return [group('Shortcuts', 'This computer doesn’t allow shortcuts that work from anywhere.', null)];
    const recTalk = ui.rec === 'talk', recWrite = ui.rec === 'write';
    return [
      sc.talk ? group('Talk Hotkey', 'Hold a modifier pair OR record any custom hotkey combo (e.g. Ctrl+Space, Alt+T) to wake to center & listen.', null,
        picks('Talk keys', sc.talk.pairs, sc.talk.custom ? '' : sc.talk.value, (x) => act(`talk:${x}`), 'talk',
          Object.fromEntries(sc.talk.pairs.map(([id, keys]) => [id, `Hold ${keys} to wake & talk.`]))),
        el('div', { className: `setting${recTalk ? ' recording' : ''}` },
          el('span', {}, 'Custom Talk hotkey', el('small', { textContent: recTalk ? 'Press your new key combo (Esc cancels)…' : sc.talk.custom ? `Active: ${sc.talk.custom}` : 'Not set (using modifier pair above)', 'aria-live': recTalk ? 'polite' : null })),
          el('span', { className: 'row-btns' },
            sc.talk.custom && !recTalk ? link('Clear', () => act('shortcut:talk:off'), { k: 'clear-talk' }) : null,
            link(recTalk ? 'Cancel' : 'Change', () => { ui.rec = recTalk ? null : 'talk'; render('rec-talk'); }, { k: 'rec-talk' })))) : null,
      sc.highlight ? group('Highlight', 'Hold two keys and move the cursor round something to show me.', null,
        el('div', { className: 'setting' }, el('span', {}, sc.highlight.words ?? 'Off',
          el('small', { className: 'wrap', textContent: sc.highlight.note })))) : null,
      w ? group('Type to Me Hotkey', 'Tap a modifier pair OR record any custom hotkey combo to open the quick type-to-ask bar.', null,
        picks('Type-to-ask keys', [...w.pairs, ['off', 'Off']], w.custom ? '' : w.value, (x) => act(`write:${x}`), 'write',
          Object.fromEntries([...w.pairs.map(([id, keys]) => [id, `Tap ${keys} together to type.`]), ['off', 'Modifier tap disabled.']])),
        el('div', { className: `setting${recWrite ? ' recording' : ''}` },
          el('span', {}, 'Custom Type-to-Me hotkey', el('small', { textContent: recWrite ? 'Press your new key combo (Esc cancels)…' : w.custom ? `Active: ${w.custom}` : 'Not set (using modifier pair / Off above)', 'aria-live': recWrite ? 'polite' : null })),
          el('span', { className: 'row-btns' },
            w.custom && !recWrite ? link('Clear', () => act('shortcut:write:off'), { k: 'clear-write' }) : null,
            link(recWrite ? 'Cancel' : 'Change', () => { ui.rec = recWrite ? null : 'write'; render('rec-write'); }, { k: 'rec-write' })))) : null,
      group('Other Global Hotkeys', 'Press Change, then press any modifier + key combination. Esc cancels.', null,
        sc.keys.map(({ id, words }) => {
          const rec = ui.rec === id, label = SHORTCUT_LABELS[id] ?? id;
          return el('div', { className: `setting${rec ? ' recording' : ''}` },
            el('span', {}, label, el('small', { textContent: rec ? 'Press the new keys…' : words, 'aria-live': rec ? 'polite' : null })),
            link(rec ? 'Cancel' : 'Change', () => { ui.rec = rec ? null : id; render(`rec-${id}`); }, { k: `rec-${id}`, aria: rec ? `Stop changing the keys for ${label.toLowerCase()}` : `Change the keys for ${label.toLowerCase()}` }));
        })),
    ];
  }
  // Things I do on my own through the day.
  function routinesTab() {
    const f = state.focus;
    return { body: [
      group(null, 'Things I do on my own through the day.', null,
        state.brief ? toggle('Morning briefing', 'The first time you talk to me each day, I start with what’s due.', state.brief.on, () => act('morningbrief'), 'morningbrief') : null,
        state.brief?.on && state.brief.canTodoist ? toggle('Include Todoist', 'I read your Todoist window (opening it if needed). Stay signed in.', state.brief.todoist, () => act('brieftodoist'), 'brieftodoist') : null,
        f ? el('div', { className: 'setting' },
          el('span', {}, f.until ? 'Focus block running' : 'Focus distractions',
            el('small', { className: 'wrap', textContent: f.until ? `Until ${new Date(f.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${f.task ? ` · ${f.task}` : ''}` : `Say “focus for 30 minutes”. I watch for: ${f.list.slice(0, 4).join(', ')}${f.list.length > 4 ? '…' : ''}` })),
          f.until ? link('Stop', () => act('focusstop'), { k: 'focusstop', aria: 'Stop the focus block' }) : link('Edit', () => act('distractions'), { k: 'distractions', aria: 'Edit the distraction list' })) : null),
      jobGroup(),
    ] };
  }
  // Work an agent does at set times. They're made by asking (schedule_job); here they're run, paused or removed.
  function jobGroup() {
    const jobs = state.jobs ?? [];
    return group('Scheduled jobs', 'Work an agent does for you at set times. Ask me to schedule one.', jobs.length || null,
      jobs.length ? el('ul', { className: 'list', 'aria-label': 'Scheduled jobs' }, jobs.map((j) => el('li', { className: 'item mem' },
        el('span', { className: 'text', dir: 'auto', title: j.title }, j.title,
          el('small', { textContent: `${j.next}${j.repeat ? ` · ↻ ${j.repeat}` : ''}` }),
          j.last ? el('small', { className: j.bad ? 'late' : '', textContent: j.last, title: j.last }) : null),
        el('span', { className: 'row-btns' },
          link('Run now', () => act(`job:run:${j.id}`), { k: `job:run:${j.id}`, aria: `Run ${j.title} now` }),
          link(j.paused ? 'Resume' : 'Pause', () => act(`job:${j.paused ? 'resume' : 'pause'}:${j.id}`), { k: `job:pause:${j.id}`, aria: `${j.paused ? 'Resume' : 'Pause'} ${j.title}` }),
          armed('Remove', 'Confirm', `job:remove:${j.id}`, `job:remove:${j.id}`, `Remove ${j.title}`))))) : el('p', { className: 'empty', textContent: 'No scheduled jobs yet.' }));
  }
  // ---------------------------------------------------------------- Connected Apps (Complete MCP Connection Pipeline)
  const CONN_STATE = {
    connected: (x) => `Connected · ${x.toolCount} tool${x.toolCount === 1 ? '' : 's'}`,
    'needs-login': () => 'Needs browser sign-in (OAuth)',
    'needs-key': (x) => `Needs key${x.error ? ` (${x.error.replace(/^needs /, '')})` : ''}`,
    error: (x) => `Not working: ${x.error ?? 'no answer'}`,
    off: () => 'Paused',
    connecting: () => 'Connecting…',
    idle: () => 'Ready to connect',
  };
  const splitCmdArgs = (str) => {
    const out = [], re = /"([^"]*)"|'([^']*)'|(\S+)/g;
    let m;
    while ((m = re.exec(String(str ?? ''))) !== null) out.push(m[1] ?? m[2] ?? m[3]);
    return out;
  };
  const parseKvLines = (text) => {
    const out = {};
    for (const line of String(text ?? '').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq <= 0) continue;
      const k = t.slice(0, eq).trim(), v = t.slice(eq + 1).trim();
      if (k && v) out[k] = v;
    }
    return out;
  };
  const deriveAppName = (c) => {
    const clean = String(c.name || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|[-_]+$/g, '').slice(0, 32);
    if (clean) return clean;
    if (c.mode === 'remote' && c.url) {
      try { return new URL(c.url.trim()).hostname.replace(/^(?:mcp|api|www)\./, '').split('.')[0].replace(/[^a-z0-9_-]+/g, '-').slice(0, 32) || 'remote-app'; } catch {}
    }
    if (c.mode === 'local') {
      const pkg = splitCmdArgs(c.args).find((a) => !a.startsWith('-'))?.split('/').pop()?.replace(/^server-|^mcp-|-mcp$|@.*$/g, '');
      return (pkg || c.command || 'local-app').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|[-_]+$/g, '').slice(0, 32) || 'local-app';
    }
    return 'custom-app';
  };
  const buildCustomPayload = () => {
    const c = ui.appCustom;
    const name = deriveAppName(c);
    const kv = parseKvLines(c.kv);
    if (c.mode === 'remote') {
      const headers = { ...kv }, secretHeaders = {};
      const tok = String(c.token || '').trim();
      if (c.auth === 'bearer' && tok) secretHeaders.Authorization = /^bearer\s/i.test(tok) ? tok : `Bearer ${tok}`;
      else if (c.auth === 'api-key' && tok) secretHeaders[String(c.headerName || 'X-API-Key').trim() || 'X-API-Key'] = tok;
      return {
        name, url: String(c.url || '').trim(),
        ...(c.transport !== 'auto' ? { transport: c.transport } : {}),
        headers, secretHeaders, autoLogin: c.auth === 'oauth',
      };
    }
    return {
      name, command: String(c.command || '').trim(), args: splitCmdArgs(c.args),
      env: kv, secretEnv: {},
    };
  };
  const AUTH_LABEL = { oauth: 'OAuth Sign-In', bearer: 'API Token', 'api-key': 'API Key', env: 'API Key', arg: 'Path / URL', none: 'Instant' };

  function connectionsTab() {
    const list = state.connections ?? [];
    const { box, nav } = paged('connections', list, (x) => {
      const bad = x.state === 'error' || x.state === 'needs-key' || x.state === 'needs-login';
      const inspecting = ui.appInspect === x.name;
      const editingKeys = ui.appKeys?.name === x.name;
      const keyFields = [...new Set([...(x.needsKey ?? []), ...(x.secretEnvKeys ?? []), ...(x.secretHeaderKeys ?? [])])];
      const tools = x.tools ?? [];
      return el('li', { className: 'acct' },
        el('div', { className: 'setting' },
          el('span', { id: `lbl-mcp-${x.name}` },
            el('span', { className: 'acct-name' }, x.name,
              x.state === 'connected' ? el('span', { className: 'led on', role: 'img', 'aria-label': 'Connected', 'data-tip': 'Connected' }) : null),
            el('small', { className: bad ? 'late' : '', textContent: (CONN_STATE[x.state] ?? CONN_STATE.idle)(x), title: x.where }),
            el('small', { className: 'cmd', textContent: x.where })),
          el('span', { className: 'row-btns' },
            x.state === 'needs-login' ? link('Sign in', () => act(`mcp:login:${x.name}`), { k: `mcp:login:${x.name}`, aria: `Sign in to ${x.name}` }) : null,
            (x.state === 'needs-key' || keyFields.length) ? link(editingKeys ? 'Close keys' : (x.state === 'needs-key' ? 'Add key' : 'Keys'), () => {
              ui.appKeys = editingKeys ? null : { name: x.name, vals: {} };
              render(`mcp:keys:${x.name}`);
            }, { k: `mcp:keys:${x.name}` }) : null,
            x.state === 'connected' && tools.length ? link(inspecting ? 'Hide tools' : `Tools (${tools.length})`, () => {
              ui.appInspect = inspecting ? null : x.name;
              render(`mcp:tools:${x.name}`);
            }, { k: `mcp:tools:${x.name}` }) : null,
            !x.native && x.enabled ? link('Reconnect', () => act(`mcp:reconnect:${x.name}`), { k: `mcp:reconnect:${x.name}` }) : null,
            armed('Remove', 'Confirm', `mcp:remove:${x.name}`, `mcp:remove:${x.name}`, `Remove ${x.name}`),
            el('button', { className: 'px switch', type: 'button', role: 'switch', 'aria-checked': String(!!x.enabled), 'aria-labelledby': `lbl-mcp-${x.name}`, 'data-k': `mcp:sw:${x.name}`,
              on: { click: () => act(`mcp:${x.enabled ? 'off' : 'on'}:${x.name}`) } }))),
        editingKeys ? el('div', { className: 'app-setup' },
          el('p', { className: 'sub', textContent: `Encrypted in ${where()} — never written to mcp.json.` }),
          ...(keyFields.length ? keyFields : ['Authorization']).map((k) => el('div', { className: 'keyform' },
            el('span', { className: 'px field' }, el('input', {
              type: 'password', autocomplete: 'off', spellcheck: false,
              placeholder: `Paste new value for ${k}`,
              value: ui.appKeys.vals[k] || '',
              on: { input: (e) => { ui.appKeys.vals[k] = e.target.value; } },
            })))),
          el('div', { className: 'links' },
            btn('Save & Reconnect', () => {
              const secretEnv = {}, secretHeaders = {};
              const hSet = new Set(x.secretHeaderKeys ?? []);
              for (const [k, v] of Object.entries(ui.appKeys.vals)) {
                const val = String(v || '').trim();
                if (!val) continue;
                if (x.remote || hSet.has(k) || /^authorization$/i.test(k)) {
                  secretHeaders[k] = /^authorization$/i.test(k) && !/^bearer\s/i.test(val) ? `Bearer ${val}` : val;
                } else secretEnv[k] = val;
              }
              send({ type: 'panel_mcp_keys', name: x.name, secretEnv, secretHeaders });
              ui.appKeys = null; render();
            }, { kind: 'primary mini', k: `mcp:savekeys:${x.name}` }),
            link('Cancel', () => { ui.appKeys = null; render(); }))) : null,
        inspecting ? el('div', { className: 'tool-drawer' },
          tools.map((t) => el('div', { className: 'tool-row' },
            el('div', { className: 'tool-head' },
              el('span', { className: 'tool-name', textContent: t.name }),
              el('span', { className: `app-badge ${t.destructive ? 'warn' : t.readOnly ? 'ok' : ''}`, textContent: t.destructive ? 'Ask Always' : t.readOnly ? 'Read-Only' : 'Action' })),
            t.description ? el('span', { className: 'tool-desc', textContent: t.description }) : null))) : null);
    }, { label: 'Connected Apps', empty: 'No apps connected yet. Pick one from App Directory or add any custom MCP server!' });
    return {
      body: [el('div', { className: 'group paged' }, box)],
      foot: foot(el('div', { className: 'links' },
        btn('Browse App Directory', () => { ui.appsTab = 'catalog'; render(); }, { kind: 'primary mini', k: 'apps-go-catalog' }),
        btn('Connect Custom App', () => { ui.appsTab = 'custom'; render(); }, { kind: 'ghost mini', k: 'apps-go-custom' })), nav),
    };
  }

  function appDirectoryTab() {
    const catalog = state.appCatalog ?? [];
    const connectedNames = new Set((state.connections ?? []).map((c) => c.name));
    const cats = ['All', ...new Set(catalog.map((a) => a.category))];

    const launchCatalogApp = (app, vals = {}, probeOnly = false) => {
      if (app.native) {
        act(`mcp:native_add:${app.id}`);
        ui.appSetup = null;
        return;
      }
      const payload = { name: app.id, autoLogin: app.auth === 'oauth' };
      if (app.mode === 'remote') {
        payload.url = app.url;
        if (app.transport) payload.transport = app.transport;
        if (app.auth === 'bearer' && app.headerKey) {
          const tok = String(vals[app.headerKey] || '').trim();
          if (!tok) { note(`Paste your ${app.keyLabel || 'token'} first.`, true); return; }
          payload.secretHeaders = { [app.headerKey]: /^bearer\s/i.test(tok) ? tok : `Bearer ${tok}` };
        }
      } else {
        payload.command = app.command;
        payload.args = [...(app.args ?? [])];
        if (app.auth === 'arg' && app.argPrompt) {
          const argVal = String(vals.__arg || '').trim();
          if (!argVal) { note(`Enter ${app.argPrompt.label} first.`, true); return; }
          payload.args.push(argVal);
        }
        if (app.auth === 'env' && app.envKeys) {
          payload.env = {}; payload.secretEnv = {};
          for (const ek of app.envKeys) {
            const v = String(vals[ek.key] || '').trim();
            if (!v) { note(`Enter ${ek.label || ek.key} first.`, true); return; }
            if (ek.secret) payload.secretEnv[ek.key] = v; else payload.env[ek.key] = v;
          }
        }
      }
      send({ type: probeOnly ? 'panel_mcp_probe' : 'panel_mcp_add', ...payload });
      if (!probeOnly) { ui.appSetup = null; ui.appsTab = 'connected'; render(); }
    };

    const renderAppCards = () => {
      const q = ui.appQ.trim().toLowerCase();
      const shown = catalog.filter((a) => (ui.appCat === 'All' || a.category === ui.appCat)
        && (!q || `${a.name} ${a.id} ${a.category} ${a.desc}`.toLowerCase().includes(q)));
      if (!shown.length) return [el('p', { className: 'empty', textContent: `No apps match "${ui.appQ.trim()}". Use the Custom App tab to connect any MCP server!` })];
      return shown.map((app) => {
        const isAdded = connectedNames.has(app.id);
        const isOpen = ui.appSetup?.id === app.id;
        return el('div', { className: `app-card${isAdded ? ' connected' : ''}` },
          el('div', { className: 'app-card-top' },
            el('span', { className: 'app-card-name', textContent: app.name }),
            el('span', { className: `app-badge ${isAdded ? 'ok' : ''}`, textContent: isAdded ? 'Connected' : (AUTH_LABEL[app.auth] ?? app.mode) })),
          el('p', { className: 'app-card-desc', textContent: app.desc }),
          el('div', { className: 'app-card-foot' },
            el('small', { textContent: app.category }),
            isAdded ? link('Manage', () => { ui.appsTab = 'connected'; render(); }, { k: `cat-mgr:${app.id}` })
              : btn(isOpen ? 'Close' : (app.auth === 'none' || app.auth === 'oauth' ? 'Connect' : 'Setup…'), () => {
                if (app.auth === 'none' || app.auth === 'oauth') { launchCatalogApp(app); return; }
                ui.appSetup = isOpen ? null : { id: app.id, vals: {} };
                render(`cat-btn:${app.id}`);
              }, { kind: isOpen ? 'ghost mini' : 'primary mini', k: `cat-btn:${app.id}` })),
          isOpen ? el('div', { className: 'app-setup' },
            app.hint ? el('p', { className: 'why wrap', textContent: app.hint }) : null,
            app.auth === 'bearer' && app.headerKey ? el('span', { className: 'px field' }, el('input', {
              type: 'password', autocomplete: 'off', spellcheck: false, placeholder: app.keyLabel || 'Paste API token',
              value: ui.appSetup.vals[app.headerKey] || '',
              on: { input: (e) => { ui.appSetup.vals[app.headerKey] = e.target.value; } },
            })) : null,
            app.auth === 'arg' && app.argPrompt ? el('div', { className: 'keyform' },
              el('span', { className: 'px field' }, el('input', {
                type: 'text', autocomplete: 'off', spellcheck: false, placeholder: app.argPrompt.placeholder,
                value: ui.appSetup.vals.__arg || '',
                on: { input: (e) => { ui.appSetup.vals.__arg = e.target.value; } },
              })),
              app.argPrompt.folder ? link('Browse…', async () => {
                const dir = await pickFor(app.argPrompt.label, ui.appSetup.vals.__arg || null);
                if (dir) { ui.appSetup.vals.__arg = dir; render(); }
              }) : null) : null,
            ...(app.auth === 'env' && app.envKeys ? app.envKeys.map((ek) => el('span', { className: 'px field' }, el('input', {
              type: ek.secret ? 'password' : 'text', autocomplete: 'off', spellcheck: false, placeholder: ek.label || ek.key,
              value: ui.appSetup.vals[ek.key] || '',
              on: { input: (e) => { ui.appSetup.vals[ek.key] = e.target.value; } },
            }))) : []),
            el('div', { className: 'links' },
              btn('Test', () => launchCatalogApp(app, ui.appSetup.vals, true), { kind: 'ghost mini', k: `cat-test:${app.id}` }),
              btn('Connect App', () => launchCatalogApp(app, ui.appSetup.vals, false), { kind: 'primary mini', k: `cat-go:${app.id}` }))) : null);
      });
    };

    const pr = state.mcpProbe;
    return [
      group('Music, Google & Popular Apps', '1-click built-in music controls (Spotify, JioSaavn, Amazon Music, YouTube Music), Google apps (Gmail, Drive, Photos, Calendar), and verified OAuth apps.', null,
        picks('App category', cats.map((c) => [c, c]), ui.appCat, (c) => { ui.appCat = c; render(); }, 'app-cat'),
        el('div', { className: 'keyform' },
          el('span', { className: 'px field' }, el('input', {
            type: 'search', id: 'find-apps', placeholder: 'Search Spotify, JioSaavn, Gmail, Drive, Photos, Zapier, Notion…', value: ui.appQ, autocomplete: 'off', spellcheck: false,
            on: {
              input: (e) => { ui.appQ = e.target.value; const g = $('app-catalog-grid'); if (g) g.replaceChildren(...renderAppCards()); },
              keydown: (e) => { if (e.key === 'Escape' && ui.appQ) { e.preventDefault(); e.stopPropagation(); e.target.value = ui.appQ = ''; const g = $('app-catalog-grid'); if (g) g.replaceChildren(...renderAppCards()); } },
            },
          })))),
      pr ? el('div', { className: `mcp-probe-banner ${pr.ok || pr.requiresAuth ? 'ok' : pr.testing ? '' : 'bad'}` },
        pr.testing ? `Testing ${pr.name}…` : pr.ok ? `✓ ${pr.name} reachable — ${pr.toolCount} tools ready` : pr.requiresAuth ? `✓ ${pr.name} reachable — requires browser OAuth sign-in` : `✕ ${pr.name}: ${pr.error}`) : null,
      el('div', { className: 'app-grid', id: 'app-catalog-grid' }, renderAppCards()),
    ];
  }

  function customAppTab() {
    const c = ui.appCustom, pr = state.mcpProbe;
    return [
      group('Connect Any Custom App (Universal MCP Pipeline)', 'Connect any remote HTTPS / localhost MCP server OR any local CLI / npx / uvx / docker MCP server. All credentials are stored encrypted.', null,
        picks('Connection type', [['remote', 'Remote Server (URL)'], ['local', 'Local App (Command / Stdio)']], c.mode, (m) => { c.mode = m; render(); }, 'mcp-custom-mode'),
        el('div', { className: 'app-form' },
          el('div', { className: 'app-form-row' },
            el('div', {},
              el('span', { className: 'app-field-label', textContent: 'App ID / Name' }),
              el('span', { className: 'px field' }, el('input', {
                type: 'text', placeholder: 'e.g. my-crm, hubspot, internal-api', value: c.name, maxLength: 32,
                on: { input: (e) => { c.name = e.target.value; } },
              }))),
            c.mode === 'remote' ? el('div', {},
              el('span', { className: 'app-field-label', textContent: 'Transport' }),
              el('span', { className: 'px field select' }, el('select', {
                value: c.transport, on: { change: (e) => { c.transport = e.target.value; } },
              }, el('option', { value: 'auto', textContent: 'Auto (Streamable HTTP -> SSE)' }), el('option', { value: 'http', textContent: 'Streamable HTTP' }), el('option', { value: 'sse', textContent: 'SSE (Server-Sent Events)' })))) : null),
          ...(c.mode === 'remote' ? [
            el('div', {},
              el('span', { className: 'app-field-label', textContent: 'MCP Server Endpoint URL' }),
              el('span', { className: 'px field' }, el('input', {
                type: 'url', placeholder: 'https://mcp.example.com/mcp  (or http://localhost:3000/mcp)', value: c.url,
                on: { input: (e) => { c.url = e.target.value; } },
              }))),
            el('div', {},
              el('span', { className: 'app-field-label', textContent: 'Authentication' }),
              picks('Remote Auth', [['oauth', 'OAuth 2.1 (Browser)'], ['bearer', 'Bearer Token'], ['api-key', 'API Key Header'], ['none', 'No Auth']], c.auth, (a) => { c.auth = a; render(); }, 'mcp-custom-auth')),
            c.auth === 'bearer' || c.auth === 'api-key' ? el('div', { className: 'app-form-row' },
              c.auth === 'api-key' ? el('div', {},
                el('span', { className: 'app-field-label', textContent: 'Header Name' }),
                el('span', { className: 'px field' }, el('input', {
                  type: 'text', placeholder: 'X-API-Key', value: c.headerName,
                  on: { input: (e) => { c.headerName = e.target.value; } },
                }))) : null,
              el('div', {},
                el('span', { className: 'app-field-label', textContent: c.auth === 'bearer' ? 'Bearer Token (encrypted)' : 'API Key (encrypted)' }),
                el('span', { className: 'px field' }, el('input', {
                  type: 'password', autocomplete: 'off', spellcheck: false, placeholder: 'Paste token or key…', value: c.token,
                  on: { input: (e) => { c.token = e.target.value; } },
                })))) : null,
            el('div', {},
              el('span', { className: 'app-field-label', textContent: 'Extra Headers (optional, one KEY=VALUE per line)' }),
              el('textarea', {
                className: 'mcp-textarea', placeholder: 'X-Workspace-Id=ws_12345', value: c.kv,
                on: { input: (e) => { c.kv = e.target.value; } },
              })),
          ] : [
            el('div', { className: 'app-form-row' },
              el('div', {},
                el('span', { className: 'app-field-label', textContent: 'Command (npx, uvx, docker, executable)' }),
                el('span', { className: 'px field' }, el('input', {
                  type: 'text', placeholder: 'npx', value: c.command,
                  on: { input: (e) => { c.command = e.target.value; } },
                }))),
              el('div', {},
                el('span', { className: 'app-field-label', textContent: 'Arguments' }),
                el('span', { className: 'px field' }, el('input', {
                  type: 'text', placeholder: '-y @scope/my-mcp-server --flag value', value: c.args,
                  on: { input: (e) => { c.args = e.target.value; } },
                })))),
            el('div', {},
              el('span', { className: 'app-field-label', textContent: 'Environment Variables & API Keys (one KEY=VALUE per line — keys auto-encrypted)' }),
              el('textarea', {
                className: 'mcp-textarea', placeholder: 'MY_APP_API_KEY=sk_live_...\nMY_REGION=us-east-1', value: c.kv,
                on: { input: (e) => { c.kv = e.target.value; } },
              })),
          ]),
          pr ? el('div', { className: `mcp-probe-banner ${pr.ok || pr.requiresAuth ? 'ok' : pr.testing ? '' : 'bad'}` },
            pr.testing ? `Testing ${pr.name}…` : pr.ok ? `✓ Live test succeeded — discovered ${pr.toolCount} tool${pr.toolCount === 1 ? '' : 's'}!` : pr.requiresAuth ? `✓ Server reachable — ready for browser OAuth sign-in when you click Connect App.` : `✕ ${pr.error}`) : null,
          el('div', { className: 'links' },
            btn('Test Connection', () => send({ type: 'panel_mcp_probe', ...buildCustomPayload() }), { kind: 'ghost mini', k: 'mcp-custom-test' }),
            btn('Connect App', () => {
              const p = buildCustomPayload();
              if (c.mode === 'remote' && !p.url) { note('Enter the MCP Server Endpoint URL first.', true); return; }
              if (c.mode === 'local' && !p.command) { note('Enter the command (e.g. npx, uvx, docker) first.', true); return; }
              send({ type: 'panel_mcp_add', ...p });
              c.name = ''; c.url = ''; c.token = ''; c.args = ''; c.kv = '';
              ui.appsTab = 'connected'; render();
            }, { kind: 'primary mini', k: 'mcp-custom-save' })))),
    ];
  }

  function importJsonTab() {
    const detected = state.appImportable ?? [];
    const bySource = new Map();
    for (const item of detected) {
      if (!bySource.has(item.source)) bySource.set(item.source, { label: item.sourceLabel, items: [] });
      bySource.get(item.source).items.push(item);
    }
    return [
      group('Auto-Detected Apps on This PC', 'Import connections already configured in Claude Desktop, Cursor, Windsurf, VS Code, or GG Coder. Tokens are migrated into encrypted storage.', detected.length || null,
        bySource.size ? [...bySource.entries()].map(([src, grp]) => {
          const pendingCount = grp.items.filter((x) => !x.alreadyAdded).length;
          return el('div', { className: 'group' },
            el('div', { className: 'spread' },
              el('strong', { textContent: `${grp.label} (${grp.items.length})` }),
              pendingCount ? link(`Import all (${pendingCount})`, () => send({ type: 'panel_mcp_import', source: src, all: true }), { k: `imp-all:${src}` }) : el('small', { textContent: 'All imported' })),
            el('ul', { className: 'list' }, grp.items.map((x) => el('li', { className: 'item mem' },
              el('span', { className: 'text' }, x.name, el('small', { className: 'cmd', textContent: x.where })),
              el('span', { className: 'row-btns' },
                x.alreadyAdded ? el('span', { className: 'app-badge ok', textContent: 'Connected' })
                  : link('Import', () => send({ type: 'panel_mcp_import', source: src, name: x.name }), { k: `imp:${src}:${x.name}` }))))));
        }) : el('p', { className: 'empty', textContent: 'No existing MCP configs detected in Claude Desktop, Cursor, Windsurf, VS Code, or GG Coder.' })),
      group('Paste Any MCP JSON Config', 'Copy the standard {"mcpServers": {...}} or VS Code {"servers": {...}} snippet from any app\'s documentation and connect in one click.', null,
        el('textarea', {
          className: 'mcp-textarea',
          placeholder: '{\n  "mcpServers": {\n    "my-app": {\n      "url": "https://mcp.example.com/mcp",\n      "headers": { "Authorization": "Bearer YOUR_TOKEN" }\n    }\n  }\n}',
          value: ui.appJson,
          on: { input: (e) => { ui.appJson = e.target.value; } },
        }),
        el('div', { className: 'links' },
          btn('Connect from JSON', () => {
            if (!ui.appJson.trim()) { note('Paste a valid MCP JSON snippet first.', true); return; }
            send({ type: 'panel_mcp_json', json: ui.appJson });
            ui.appJson = ''; ui.appsTab = 'connected'; render();
          }, { kind: 'primary mini', k: 'mcp-json-go' }))),
    ];
  }

  function appsPage() {
    const tabs = [['connected', `Connected (${(state.connections ?? []).length})`], ['catalog', 'App Directory'], ['custom', 'Custom App'], ['import', 'Import / JSON']];
    const on = tabs.some(([k]) => k === ui.appsTab) ? ui.appsTab : 'connected';
    const head = el('div', { className: 'mhead' },
      tabRow('Connected Apps', 'apps-panel', tabs, on, (id) => { ui.appsTab = id; }));
    if (on === 'connected') {
      const { body, foot: end } = connectionsTab();
      return [head, tabPanel('apps-panel', on, ...body), end];
    }
    const content = on === 'catalog' ? appDirectoryTab() : on === 'custom' ? customAppTab() : importJsonTab();
    return [head, tabPanel('apps-panel', on, ...content)];
  }
  // System: Companion & Safety, Granular App/Website/Folder Permissions, and Shortcuts & Help.
  function generalPage() {
    const stabs = [['system', 'Companion & Safety'], ['permissions', 'Permissions'], ['shortcuts', 'Shortcuts & Help']];
    const st = pageTab('general', stabs);
    const head = el('div', { className: 'mhead' }, tabRow('System', 'sys-panel', stabs, st, (id) => { ui.tabs.general = id; }));
    if (st === 'permissions') {
      const pm = state.permissions ?? { mode: 'blacklist', rules: [] };
      const pKind = ui.privDraft.permKind || 'app';
      const pPat = ui.privDraft.permPat || '';
      const pLvl = ui.privDraft.permLvl || 'full';
      const addRule = () => {
        const pat = String(ui.privDraft.permPat || '').trim();
        if (!pat) { note('Enter an app name, domain, or folder path first.', true); return; }
        send({ type: 'panel_perm_rule', kind: pKind, pattern: pat, label: pat, level: pLvl });
        ui.privDraft.permPat = '';
        render();
      };
      const LVLS = [['full', 'Full Access'], ['read', 'Read-Only'], ['ask', 'Ask First'], ['block', 'Blacklisted']];
      return [head, tabPanel('sys-panel', st, [
        group('Boundary Mode', 'Enforced deterministically in code outside the LLM so your rules can never be bypassed.', null,
          picks('Permission mode', [['blacklist', 'Smart Blacklist (Full PC Freedom)'], ['whitelist', 'Strict Whitelist (Lockdown)']], pm.mode || 'blacklist', (v) => act(`perm:mode:${v}`), 'perm-mode')),
        group('Add App, Website or Folder Rule', null, null,
          picks('Target type', [['app', 'App'], ['site', 'Website'], ['folder', 'Folder']], pKind, (v) => { ui.privDraft.permKind = v; render(); }, 'perm-kind'),
          el('div', { className: 'ask-inline' },
            el('span', { className: 'px field' }, el('input', { value: pPat, placeholder: pKind === 'site' ? 'e.g. mail.google.com or *bank*' : pKind === 'folder' ? 'e.g. C:/Users/Pingaksh/Projects' : 'e.g. spotify, code, notepad', 'aria-label': 'Permission target', on: { input: (e) => { ui.privDraft.permPat = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') addRule(); } } })),
            el('span', { className: 'px field select' }, el('select', { 'aria-label': 'Trust level', on: { change: (e) => { ui.privDraft.permLvl = e.target.value; } } },
              LVLS.map(([id, lbl]) => el('option', { value: id, textContent: lbl, selected: pLvl === id })))),
            btn('Add Rule', addRule, { kind: 'primary mini', k: 'perm-add' }))),
        group(`Active Boundary Rules (${(pm.rules ?? []).length})`, null, null,
          el('ul', { className: 'list', 'aria-label': 'Permission rules' }, (pm.rules ?? []).map((r) =>
            el('li', { className: 'item mem' },
              el('span', { className: 'text' },
                el('span', { className: 'tool-head' },
                  el('strong', { textContent: r.label }),
                  el('span', { className: 'app-badge', textContent: r.kind.toUpperCase() })),
                el('small', { className: 'cmd', textContent: r.pattern })),
              el('span', { className: 'row-btns' },
                el('span', { className: 'px field select' }, el('select', {
                  'aria-label': `Trust level for ${r.label}`, 'data-k': `plvl:${r.id}`,
                  on: { change: (e) => send({ type: 'panel_perm_level', id: r.id, level: e.target.value }) },
                }, LVLS.map(([id, lbl]) => el('option', { value: id, textContent: lbl, selected: r.level === id })))),
                !r.builtin ? link('Remove', () => act(`perm:del:${r.id}`), { k: `pdel:${r.id}` }) : null)))),
          el('div', { className: 'links' }, armed('Reset permissions to defaults', 'Confirm reset', 'perm-rst', 'perm:reset', 'Reset all permission rules'))),
      ])];
    }
    if (st === 'shortcuts') {
      return [head, tabPanel('sys-panel', st, [
        ...shortcutsPage(),
        group('Windows Integration & Help', null, null,
          el('div', { className: 'links' },
            link('Re-run Onboarding Wizard', () => act('reopen_onboarding'), { k: 'reopen-ob' }),
            link('Open Windows App Settings', () => send({ type: 'panel_open_win_settings', page: 'apps' }), { k: 'win-apps' }),
            link('Windows Mic Privacy', () => send({ type: 'panel_open_win_settings', page: 'mic' }), { k: 'win-mic' }),
            link('Show logs', () => act('logs'), { k: 'logs' }),
            link('Save diagnostics', () => act('diagnostics'), { k: 'diagnostics', aria: 'Save a diagnostics file to send when something goes wrong' }),
            state.problem ? link('Copy last error', copyProblem, { k: 'copy-problem' }) : null)),
      ])];
    }
    const restMins = String(Number.isFinite(Number(state.restTimeoutMin)) ? Number(state.restTimeoutMin) : 5);
    const oa = state.orbActions ?? { rightClick: 'menu', middleClick: 'mute' };
    return [
      head,
      tabPanel('sys-panel', st, [
        group('Orb & Behavior', null, null,
          el('p', { className: 'sub', textContent: 'Movement' }),
          picks('Orb movement', [['autonomous', 'Autonomous Roaming'], ['cursor', 'Cursor Follow']], state.roamMode ?? 'autonomous', (x) => act(`roam:${x}`), 'roam-mode'),
          el('p', { className: 'sub', textContent: 'Auto-rest timer' }),
          picks('Auto-rest timer', [['5', '5 min'], ['10', '10 min'], ['15', '15 min'], ['30', '30 min'], ['0', 'Never']], restMins, (x) => act(`rest_timeout:${x}`), 'rest-timeout'),
          el('p', { className: 'sub', textContent: 'Orb Right-Click' }),
          picks('Orb Right-Click', [['menu', 'Quick Menu'], ['toggle_mode', 'Live / Text'], ['sleep', 'Sleep / Wake']], oa.rightClick || 'menu', (x) => act(`orb_rclick:${x}`), 'orb-rclick'),
          el('p', { className: 'sub', textContent: 'Orb Middle-Click' }),
          picks('Orb Middle-Click', [['mute', 'Mute / Unmute'], ['toggle_mode', 'Live / Text'], ['sleep', 'Sleep / Wake']], oa.middleClick || 'mute', (x) => act(`orb_mclick:${x}`), 'orb-mclick'),
          toggle('Sound effects', '', state.sound, () => act('sound'), 'sound'),
          state.gameMode != null ? toggle('Game mode', '', state.gameMode, () => act('gamemode'), 'gamemode', 'Moves to a calm edge panel automatically during fullscreen games.') : null,
          state.login ? toggle('Open at login', '', state.login.on, () => act('login'), 'login') : null),
        group('Vision, Performance & Safety', null, null,
          toggle('Low-VRAM GPU mode (4–6 GB)', '', state.lowVram !== false, () => act('lowvram'), 'sys-lowvram', 'Runs voice & STT strictly on CPU and caps Ollama context to 6k tokens so 4–6 GB GPUs (RTX 3050) never overflow VRAM.'),
          toggle('Allow file edits & PC control', '', state.actions, () => act('actions'), 'actions'),
          toggle('1 FPS screen vision', '', !!state.vision?.on, () => act('livevision'), 'livevision', 'Sees your screen at 1 FPS in RAM only. Auto-skips password managers and hidden screens; risky actions always ask approval.'),
          state.actions ? toggle('Skip routine confirmations', '', state.skipAllow, () => act('skipallow'), 'skipallow', 'Skips Allow prompts for routine steps. Financial, account, publishing & security actions always ask you first.') : null,
          state.learnSkills != null ? toggle('Auto-learn skills', '', state.learnSkills, () => act('learnskills'), 'learnskills') : null),
      ]),
    ];
  }

  // ---------------------------------------------------------------- Reimagined Zero-Bloat Account Page (v3.3.1–v3.3.3)
  // 3 clean tabs: Overview & Avatar (20 Techy 256x256 Avatars + Custom Upload), Living Dossier, AI Memory Vault.
  const PROFILE_COLORS = ['#ffd644', '#58b8ff', '#ff9e3b', '#ff6fa5', '#42e098', '#c07bff'];
  const ROLE_PRESETS = ['Developer', 'Student', 'Designer', 'Founder', 'Creator', 'Researcher'];
  function ensureProfDraft() {
    if (!ui.profDraft) {
      const p = state.profile ?? {};
      ui.profDraft = {
        name: p.name || '', handle: p.handle || '', role: p.role || '', bio: p.bio || '',
        color: p.color || '#ffd644', avatarId: p.avatarId || 'cyber-core', avatarImage: p.avatarImage || '',
      };
    }
    return ui.profDraft;
  }
  function profilePage() {
    const d = ensureProfDraft();
    const pr = state.privacy ?? {};
    const dos = state.dossier ?? { identity: {}, emotions: [], style: [], aesthetics: [], choices: [], interests: [], likes: [], dislikes: [], observations: 0 };
    const idn = dos.identity ?? {};
    const ptabs = [['overview', 'Account & Avatar'], ['dossier', 'Living Dossier'], ['vault', 'AI Memory Vault']];
    const pt = pageTab('profile', ptabs);
    const head = el('div', { className: 'mhead' }, tabRow('Account', 'prof-panel', ptabs, pt, (id) => { ui.tabs.profile = id; }));
    const avSrc = d.avatarImage || window.CatalaizeAvatars?.renderAvatarDataUri?.(d.avatarId || 'apex-catalyst') || '';
    const saveProf = (patch = {}) => {
      if (document.activeElement?.tagName === 'INPUT') document.activeElement.blur();
      const merged = { ...d, ...patch };
      ui.profDraft = merged;
      send({ type: 'panel_profile', profile: merged });
      ui.profDraft = null;
    };

    if (pt === 'dossier') {
      const dDraft = ui.privDraft.dossierId ?? { name: idn.name || d.name || '', age: idn.age || '', profession: idn.profession || d.role || '', city: idn.city || '', timezone: idn.timezone || '' };
      ui.privDraft.dossierId = dDraft;
      const saveId = () => { send({ type: 'panel_dossier_identity', identity: { ...dDraft } }); delete ui.privDraft.dossierId; };
      const cats = [
        ['interests', 'Interests & Topics'],
        ['style', 'Communication Style'],
        ['aesthetics', 'Aesthetics & Vibe'],
        ['emotions', 'Emotions & Energy'],
        ['choices', 'Choices & Decisions'],
        ['likes', 'Likes & Resonances'],
        ['dislikes', 'Dislikes & Avoids'],
      ];
      const chipCard = (key, title) => {
        const list = dos[key] ?? [];
        const addKey = `dos_add_${key}`;
        const addVal = ui.privDraft[addKey] ?? '';
        const pushTag = () => {
          const val = String(ui.privDraft[addKey] || '').trim();
          if (!val) return;
          ui.privDraft[addKey] = '';
          send({ type: 'panel_dossier_tag', category: key, value: val });
          render();
        };
        return el('div', { className: 'dossier-card' },
          el('h4', { textContent: title }),
          el('div', { className: 'chip-wrap' },
            list.length ? list.map((item, idx) => el('span', { className: 'd-chip' },
              el('span', { textContent: item }),
              el('button', { type: 'button', textContent: '×', 'aria-label': `Remove ${item}`, on: { click: () => act(`dossier:del:${key}:${idx}`) } })))
              : el('small', { textContent: 'Learned automatically as you talk' })),
          el('div', { className: 'ask-inline' },
            el('span', { className: 'px field' }, el('input', { value: addVal, placeholder: `+ Add ${title.split(' ')[0].toLowerCase()}…`, 'aria-label': `Add to ${title}`, on: { input: (e) => { ui.privDraft[addKey] = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') pushTag(); } } })),
            btn('+', pushTag, { kind: 'ghost mini', k: `dadd:${key}` })));
      };
      return [head, tabPanel('prof-panel', pt, [
        group('Identity', `${dos.observations || 0} turns observed · Updated passively on CPU (0 VRAM)`, null,
          el('div', { className: 'ob-form' },
            el('div', { className: 'ob-row' },
              el('span', { className: 'px field' }, el('input', { value: dDraft.name, placeholder: 'Name', 'aria-label': 'Name', on: { input: (e) => { dDraft.name = e.target.value; } } })),
              el('span', { className: 'px field' }, el('input', { value: dDraft.age, placeholder: 'Age', 'aria-label': 'Age', on: { input: (e) => { dDraft.age = e.target.value; } } })),
              el('span', { className: 'px field' }, el('input', { value: dDraft.profession, placeholder: 'Profession', 'aria-label': 'Profession', on: { input: (e) => { dDraft.profession = e.target.value; } } }))),
            el('div', { className: 'ob-row' },
              el('span', { className: 'px field' }, el('input', { value: dDraft.city, placeholder: 'City', 'aria-label': 'City', on: { input: (e) => { dDraft.city = e.target.value; } } })),
              el('span', { className: 'px field' }, el('input', { value: dDraft.timezone, placeholder: 'Timezone', 'aria-label': 'Timezone', on: { input: (e) => { dDraft.timezone = e.target.value; } } }))),
            el('div', { className: 'quick-row' },
              btn('Save Identity', saveId, { kind: 'primary mini', k: 'dos-save' }),
              armed('Clear Dossier', 'Confirm clear', 'dos-clr', 'dossier:clear', 'Clear all passive dossier data')))),
        el('div', { className: 'dossier-grid' }, cats.map(([k, title]) => chipCard(k, title))),
      ])];
    }

    if (pt === 'vault') {
      const v = state.vault ?? { totalItems: 0, identityCard: '', sections: {}, enabledSections: {}, platforms: [] };
      const pasteVal = ui.privDraft.vaultPaste ?? '';
      const doImport = () => {
        const txt = String(ui.privDraft.vaultPaste || '').trim();
        if (!txt) { note('Paste your exported AI memory summary first.', true); return; }
        send({ type: 'panel_vault_import', text: txt, source: 'ai-export' });
        ui.privDraft.vaultPaste = '';
        render();
      };
      return [head, tabPanel('prof-panel', pt, [
        group('1-Click Import Memory from Any AI', 'Copy prompt → paste into ChatGPT, Claude, Gemini, Perplexity, or Grok → paste summary back here.', null,
          el('div', { className: 'ob-form' },
            el('div', { className: 'quick-row' },
              btn('1. Copy Export Prompt', () => act('vault:copy_prompt'), { kind: 'primary mini', k: 'vault-copy' }),
              btn('Auto-Detect PC & Apps', () => act('vault:detect'), { kind: 'ghost mini', k: 'vault-detect' }),
              ...(v.platforms || []).slice(0, 5).map((p) => link(p.label, () => send({ type: 'open_link', url: p.url }), { k: `vault-open:${p.id}` }))),
            el('textarea', {
              className: 'mcp-textarea',
              placeholder: '2. Paste AI memory summary here (secrets & passwords auto-scrubbed)…',
              value: pasteVal,
              on: { input: (e) => { ui.privDraft.vaultPaste = e.target.value; } },
            }),
            el('div', { className: 'quick-row' },
              btn('3. Import into Local Vault', doImport, { kind: 'primary mini', k: 'vault-import' }),
              v.totalItems ? armed('Clear Vault', 'Confirm', 'vault-clr', 'vault:clear', 'Clear local Profile Vault') : null),
            v.identityCard ? el('div', { className: 'setting' }, el('span', {}, 'Prefix-Cached Identity Card (~100 tokens)', el('small', { className: 'wrap', textContent: v.identityCard }))) : null,
            el('div', { className: 'quick-row' }, ['style', 'skills', 'projects', 'preferences'].map((sec) => {
              const cnt = (v.sections?.[sec] || []).length;
              const onSec = v.enabledSections?.[sec] !== false;
              return btn(`${onSec ? '✓' : '○'} ${sec} (${cnt})`, () => act(`vault:toggle:${sec}`), { kind: onSec ? 'primary mini' : 'ghost mini', k: `vsec:${sec}` });
            })))),
      ])];
    }

    // Tab 1: Clean, Zero-Bloat Overview + 20 Techy 256x256 Avatars + Custom Photo Upload
    const presets = window.CatalaizeAvatars?.list?.() ?? [];
    const fileInput = el('input', {
      type: 'file', accept: 'image/*', hidden: true,
      on: {
        change: (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = () => {
            const img = new Image();
            img.onload = () => {
              const cv = document.createElement('canvas');
              cv.width = 256; cv.height = 256;
              const ctx = cv.getContext('2d');
              const side = Math.min(img.width, img.height);
              ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
              const dataUri = cv.toDataURL('image/webp', 0.84);
              saveProf({ avatarImage: dataUri });
            };
            img.src = String(reader.result || '');
          };
          reader.readAsDataURL(f);
        },
      },
    });
    const metaPills = [idn.profession || d.role, idn.city, idn.age ? `Age ${idn.age}` : '', idn.timezone].filter(Boolean);
    return [head, tabPanel('prof-panel', pt, [
      el('div', { className: 'acct-hero' },
        avSrc ? el('img', { className: 'acct-hero-img', src: avSrc, alt: d.name || 'User' }) : null,
        el('div', { className: 'acct-hero-meta' },
          el('div', { className: 'acct-hero-name', textContent: `${d.name || state.profile?.name || 'User'}${d.handle ? ` · ${d.handle}` : ''}` }),
          d.bio ? el('div', { className: 'acct-hero-sub', textContent: d.bio }) : null,
          metaPills.length ? el('div', { className: 'acct-pills' }, metaPills.map((t) => el('span', { className: 'acct-pill', textContent: t }))) : null),
        el('div', { className: 'row-btns' },
          btn('Upload Photo', () => fileInput.click(), { kind: 'ghost mini', k: 'av-up' }),
          d.avatarImage ? link('Use preset', () => saveProf({ avatarImage: '' }), { k: 'av-rst' }) : null,
          fileInput)),
      group('Profile Picture (12 Studio 256×256 Avatars)', null, null,
        el('div', { className: 'avatar-grid', role: 'radiogroup', 'aria-label': 'Profile pictures' }, presets.map((av) =>
          el('button', {
            type: 'button',
            className: `avatar-tile${!d.avatarImage && (window.CatalaizeAvatars?.resolveAvatar?.(d.avatarId)?.id || 'apex-catalyst') === av.id ? ' on' : ''}`,
            title: av.name, 'aria-label': av.name,
            on: { click: () => { playSfx('menu_pick'); saveProf({ avatarId: av.id, avatarImage: '' }); } },
          },
            el('img', { src: av.src, alt: av.name, loading: 'lazy' }),
            el('span', { className: 'avatar-cap', textContent: av.name }))))),
      group('Profile Details', null, null,
        el('div', { className: 'ob-form' },
          el('div', { className: 'ob-row' },
            el('span', { className: 'px field' }, el('input', { value: d.name, placeholder: 'Name', 'aria-label': 'Display name', on: { input: (e) => { d.name = e.target.value; } } })),
            el('span', { className: 'px field' }, el('input', { value: d.handle, placeholder: 'Handle', 'aria-label': 'Handle', on: { input: (e) => { d.handle = e.target.value; } } })),
            el('span', { className: 'px field' }, el('input', { value: d.role, placeholder: 'Role', 'aria-label': 'Role', on: { input: (e) => { d.role = e.target.value; } } }))),
          el('span', { className: 'px field' }, el('input', { value: d.bio, placeholder: 'Short bio or preferences', 'aria-label': 'Bio', on: { input: (e) => { d.bio = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') saveProf(); } } })),
          el('div', { className: 'quick-row' },
            btn('Save', () => saveProf(), { kind: 'primary mini', k: 'prof-save' }),
            btn('Re-run Onboarding', () => act('reopen_onboarding'), { kind: 'ghost mini', k: 'prof-ob' })))),
      group('Quick Controls', null, null,
        el('div', { className: 'profile-switches' },
          toggle('Roaming Orb', '', state.roamMode !== 'cursor', () => act(`roam:${state.roamMode === 'cursor' ? 'autonomous' : 'cursor'}`), 'pf-roam'),
          toggle('Voice Replies', '', state.replies === 'voice', () => act(`replies:${state.replies === 'voice' ? 'text' : 'voice'}`), 'pf-voice'),
          toggle('Microphone', '', !pr.micMuted, () => act('privacy:mic'), 'pf-mic'),
          toggle('Screen Vision', '', !pr.screenHidden, () => act('privacy:screen'), 'pf-scr'),
          toggle('PC Control', '', !!state.actions, () => act('actions'), 'pf-act'),
          toggle('Sound Effects', '', !!state.sound, () => act('sound'), 'pf-sfx'))),
    ])];
  }

  // ---------------------------------------------------------------- Catalaize 2.0.0 Interactive 8-Step Onboarding
  const OB_TITLES = [
    'Welcome to Catalaize 3.1',
    'Create Your Profile',
    'Choose Your AI Avatar',
    'Connect Your AI Brain',
    'Voice & Offline Speech',
    'Permissions & PC Safety',
    'Orb Roaming & Controls',
    'Ready to Launch!',
  ];
  function renderOnboarding() {
    const shell = $('onboard-shell'), split = $('app-split');
    const active = !!state && state.onboarded === false;
    if (shell) shell.hidden = !active;
    if (split) split.hidden = active;
    if (!active || !shell) return;

    const step = Math.max(0, Math.min(OB_TITLES.length - 1, ui.obStep | 0));
    const d = ensureProfDraft();
    const go = (n) => {
      const next = Math.max(0, Math.min(OB_TITLES.length - 1, n));
      if (next !== ui.obStep) playSfx(next > ui.obStep ? 'step_next' : 'step_back');
      ui.obStep = next; renderOnboarding();
    };
    const finish = () => {
      playSfx('launch_fanfare');
      send({ type: 'panel_onboard_complete', profile: { ...d } });
      ui.profDraft = null;
      if (state) state.onboarded = true;
      renderOnboarding();
      render(null, true);
    };

    let content = [];
    if (step === 0) {
      content = [
        el('h2', { className: 'ob-h2', textContent: 'Meet Catalaize 3.1 — Your Living Desktop AI' }),
        el('p', { className: 'ob-lead', textContent: 'Catalaize is an autonomous, always-on-top desktop AI companion that roams freely across your screen, speaks locally with zero API fees, draws live 2D & 3D visuals, and operates your PC while keeping you in charge of every critical decision.' }),
        el('div', { className: 'ob-grid' },
          el('div', { className: 'ob-card' }, el('strong', { textContent: 'Autonomous Living Orb' }), el('span', { textContent: 'Moves naturally on its own curiosity, reacts to your typing with pixel key bursts & spam-click combos (x2, x3, x4…), and rests over your bottom-left taskbar.' })),
          el('div', { className: 'ob-card' }, el('strong', { textContent: '6 Colored Avatars · 1 Unified Brain' }), el('span', { textContent: 'Switch between JARVIS, Ultren, GlayOS, Sarah, Adrian & Rita X — each with its own signature color, voice & customizable persona.' })),
          el('div', { className: 'ob-card' }, el('strong', { textContent: 'Free Offline Speech + Windows SAPI' }), el('span', { textContent: 'Bundled Kokoro v1.0 TTS + Whisper Small STT (<100ms, zero Ollama, zero 670 MB downloads) plus instant Windows Speech (SAPI).' })),
          el('div', { className: 'ob-card' }, el('strong', { textContent: '1 FPS Vision + Human-in-the-Loop' }), el('span', { textContent: 'Sees what you see fast in RAM, skips password managers, and ALWAYS asks your approval before financial, delete, or security actions.' }))),
      ];
    } else if (step === 1) {
      content = [
        el('h2', { className: 'ob-h2', textContent: 'Create Your Local Catalaize Profile' }),
        el('p', { className: 'ob-lead', textContent: 'Everything stays 100% local on your PC. Your name and goals appear in your bottom-left Account button and help Catalaize adapt to you from day one.' }),
        el('div', { className: 'ob-form' },
          el('div', { className: 'ob-row' },
            el('span', { className: 'px field' }, el('input', { id: 'ob-name', value: d.name, placeholder: 'Your name (e.g. Pingaksh)', 'aria-label': 'Your name', on: { input: (e) => { d.name = e.target.value; } } })),
            el('span', { className: 'px field' }, el('input', { id: 'ob-handle', value: d.handle, placeholder: 'Nickname / handle (optional)', 'aria-label': 'Nickname', on: { input: (e) => { d.handle = e.target.value; } } }))),
          el('p', { className: 'sub', textContent: 'What best describes you?' }),
          el('div', { className: 'quick-row' }, ROLE_PRESETS.map((r) => btn(r, () => { d.role = r; renderOnboarding(); }, { kind: d.role === r ? 'primary mini' : 'ghost mini' }))),
          el('span', { className: 'px field' }, el('input', { value: d.bio, placeholder: 'Goals or working style (e.g. "Building AI software, prefer concise direct replies")', 'aria-label': 'Goals', on: { input: (e) => { d.bio = e.target.value; } } })),
          el('p', { className: 'sub', textContent: 'Profile badge color' }),
          el('div', { className: 'ob-swatches' }, PROFILE_COLORS.map((c) => el('button', { type: 'button', className: `ob-swatch${d.color === c ? ' on' : ''}`, style: `background:${c}`, on: { click: () => { d.color = c; renderOnboarding(); } } })))),
      ];
    } else if (step === 2) {
      content = [
        el('h2', { className: 'ob-h2', textContent: 'Pick Your AI Design, Orb Size & LED Style' }),
        el('p', { className: 'ob-lead', textContent: 'Every avatar has its own signature color, voice, and wake word (never "Catalaize") — pick your favorite design, hovering orb size, and LED matrix style:' }),
        lookTiles(),
        el('p', { className: 'sub', textContent: 'Hovering Orb Size' }),
        picks('Orb Size', state.sizes ?? [['small', 'Small'], ['default', 'Default'], ['large', 'Large'], ['cursor', 'Cursor-shaped']], state.size ?? 'default', (x) => act(`size:${x}`), 'ob-size', SIZE_TIPS),
        el('p', { className: 'sub', textContent: 'LED Animation Style' }),
        picks('LED Style', [['squares', 'Pixel Squares'], ['dots', 'Pixel Dots']], state.pixelStyle ?? 'squares', (x) => act(`pixelstyle:${x}`), 'ob-px'),
      ];
    } else if (step === 3) {
      const provs = [
        ['auto', 'Auto-Detect Any Key'],
        ['nvidia', 'NVIDIA NIM'],
        ['gemini', 'Google Gemini'],
        ['openai', 'OpenAI'],
        ['anthropic', 'Anthropic'],
        ['openrouter', 'OpenRouter'],
        ['groq', 'Groq'],
        ['xai', 'xAI Grok'],
        ['custom', 'Custom / Any API'],
      ];
      const saveKey = () => {
        const k = (ui.obKeyVal || '').trim();
        const u = (ui.obCustomUrl || '').trim();
        if (!k && !u) return;
        send({ type: 'panel_universal_key', provider: ui.obKeyProv, key: k, baseUrl: ui.obKeyProv === 'custom' ? u : '', modelId: (ui.obCustomModel || '').trim(), images: true });
        ui.obKeyVal = '';
        note(`Connecting ${provs.find(([id]) => id === ui.obKeyProv)?.[1] ?? ui.obKeyProv}…`);
        renderOnboarding();
      };
      content = [
        el('h2', { className: 'ob-h2', textContent: 'Connect Any AI Brain (NVIDIA, Gemini, OpenAI, Custom…)' }),
        el('p', { className: 'ob-lead', textContent: `Current model: ${state.model ? state.model.name : 'Not connected yet'}. Paste ANY brain API key (including NVIDIA NIM nvapi-…, Groq, Gemini, OpenAI, Claude, OpenRouter, xAI, or any OpenAI-compatible URL) — encrypted locally via Windows DPAPI.` }),
        picks('Provider', provs, ui.obKeyProv, (x) => { ui.obKeyProv = x; renderOnboarding(); }, 'ob-prov'),
        ui.obKeyProv === 'custom' ? el('div', { className: 'ob-row', style: 'max-width:600px' },
          el('span', { className: 'px field' }, el('input', { value: ui.obCustomUrl, placeholder: 'Base URL (e.g. https://integrate.api.nvidia.com/v1)', on: { input: (e) => { ui.obCustomUrl = e.target.value; } } })),
          el('span', { className: 'px field' }, el('input', { value: ui.obCustomModel, placeholder: 'Default Model ID (optional)', on: { input: (e) => { ui.obCustomModel = e.target.value; } } }))) : null,
        el('div', { className: 'ask-inline', style: 'max-width:600px' },
          el('span', { className: 'px field' }, el('input', { type: 'password', value: ui.obKeyVal, placeholder: ui.obKeyProv === 'nvidia' ? 'Paste your NVIDIA API key (nvapi-…)…' : 'Paste ANY brain API key (nvapi-…, AIza…, sk-…, gsk_…)…', on: { input: (e) => { ui.obKeyVal = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') saveKey(); } } })),
          btn('Connect Key', saveKey, { kind: 'primary', k: 'ob-key-save' })),
      ];
    } else if (step === 4) {
      content = [
        el('h2', { className: 'ob-h2', textContent: 'Free Offline Voice & Speech Setup' }),
        el('p', { className: 'ob-lead', textContent: 'Zero 670 MB downloads and zero Ollama needed. Choose our bundled Kokoro v1.0 + Whisper Small stack, switch to instant Windows Speech (SAPI), or add your own Custom Voice API later.' }),
        picks('Replies', [['voice', 'Voice and Text'], ['text', 'Text Only']], state.replies, (x) => act(`replies:${x}`), 'ob-rep'),
        el('p', { className: 'sub', textContent: 'Voice Output Engine' }),
        picks('Voice Engine', [['kokoro', 'Offline Kokoro (Free)'], ['sapi', 'Windows Speech (SAPI)'], ['custom', 'Custom Voice API']], state.tts === 'sapi' || state.tts === 'custom' ? state.tts : 'kokoro', (x) => act(`tts:${x}`), 'ob-tts'),
        el('p', { className: 'sub', textContent: 'Speech Recognition (STT)' }),
        picks('STT', [['whisper', 'Offline Whisper Small (Bundled)'], ['webspeech', 'Windows Web Speech / SAPI']], state.sttEngine ?? 'whisper', (x) => act(`stt:${x}`), 'ob-stt'),
      ];
    } else if (step === 5) {
      content = [
        el('h2', { className: 'ob-h2', textContent: 'PC Permissions & Human-in-the-Loop Safety' }),
        el('p', { className: 'ob-lead', textContent: 'Decide what Catalaize can see and operate on your PC. Critical financial, account deletion, publishing & security actions ALWAYS require your explicit confirmation.' }),
        el('div', { className: 'ob-form' },
          toggle('Allow PC Control (Keyboard, Mouse, Apps & Files)', 'Let Catalaize execute tasks across your desktop on voice command.', !!state.actions, () => act('actions'), 'ob-act'),
          toggle('1 FPS Screen Vision (Skydive Mode)', 'RAM-only 1 FPS screen context; auto-skips password managers & banking windows.', !!state.vision?.on, () => act('livevision'), 'ob-vis'),
          toggle('Open Catalaize at Windows Login', 'Start automatically in the background when your PC boots.', !!state.login?.on, () => act('login'), 'ob-login'),
          el('div', { className: 'quick-row' },
            btn('Open Windows App Settings', () => send({ type: 'panel_open_win_settings', page: 'apps' }), { kind: 'ghost mini', k: 'ob-win-apps' }),
            btn('Open Windows Mic Privacy', () => send({ type: 'panel_open_win_settings', page: 'mic' }), { kind: 'ghost mini', k: 'ob-win-mic' }))),
      ];
    } else if (step === 6) {
      const restMins = String(Number.isFinite(Number(state.restTimeoutMin)) ? Number(state.restTimeoutMin) : 5);
      content = [
        el('h2', { className: 'ob-h2', textContent: 'Orb Roaming & Interactive Controls' }),
        el('p', { className: 'ob-lead', textContent: 'Your orb stays on the topmost layer over all apps and reacts subtly to your typing and rapid clicks. Customize how it roams and rests:' }),
        picks('Movement', [['autonomous', 'Autonomous Roaming (Recommended)'], ['cursor', 'Cursor Companion']], state.roamMode ?? 'autonomous', (x) => act(`roam:${x}`), 'ob-roam'),
        el('p', { className: 'sub', textContent: 'Auto-Rest Timer (Glides over bottom-left taskbar)' }),
        picks('Auto-Rest', [['5', '5 min'], ['10', '10 min'], ['15', '15 min'], ['30', '30 min'], ['0', 'Never']], restMins, (x) => act(`rest_timeout:${x}`), 'ob-rest'),
        el('div', { className: 'ob-grid' },
          el('div', { className: 'ob-card' }, el('strong', { textContent: 'Click & Hold' }), el('span', { textContent: 'Drag or gently toss the orb anywhere on screen.' })),
          el('div', { className: 'ob-card' }, el('strong', { textContent: 'Double-Click / Ctrl + Alt' }), el('span', { textContent: 'Wakes from taskbar rest with a cute hop animation & listens.' })),
          el('div', { className: 'ob-card' }, el('strong', { textContent: 'Middle-Click' }), el('span', { textContent: 'Instantly toggles Mic & Voice Mute / Unmute.' })),
          el('div', { className: 'ob-card' }, el('strong', { textContent: 'Right-Click' }), el('span', { textContent: 'Opens Quick Menu (Switch Live/Text, Sleep, Hide Screen, Profile).' }))),
      ];
    } else {
      content = [
        el('h2', { className: 'ob-h2', textContent: `You're All Set, ${d.name || state.profile?.name || 'Friend'}!` }),
        el('p', { className: 'ob-lead', textContent: 'Your personalized Catalaize 3.1 companion is configured and ready. Click your Account button at the bottom-left anytime to tweak preferences, features, or memory.' }),
        el('div', { className: 'ob-grid' },
          el('div', { className: 'ob-card' }, el('strong', { textContent: 'Your Profile' }), el('span', { textContent: `${d.name || 'User'}${d.role ? ` · ${d.role}` : ''}` })),
          el('div', { className: 'ob-card' }, el('strong', { textContent: 'Active Companion' }), el('span', { textContent: `${state.name} (${state.pixelStyle === 'dots' ? 'Pixel Dots' : 'Pixel Squares'})` })),
          el('div', { className: 'ob-card' }, el('strong', { textContent: 'Voice Engine' }), el('span', { textContent: `${TTS_NAMES[state.tts] ?? 'Offline Kokoro'} · ${state.sttEngine === 'webspeech' ? 'Web Speech' : 'Whisper Small'}` })),
          el('div', { className: 'ob-card' }, el('strong', { textContent: 'Orb Behavior' }), el('span', { textContent: `${state.roamMode === 'cursor' ? 'Cursor Companion' : 'Autonomous Roaming'} · Rest ${state.restTimeoutMin || 5} min` }))),
      ];
    }

    shell.replaceChildren(
      el('div', { className: 'ob-bar' },
        el('span', { className: 'sub', textContent: `Step ${step + 1} of ${OB_TITLES.length} · ${OB_TITLES[step]}` }),
        el('div', { className: 'ob-steps' }, OB_TITLES.map((_, i) => el('span', { className: `ob-pip${i < step ? ' done' : i === step ? ' now' : ''}` }))),
        link('Skip setup', finish, { k: 'ob-skip' })),
      el('div', { className: 'ob-body' }, ...content),
      el('div', { className: 'ob-foot' },
        step > 0 ? btn('← Back', () => go(step - 1), { kind: 'ghost', k: 'ob-prev' }) : el('span', { className: 'usage', textContent: 'Catalaize v3.1.8 · 100% Local & Private' }),
        step < OB_TITLES.length - 1
          ? btn('Continue →', () => go(step + 1), { kind: 'primary', k: 'ob-next' })
          : btn('Launch Catalaize 3.1 →', finish, { kind: 'primary', k: 'ob-finish' })));
  }
  // ---------------------------------------------------------------- Second brain
  // A folder of their notes the chat works from (secondbrain.mjs): an existing one, its locations found by name and
  // any of them chosen by hand, or a new one made from a parent folder and a name. The sidecar checks every path
  // (inside the home folder) and says what's there; folders are chosen in the system's dialog (pick_folder, main.rs).
  const SB_LOCS = [
    ['root', 'Root', 'Its rules (AGENTS.md); relative file paths start here'],
    ['raw', 'Raw evidence', 'Unedited proof: I read it, never change it', '_raw'],
    ['context', 'Context (wiki)', 'Summarised memory, words only', '_context'],
    ['research', 'Research', 'Write-ups built from the context', '_research'],
    ['projects', 'Projects', 'Each one self-contained', 'projects'],
    ['agents', 'Agents folder', 'Its skills/ folder is listed beside your skills', '.agents'],
  ];
  const SB_STATUS = { found: 'Found', missing: 'Missing', 'will create': 'Will create' };
  const sepOf = (p) => (/^[a-z]:\\/i.test(p) || (p.includes('\\') && !p.includes('/')) ? '\\' : '/');
  const joinPath = (dir, name) => (dir && name ? `${dir.replace(/[\\/]+$/, '')}${sepOf(dir)}${name}` : '');
  // The page's own copy of what's being set: the mode, the locations typed or found, the ones chosen by hand (never
  // refilled), the new one's parent and name, and the sidecar's last check (seq: only the latest answer counts).
  function sbInit() {
    const b = state.secondBrain ?? {}, saved = b.saved ?? {}, using = b.using ?? {};
    const form = Object.fromEntries(SB_LOCS.map(([k]) => [k, saved[k] || using[k] || '']));
    // A new one starts as ~/Desktop/<First> OS (the sidecar's name for it, the setup guide's default too); both can be changed.
    ui.sb = { savedKey: JSON.stringify(b.saved ?? null), mode: 'existing', form, over: new Set(SB_LOCS.map(([k]) => k).filter((k) => k !== 'root' && saved[k])), parent: b.home ? joinPath(b.home, 'Desktop') : '', name: b.name || 'Second Brain', status: null, found: {}, seq: 0, fill: false };
    if (form.root) sbCheck();
  }
  function sbCheck(fill = false) {
    const sb = ui.sb;
    sb.seq += 1; if (fill) sb.fill = true;
    send({ type: 'secondbrain', op: 'check', mode: sb.mode, form: sb.form, seq: sb.seq });
  }
  // Create: root is parent + name, and each location not chosen by hand is its default name in it.
  function sbDefaults() {
    const sb = ui.sb, root = joinPath(sb.parent, sb.name.trim());
    sb.form.root = root;
    for (const [k, , , name] of SB_LOCS) if (k !== 'root' && !sb.over.has(k)) sb.form[k] = root ? joinPath(root, name) : '';
  }
  function sbMode(m) {
    const sb = ui.sb;
    if (sb.mode === m) return;
    sb.mode = m; sb.over.clear(); sb.status = null;
    if (m === 'create') sbDefaults(); else { const b = state.secondBrain ?? {}; for (const [k] of SB_LOCS) sb.form[k] = b.saved?.[k] || b.using?.[k] || ''; }
    render(`sbmode:${m}`);
    if (sb.form.root) sbCheck(m === 'existing');
  }
  const pickFor = (title, start) => invoke('pick_folder', { title, start: start || state.secondBrain?.using?.root || null }).catch(() => null);
  async function sbChoose(k) {
    const sb = ui.sb, label = SB_LOCS.find(([x]) => x === k)[1];
    const dir = await pickFor(k === 'root' ? 'Choose your second brain folder' : `Choose the ${label.toLowerCase()} folder`, sb.form[k] || sb.form.root);
    if (!dir) return;
    sb.form[k] = dir;
    if (k === 'root') { for (const [x] of SB_LOCS) if (x !== 'root' && !sb.over.has(x)) sb.form[x] = ''; } else sb.over.add(k);
    render(`sbpick:${k}`); sbCheck(k === 'root');
  }
  async function sbParent() {
    const dir = await pickFor('Choose where to make your second brain', ui.sb.parent);
    if (!dir) return;
    ui.sb.parent = dir; sbDefaults(); render('sbparent'); sbCheck();
  }
  // Back to what's found in the root (existing) or the default name (create).
  function sbAuto(k) {
    const sb = ui.sb;
    sb.over.delete(k);
    if (sb.mode === 'create') sbDefaults(); else sb.form[k] = sb.found?.[k] || '';
    render(`sbpick:${k}`); sbCheck();
  }
  let sbTimer = 0;
  function onBrain(m) {
    const sb = ui.sb;
    if (!sb) return;
    if (m.op === 'created') { ui.sb = null; return; } // the new state brings it in as the one in use
    if (m.op !== 'check' || m.seq !== sb.seq) return;
    sb.status = m.status; sb.found = m.found ?? {};
    if (sb.fill && sb.mode === 'existing') {
      sb.fill = false;
      for (const [k] of SB_LOCS) if (k !== 'root' && !sb.over.has(k)) sb.form[k] = sb.found[k] || '';
      return sbCheck();
    }
    if (tab === 'secondbrain') render();
  }
  function sbRow(k, label, hint) {
    const sb = ui.sb, st = sb.status?.[k], p = sb.form[k];
    const create = sb.mode === 'create', over = sb.over.has(k);
    const line = !p ? (k === 'root' ? (create ? 'Choose a parent folder and a name' : 'Choose a folder') : create ? 'Not made' : 'None found in the root. I look again at each new chat.')
      : st ? (st.status === 'bad' ? st.why : `${SB_STATUS[st.status] ?? ''}${over ? ' · chosen by hand' : ''}`) : 'Checking…';
    const bad = st && p && (st.status === 'bad' || st.status === 'missing');
    return el('div', { className: 'setting' },
      el('span', { id: `lbl-sb-${k}` }, label, el('small', { title: p || hint, textContent: p || hint }),
        el('small', { className: `wrap${bad ? ' late' : st?.status === 'found' || st?.status === 'will create' ? ' ok' : ''}`, textContent: line }),
        st?.warn && p ? el('small', { className: 'wrap late', textContent: st.warn }) : null),
      el('span', { className: 'links' },
        over ? link(create ? 'Default' : 'Auto', () => sbAuto(k), { k: `sbauto:${k}`, aria: `${label}: back to ${create ? 'the default name' : 'what is found in the root'}` }) : null,
        create && k === 'root' ? null : link('Choose folder…', () => sbChoose(k), { k: `sbpick:${k}`, aria: `Choose the ${label} folder` })));
  }
  function secondBrainPage() {
    // Saved, cleared or made (the saved setting changed): start again from it.
    if (!ui.sb || ui.sb.savedKey !== JSON.stringify(state.secondBrain?.saved ?? null)) sbInit();
    const sb = ui.sb, b = state.secondBrain ?? {}, create = sb.mode === 'create';
    const nameField = el('span', { className: 'px field' }, el('input', {
      id: 'sb-name', value: sb.name, placeholder: 'Second brain', 'aria-label': 'Name of the new second brain folder', type: 'text', autocomplete: 'off', spellcheck: false, maxLength: 80,
      on: { input: (e) => { const clean = e.target.value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ''); if (e.target.value !== clean) e.target.value = clean; sb.name = clean; sbDefaults(); clearTimeout(sbTimer); sbTimer = setTimeout(() => sbCheck(), 250); } } }));
    const using = b.using?.root;
    const save = () => send({ type: 'secondbrain', op: create ? 'create' : 'save', form: sb.form });
    return [
      group('Second brain', 'A folder of your notes I work from: its rules, files and skills.', null,
        el('div', { className: 'setting' },
          el('span', {}, 'In use', el('small', { title: using || '', textContent: using || (b.missing ? `Can't find ${b.saved?.root}` : 'None yet') }),
            b.found?.length ? el('small', { className: 'wrap', textContent: `Found: ${b.found.join(', ')}` }) : null),
          b.saved ? link('Clear', () => act('secondbrainclear'), { k: 'secondbrainclear', aria: 'Stop using the second brain folder' }) : null),
        picks('How to start', [['existing', 'Use an existing folder'], ['create', 'Create a new one']], sb.mode, sbMode, 'sbmode',
          { existing: 'Choose its folder; I find the rest by name.', create: 'Pick where and a name; I make the folders and starter files.' })),
      create ? group('New one', 'Made with AGENTS.md and the index files. Nothing there already is written over.', null,
        el('div', { className: 'setting' },
          el('span', {}, 'Parent folder', el('small', { title: sb.parent, textContent: sb.parent || 'Where to make it' })),
          link('Choose folder…', sbParent, { k: 'sbparent', aria: 'Choose the folder to make the second brain in' })),
        el('div', { className: 'keyform' }, nameField)) : null,
      group('Locations', 'Outside the root is fine while it is in your home folder.', null, SB_LOCS.map(([k, label, hint]) => sbRow(k, label, hint))),
      foot(el('span', { className: 'links' },
        btn(create ? 'Create' : 'Save', save, { k: 'sbsave', kind: 'primary', disabled: !sb.form.root || SB_LOCS.some(([k]) => sb.status?.[k]?.status === 'bad') })), null),
    ];
  }
  // ---------------------------------------------------------------- Past Updates & Live Auto-Updater
  let news = null;
  fetch('whatsnew.json').then((r) => r.json()).then((d) => { news = Array.isArray(d?.updates) ? d.updates : []; })
    .catch(() => { news = []; }).finally(() => { if (state && tab === 'updates') render(); });
  const KIND = { new: 'New', improved: 'Improved', fixed: 'Fixed', removed: 'Removed' };
  function updatesPage() {
    const u = state.update ?? {};
    const curVer = state.version || '3.3.4';
    const liveRels = Array.isArray(u.releases) ? u.releases : [];
    const localRels = Array.isArray(news) ? news : [];
    // Merge live GitHub releases with bundled changelog so every version's features are visible online & offline!
    const byVer = new Map();
    for (const r of localRels) {
      if (!r?.version) continue;
      byVer.set(r.version, { version: r.version, date: r.date || '', items: r.items || [], source: 'local' });
    }
    for (const r of liveRels) {
      if (!r?.version) continue;
      const existing = byVer.get(r.version);
      const bullets = String(r.notes || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => /^[-*]\s+/.test(l)).slice(0, 8)
        .map((l) => ({ kind: /fix/i.test(l) ? 'fixed' : 'new', title: l.replace(/^[-*]\s+/, '').replace(/\*\*/g, '').slice(0, 140), text: '' }));
      byVer.set(r.version, {
        version: r.version,
        name: r.name,
        date: r.date || existing?.date || '',
        url: r.url,
        sizeMb: r.sizeMb,
        items: existing?.items?.length ? existing.items : bullets,
      });
    }
    const verCmp = (a, b) => {
      const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0), pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
      for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pb[i] || 0) - (pa[i] || 0);
      return 0;
    };
    const versions = [...byVer.values()].sort((a, b) => verCmp(a.version, b.version));
    const statusLine = u.checking ? 'Checking GitHub Releases…'
      : u.readyToRestart ? `Catalaize v${u.available} is downloaded and ready. Restart to apply silently with no installer popup.`
      : u.installing ? `Downloading Catalaize v${u.available} silently in background (${u.progress || 0}%)…`
      : u.available ? `Catalaize v${u.available} is available. Downloads silently in the background.`
      : u.result?.ok === false ? u.result.error
      : `Running Catalaize v${curVer} (up to date).`;
    return [
      el('div', { className: 'hero-card' },
        el('div', { className: 'hero-top' },
          el('div', {},
            el('h2', { className: 'hero-title', textContent: u.readyToRestart ? `Ready to Restart · v${u.available}` : u.available ? `Update Available · v${u.available}` : `Catalaize v${curVer}` }),
            el('p', { className: 'hero-sub', textContent: statusLine })),
          el('div', { className: 'quick-row' },
            u.readyToRestart ? btn(`Restart to Apply v${u.available}`, () => act('restart_update'), { kind: 'primary', k: 'upd-restart' })
              : u.available ? btn(u.installing ? `Downloading ${u.progress || 0}%…` : `Update to v${u.available}`, () => act('install_update'), { kind: 'primary', k: 'upd-install', disabled: !!u.installing }) : null,
            btn(u.checking ? 'Checking…' : 'Check for Updates', () => act('update'), { kind: 'ghost mini', k: 'upd-check', disabled: !!u.checking }))),
        u.installing ? el('div', { className: 'upd-bar' }, el('div', { className: 'upd-bar-fill', style: `width:${u.progress || 8}%` })) : null),
      group('Past Updates & Features', 'Every Catalaize release and what was added, improved, or fixed in each version.', versions.length || null,
        versions.length ? el('ul', { className: 'list', 'aria-label': 'Past Updates' }, versions.map((v) => {
          const isNow = v.version === curVer;
          return el('li', { className: `item wn${isNow ? ' fresh' : ''}` },
            el('div', { className: 'wn-top' },
              el('span', { className: 'wn-title', textContent: v.name || `Catalaize v${v.version}` }),
              el('span', { className: `wn-kind ${isNow ? 'k-new' : 'k-improved'}`, textContent: isNow ? 'Installed' : `v${v.version}` })),
            el('span', { className: 'wn-date', textContent: `${v.date || 'Release'}${v.sizeMb ? ` · ${v.sizeMb} MB` : ''}` }),
            el('div', { className: 'upd-items' }, (v.items || []).slice(0, 8).map((it) =>
              el('p', { className: 'wn-text', textContent: `• ${it.title}${it.text ? ` — ${it.text}` : ''}` }))));
        })) : el('p', { className: 'empty', textContent: 'Loading release history…' })),
    ];
  }

  // ---------------------------------------------------------------- render (Enterprise 8-Section Layout + User Profile + Onboarding)
  const PANES = { home, appearance: appearancePage, speaking: speakingPage, model: modelPage, apps: appsPage, memory, general: generalPage, updates: updatesPage, profile: profilePage };
  // focusKey: what to focus after (a data-k, or an element id); otherwise whatever had focus keeps it.
  function render(focusKey, animate = false) {
    if (!state) return;
    try {
      const active = document.activeElement;
      // Never rebuild under someone typing into an input/textarea: catch up when they leave the field.
      if (!focusKey && !animate && (active?.tagName === 'INPUT' || active?.tagName === 'TEXTAREA' || active?.tagName === 'SELECT') && (active.closest('.pane') || active.closest('#onboard-shell'))) { deferred = true; return; }
      deferred = false;
      const keep = focusKey ?? active?.dataset?.k ?? (active?.id?.startsWith('key-') ? active.id : null);
      hideTip();
      head();
      renderOnboarding();
      if (state.onboarded === false) return;
      const scroll = $('pane-' + tab).closest('.body').scrollTop;
      const pane = $(`pane-${tab}`);
      const same = render.tab === tab; render.tab = tab;
      const before = new Set([...pane.querySelectorAll('[data-anim]')].filter(shown).map((n) => n.dataset.anim));
      const draw = () => { pane.replaceChildren(...PANES[tab]().flat().filter(Boolean));
      pane.classList.toggle('paged', !!pane.querySelector('.pagebox')); keepGone(); };
      draw();
      if (pane.querySelector('.pagebox') && fit()) draw();
      pane.closest('.body').scrollTop = scroll;
      if (same && !animate) for (const n of pane.querySelectorAll('[data-anim]')) if (shown(n) && !before.has(n.dataset.anim)) grow(n, true);
      pane.classList.toggle('enter', animate);
      if (animate) {
        clearTimeout(render.t); render.t = setTimeout(() => pane.classList.remove('enter'), 160);
      }
      if (keep) (document.querySelector(`.pane [data-k="${CSS.escape(keep)}"]`) ?? document.getElementById(keep))?.focus();
    } catch (err) {
      console.error('[panel] render error:', err);
      const p = $(`pane-${tab}`);
      if (p) p.replaceChildren(el('div', { className: 'loading-pane' },
        el('h2', { textContent: 'Recovered from a display error' }),
        el('p', { className: 'empty', textContent: String(err?.message ?? err) }),
        btn('Reload view', () => render(null, true), { kind: 'primary mini' })));
    }
  }
  document.addEventListener('focusout', (e) => { if (deferred && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) setTimeout(() => deferred && render(), 0); });
  // The window changes size with the screen it opens on: as many rows as fit there.
  let resizeTimer = 0;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => state && render(), 120); });

  // copy: the app has the full error behind this line; Copy details puts it on the clipboard (and the note stays
  // up longer, to leave time to press it).
  const copyProblem = () => send({ type: 'copy_problem', from: 'panel' });
  let noteTimer = 0;
  function note(text, bad = false, copy = false) {
    const n = $('note');
    n.replaceChildren(el('span', { textContent: text, title: text }), ...(copy ? [link('Copy details', copyProblem, { k: 'note-copy' })] : []));
    n.removeAttribute('title'); n.className = `note${bad ? ' bad' : ''}`; n.hidden = false;
    clearTimeout(noteTimer); noteTimer = setTimeout(() => { n.hidden = true; }, copy ? 20000 : bad ? 9000 : 5000);
  }

  // ---------------------------------------------------------------- sidebar and keys
  const SIDE_TABS = ['home', 'appearance', 'speaking', 'model', 'apps', 'memory', 'general', 'updates'];
  const TABS = Object.keys(PANES);
  const navi = (t) => $(`nav-${t}`);
  function show(name, focus = false) {
    // Route legacy section aliases seamlessly into the 8-section Enterprise Dashboard.
    if (name === 'abilities' || name === 'skills') { ui.mtab = 'skills'; name = 'memory'; }
    else if (name === 'connections') { ui.appsTab = 'connected'; name = 'apps'; }
    else if (name === 'routines') { ui.mtab = 'routines'; name = 'memory'; }
    else if (name === 'listening') { ui.tabs.speaking = 'listening'; name = 'speaking'; }
    else if (name === 'shortcuts') { ui.tabs.general = 'shortcuts'; name = 'general'; }
    else if (name === 'whatsnew') { name = 'updates'; }
    if (!PANES[name]) name = name === 'settings' ? 'model' : 'home';
    const changed = name !== tab;
    if (!changed && !focus) return;
    tab = name;
    disarm(); ui.key = null; ui.rec = null;
    for (const t of TABS) {
      const navEl = navi(t);
      if (navEl) {
        if (t === name) navEl.setAttribute('aria-current', 'page'); else navEl.removeAttribute('aria-current');
      }
      $(`pane-${t}`).hidden = t !== name;
    }
    $('pane-' + name).closest('.body').scrollTop = 0;
    if (changed) playSfx('tab_switch');
    render(null, changed);
    const t = navi(name);
    if (t && changed) { t.classList.remove('ping'); void t.offsetWidth; t.classList.add('ping'); }
    if (t && focus) t.focus();
  }
  document.querySelector('.side').addEventListener('animationend', (e) => e.target.classList.remove('ping'));
  for (const t of SIDE_TABS) navi(t)?.addEventListener('click', () => show(t));
  // Up and down walk the sidebar (Home and End jump to its ends); Tab goes on into the page.
  document.querySelector('.side').addEventListener('keydown', (e) => {
    const i = SIDE_TABS.indexOf(e.target.dataset?.page);
    if (i < 0) return;
    const n = SIDE_TABS.length;
    const j = e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowUp' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (j >= 0) { e.preventDefault(); show(SIDE_TABS[j], true); }
  });
  // Changing a shortcut on the Shortcuts page: the next key with Control, Option (Alt) or Command (Win) is the new one.
  const KEY_CODE = /^(Key[A-Z]|Digit\d|F\d{1,2}|Space|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash)$/;
  document.addEventListener('keydown', (e) => {
    const which = ui.rec;
    if (!which) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key === 'Escape') { ui.rec = null; render(`rec-${which}`); return; }
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key) || !KEY_CODE.test(e.code)) return;
    const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Command'].filter(Boolean);
    if (!mods.some((x) => x !== 'Shift')) { note(state.os === 'mac' ? 'Hold Control, Option or Command too.' : 'Hold Ctrl or Alt too.', true); return; }
    ui.rec = null;
    act(`shortcut:${which}:${[...mods, e.code].join('+')}`);
    render(`rec-${which}`);
  }, true);
  // Radio groups: arrows move the choice, like the setup guide's.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && tipFor) { e.preventDefault(); hideTip(); return; }
    if (e.key === 'Escape' && !e.defaultPrevented) { const was = ui.arm; if (ui.key) closeKey(); else if (disarm()) render(was ?? undefined); else hide(); return; }
    const tl = e.target.closest?.('[role="tablist"]');
    if (tl && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      const all = [...tl.querySelectorAll('[role="tab"]')], i = all.indexOf(e.target);
      all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length]?.click();
      return;
    }
    const g = e.target.closest?.('[role="radiogroup"]');
    if (!g || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const all = [...g.querySelectorAll('[role="radio"]')], i = all.indexOf(e.target);
    const next = all[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length];
    next?.click();
    // Focus follows the choice (the group may be redrawn when the new state arrives).
    const k = next?.dataset.k;
    if (k) { next.focus(); setTimeout(() => document.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus(), 200); }
  });
  // The recent list's "2m ago" stays true while it's open.
  setInterval(() => { if (tab === 'home' && !document.hidden) render(); }, 30000);

  // Switching on and off. main.rs calls these as it shows the window and before it hides it. One listener, and it
  // only acts on the animation that's playing now: a close cut short (the window hides on the last frame, which
  // pauses it) must never finish later and blank the panel it just reopened.
  const body = $('frame');
  body.addEventListener('animationend', (e) => {
    if (e.target !== body) return;
    if (e.animationName === 'panel-in' && body.classList.contains('opening')) body.classList.remove('opening');
    else if (e.animationName === 'panel-out' && body.classList.contains('shutting')) { body.classList.remove('shutting'); body.classList.add('shut'); }
  });
  window.__panelOpen = (fromBottom = false) => {
    body.classList.remove('shut', 'shutting', 'opening');
    startLoop();
    playSfx('crt_on');
    // Jarvis switches on with the panel, and waves if it's been a while.
    if (avatar) { avatar.kit.vanish(null, true); setTimeout(() => { avatar.appear(); if (Date.now() - seen.opened > 10 * 60e3) setTimeout(() => avatar.act('wave'), 500); seen.opened = Date.now(); }, REDUCED.matches ? 0 : 120); }
    body.classList.toggle('from-bottom', !!fromBottom);
    if (REDUCED.matches) return render(null, false);
    void body.offsetWidth;
    body.classList.add('opening');
    render(null, true);
  };
  window.__panelShut = () => {
    playSfx('crt_off');
    disarm(); ui.key = null; unarmQuit();
    body.classList.remove('opening');
    if (REDUCED.matches) { body.classList.add('shut'); return; }
    body.classList.add('shutting');
  };
  // A click anywhere else puts an armed Confirm back.
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('#head-quit')) unarmQuit();
    if (ui.arm && !e.target.closest?.('.arm[aria-pressed="true"], .ibtn[aria-pressed="true"]')) {
      const text = document.querySelector('.pane .arm[aria-pressed="true"]');
      disarm(); calmIcons(); if (text) render(); // a tick or X goes back in place, so it can ease back
    }
  }, true);

  function dismissBoot() {
    const bs = $('boot-screen');
    if (!bs || bs.hidden) return;
    bs.classList.add('done');
    setTimeout(() => { bs.hidden = true; }, 170);
  }
  window.__panel = (m) => {
    if (m.kind === 'state') {
      const first = !state; state = TAURI ? m.state : JSON.parse(JSON.stringify(m.state));
      if (first) dismissBoot();
      if (ui.arm && !document.querySelector(`[data-k="${CSS.escape(ui.arm)}"]`)) ui.arm = null;
      render(null, first);
      if (m.state.tab) show(m.state.tab, true); // opened for a reason (asked with nothing signed in: the Model page)
    }
    else if (m.kind === 'note') note(m.text, m.bad, m.copy);
    else if (m.kind === 'api_test') { ui.apiTesting = null; ui.apiTest = { target: m.target || 'custom', result: m.result }; render(); }
    else if (m.kind === 'brain') onBrain(m);
    else if (m.kind === 'copied' && m.which === 'problem') note(m.ok ? 'Copied the error details. Paste them into your report.' : "Couldn't copy the error details. Try Save diagnostics.", !m.ok);
    else if (m.kind === 'copied') {
      if (!m.ok && state?.bind?.[m.which]) { ui.bindShown.add(m.which); render(`bind-${m.which}`); }
      note(m.ok ? 'Copied. Paste it into a new custom shortcut.' : "Couldn't copy it. Select the command and copy it instead.", !m.ok);
    }
  };
  // Fast initial handshake (140ms polls for first 3s) with sleek boot-screen overlay so startup feels instant with zero flutter.
  let bootTries = 0;
  const bootPoll = setInterval(() => {
    if (state) { clearInterval(bootPoll); return; }
    bootTries++;
    const sub = $('boot-sub');
    if (sub && bootTries > 12) sub.textContent = 'Warming AI engine…';
    send({ type: 'panel_open' });
  }, 140);
  send({ type: 'panel_open' });
  // The first show: the window was made hidden, so the switch-on is played here (main.rs's call may land
  // before this script has run).
  window.__panelOpen();

  // ---------------------------------------------------------------- browser preview
  function preview() {
    document.title = 'Catalaize panel (preview with sample data)';
    const at = Date.now(), q = new URLSearchParams(location.search);
    const CLAUDE_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
    const s = {
      version: '3.3.4', os: /Win/.test(navigator.platform) ? 'win' : 'mac',
      status: { state: 'ready', text: 'Ready' }, busy: false, canNew: true,
      model: { provider: 'anthropic', id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', providerLabel: 'Anthropic' },
      providers: [
        { id: 'anthropic', label: 'Anthropic', on: true, method: 'oauth', key: true, signedIn: true, models: [{ id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', levels: CLAUDE_LEVELS }, { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', levels: CLAUDE_LEVELS }] },
        { id: 'openai', label: 'OpenAI', on: false, method: 'oauth', key: true, models: [] },
        { id: 'gemini', label: 'Gemini', on: true, method: 'key', key: true, keySaved: true, models: [{ id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', levels: ['high'] }] },
        { id: 'moonshot', label: 'Kimi (Moonshot)', on: false, method: 'key', models: [], kinds: [
          { id: 'kimi-code', label: 'Kimi Code', billing: 'Uses your Kimi Code plan. Create the key in the Kimi Code Console.' },
          { id: 'moonshot', label: 'Moonshot', billing: 'Pay-per-token from platform.moonshot.ai.' }] },
        { id: 'local', label: 'Local models', on: q.has('local'), method: 'local', models: q.has('local') ? [{ id: 'local/ollama/qwen3-vl:8b', name: 'qwen3-vl:8b (Ollama)', levels: [] }] : [] },
        ...['xAI', 'GLM (Z.ai)', 'MiniMax', 'Xiaomi', 'DeepSeek', 'Sakana', 'OpenRouter', 'Hugging Face'].map((label) => ({ id: label.toLowerCase().replace(/\W/g, ''), label, on: false, method: 'key', models: [] })),
      ],
      // ?local: Ollama connected, LM Studio not running, and an added server whose models can't see images.
      localServers: [
        { id: 'ollama', label: 'Ollama', custom: false, baseUrl: null, on: q.has('local'), note: '' },
        { id: 'lmstudio', label: 'LM Studio', custom: false, baseUrl: null, on: q.has('local'), note: q.has('local') ? "LM Studio isn't running." : '' },
        ...(q.has('local') ? [{ id: 'gpu-box', label: 'GPU box', custom: true, baseUrl: 'http://192.168.1.40:8000/v1', on: true, note: 'None marked as seeing images. Re-add to change.' }] : []),
      ],
      loggingIn: null,
      recent: [
        { at: at - 20e3, kind: 'did', text: 'Saved to memory' },
        { at: at - 25e3, kind: 'did', text: 'Searched the web' },
        { at: at - 30e3, kind: 'ask', text: "what's a good name for the new release?" },
        { at: at - 9 * 60e3, kind: 'bad', text: "Couldn't finish: read budget.xlsx" },
        { at: at - 9.2 * 60e3, kind: 'did', text: 'Looked at your screen' },
        { at: at - 9.4 * 60e3, kind: 'ask', text: 'what does this error mean' },
      ],
      usage: { requests: 14, tokens: 31240 },
      facts: [{ id: 'f1', text: 'Prefers short answers in the morning' }, { id: 'f2', text: 'Working on the Jarvis 1.0 launch, due end of month' }, { id: 'f3', text: 'Has a cat called Miso' }],
      commitments: [{ id: 'c1', text: 'Send the launch email', when: 'Fri 7 Nov, 10:00', overdue: false }, { id: 'c2', text: 'Book the dentist', when: 'Mon 3 Nov, 09:00', overdue: true }],
      jobs: [{ id: 'j1a2b3c', title: 'Tech news', paused: false, next: 'Thu 6 Nov, 08:00', repeat: 'weekdays', last: 'Last: Summed up 6 stories on AI chips and a Mac update', bad: false },
        { id: 'j4d5e6f', title: 'Tidy Downloads', paused: true, next: 'Paused', repeat: 'Fri', last: "Didn't run: Allow File Edits & Commands is off", bad: true }],
      skills: [{ slug: 'export-figma-frames', name: 'Export Figma frames', description: 'When they want frames out of Figma as PNGs at 2x.' },
        { slug: 'weekly-invoice', name: 'Weekly invoice', description: 'When making the Friday invoice in Numbers from the hours sheet.' }], learnSkills: true,
      connections: [{ name: 'linear', remote: true, where: 'https://mcp.linear.app/mcp', enabled: true, state: 'connected', toolCount: 23, error: null },
        { name: 'notion', remote: true, where: 'https://mcp.notion.com/mcp', enabled: true, state: 'needs-login', toolCount: 0, error: 'Requires login.' },
        { name: 'everything', remote: false, where: 'npx -y @modelcontextprotocol/server-everything', enabled: true, state: 'error', toolCount: 0, error: 'spawn npx ENOENT' },
        { name: 'files', remote: false, where: 'npx -y @modelcontextprotocol/server-filesystem ~/Desktop', enabled: false, state: 'off', toolCount: 0, error: null }],
      name: 'JARVIS', look: 'jarvis', looks: [['jarvis', 'JARVIS'], ['glayos', 'GlayOS'], ['ultren', 'Ultren'], ['sarah', 'Sarah'], ['adrian', 'Adrian'], ['rita', 'Rita X']],
      pixelStyle: 'squares', restSpot: 'bottom-left', restTimeoutMin: 5, orbParked: false, sttEngine: 'whisper', roamMode: 'autonomous', orbActions: { rightClick: 'menu', middleClick: 'mute' },
      onboarded: !q.has('onboard'),
      profile: { name: 'Pingaksh', handle: '@pingaksh', role: 'AI Builder', bio: 'Building Catalaize 2.0', color: '#ffd644' },
      size: 'default', sizes: [['small', 'Small'], ['default', 'Default'], ['large', 'Large'], ['cursor', 'Cursor-shaped']],
      replies: 'voice', fishKey: true, fishModel: 'drama-3', fishFree: false,
      // ?tts=gemini: Gemini as the voice, its key saved.
      tts: new URLSearchParams(location.search).get('tts') === 'gemini' ? 'gemini' : 'kokoro', geminiKey: new URLSearchParams(location.search).get('tts') === 'gemini', geminiVoice: 'Kore',
      geminiVoices: [['Zephyr', 'Bright'], ['Puck', 'Upbeat'], ['Charon', 'Informative'], ['Kore', 'Firm']].map(([id, style]) => ({ id, style })),
      kokoro: {
        ok: true, bundled: true, ttsReady: true, sttReady: true, voice: 'bm_george',
        message: 'Bundled with app · Offline & unlimited (<100ms, no Ollama)',
        voices: [
          { id: 'bm_george', name: 'George (British)', style: 'Warm British butler' },
          { id: 'am_onyx', name: 'Onyx (Deep)', style: 'Deep & commanding' },
          { id: 'af_heart', name: 'Heart (US)', style: 'Warm & expressive' },
          { id: 'am_michael', name: 'Michael (US)', style: 'Relaxed & steady' },
          { id: 'bf_alice', name: 'Alice (British)', style: 'Cool & articulate' },
          { id: 'af_bella', name: 'Bella (US)', style: 'Sharp & confident' },
          { id: 'hf_alpha', name: 'Alpha (Hindi)', style: 'Hindi female' },
          { id: 'ef_dora', name: 'Dora (Spanish)', style: 'Spanish female' },
        ],
      },
      customVoiceApis: [
        { id: 'openai-tts', label: 'OpenAI TTS (Sample)', baseUrl: 'https://api.openai.com/v1/audio/speech', model: 'tts-1', voice: 'alloy', voices: ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'] },
      ],
      customVoiceId: 'openai-tts',
      privacy: {
        micMuted: false, aiMuted: false, screenHidden: false,
        commands: {
          muteMic: ['mute me', 'mute my mic', 'turn off my mic', 'switch off mic', 'stop listening'],
          muteAi: ['mute yourself', 'mute urself', 'be quiet', 'stop talking'],
          unmuteAi: ['unmute yourself', 'unmute urself', 'talk again'],
          hideScreen: ['hide screen', 'hide my screen', 'stop sharing screen', 'privacy mode'],
          showScreen: ['show screen', 'show my screen', 'share screen'],
        },
        labels: {
          muteMic: { label: 'Mute my mic', hint: 'Stops the AI from listening to your microphone.' },
          muteAi: { label: 'Mute AI voice', hint: 'Silences spoken replies while keeping text.' },
          unmuteAi: { label: 'Unmute AI voice', hint: 'Turns spoken replies back on.' },
          hideScreen: { label: 'Hide screen from AI', hint: 'Blocks screenshots, window reads, and live screen frames.' },
          showScreen: { label: 'Show screen to AI', hint: 'Allows the AI to see your screen again.' },
        },
      },
      // &shared: speaking with the AI's Gemini key, none saved for the voice.
      geminiShared: new URLSearchParams(location.search).has('shared'), geminiModel: 'gemini-3.8-flash-lite-tts',
      geminiModels: [{ id: 'gemini-3.8-flash-lite-tts', name: 'Flash Lite', per10s: 0.0015 }, { id: 'gemini-3.8-flash-tts', name: 'Flash', per10s: 0.00225 }],
      fishModels: [{ id: 'drama-3', name: 'Drama 3', perM: 50, promo: { perM: 10, until: '2026-12-01T08:00:00Z' } }, { id: 's2.1-pro', name: 'S2.1 Pro', perM: 15 }],
      // Hybrid models: a job on a model picked here (the sidecar sends these; active is the one a heavy job is on right now).
      hybrid: { on: true, jobs: [
        { kind: 'code', label: 'Coding and commands', value: '' },
        { kind: 'computer', label: 'Computer use', value: 'anthropic:claude-sonnet-5' },
        { kind: 'web', label: 'Web research', value: '' },
        { kind: 'draw', label: 'Drawing', value: '' },
        { kind: 'agents', label: 'Background agents', value: '' } ], active: '' },
      // Subagents: Scout has its own model, Builder follows hybrid's coding model (none set here, so it is off the crew).
      subagents: { on: true, delegate: 'auto', crew: [
        { id: 'scout', label: 'Scout', hint: 'Web research.', value: 'gemini:gemini-3.8-flash', via: 'own', uses: 'gemini:gemini-3.8-flash' },
        { id: 'builder', label: 'Builder', hint: 'Code, pages and scripts.', value: '', via: 'hybrid', uses: 'anthropic:claude-sonnet-5' },
        { id: 'writer', label: 'Writer', hint: 'Documents, slides and copy.', value: '', via: '', uses: '' } ] },
      // If a limit is reached: backups 1 and 2 (the Gemini model is free while Claude is at its limit, so it's in use).
      fallbacks: { on: true, slots: ['gemini:gemini-3.8-flash', ''], limited: [{ label: 'Claude', until: at + 40 * 60e3 }], using: 'gemini:gemini-3.8-flash' },
      // Effort per slot: '' is automatic (low); computer use is set to High, and backup 1 (Gemini, which only thinks at High) too.
      efforts: { default: '', computer: 'high', code: '', agents: '', draw: '', web: '', backup1: 'high', backup2: '' },
      voice: { on: true, keys: '⌃⌥', ready: true, mac: true, lang: 'auto', langOnline: null, studioSpeak: 'short', mute: true, autoListen: q.has('listen'), listenEvery: false, listenSecs: 8, listenChoices: [3, 5, 8, 10, 15], mics: [{ id: 'BuiltIn', name: 'MacBook Pro Microphone' }, { id: 'airpods', name: 'AirPods Pro' }], mic: '', micAuto: 'MacBook Pro Microphone', wake: !q.has('nowake'), wakeWord: false, wakeName: 'Jarvis', download: null }, askKeys: '⌥⌘', brief: { on: true, todoist: false, canTodoist: true }, focus: { until: null, task: '', list: ['YouTube', 'Reddit', 'X', 'Steam', 'Netflix'], custom: false }, sync: { dir: '', at: null, error: null, paused: false }, secondBrain: { saved: null, using: null, missing: false, found: [], home: '/Users/you' }, shortcuts: { talk: { value: 'control+option', pairs: [['control+option', 'Control+Option'], ['option+command', 'Option+Command'], ['control+command', 'Control+Command'], ['control+shift', 'Control+Shift'], ['option+shift', 'Option+Shift']] }, keys: [{ id: 'summon', words: 'Control+Option+S' }, { id: 'snap', words: 'Control+Option+A' }, { id: 'list', words: 'Control+Option+L' }] }, writeKeys: { value: 'option+command', pairs: [['option+command', 'Option+Command'], ['control+command', 'Control+Command'], ['control+shift', 'Control+Shift'], ['option+shift', 'Option+Shift']] },
      sound: true, notch: q.has('notch') || q.has('capsule') ? 'drop' : null, notchReal: q.has('notch'), actions: false, skipAllow: false, login: { on: true },
      update: { available: new URLSearchParams(location.search).has('update') && new URLSearchParams(location.search).get('update') !== 'failed' ? '0.9.1' : null, installing: false, checking: false, result: null },
      intro: false,
    };
    if (q.has('busy')) Object.assign(s, { busy: true, status: { state: 'busy', text: 'Reading notes.md' } });
    if (q.has('empty')) Object.assign(s, { recent: [], facts: [], commitments: [], jobs: [], skills: [], connections: [], usage: null });
    if (q.has('many')) {
      const things = ['Prefers short answers', 'Drinks oat flat whites', 'Works late on Thursdays', 'Has a cat called Miso', 'Training for a 10k in March', 'Learning Japanese', 'Uses Figma for design', 'Ships on Fridays', 'Allergic to peanuts', 'Sister is called Ana'];
      s.facts = Array.from({ length: 100 }, (_, i) => ({ id: `f${i}`, text: `${things[i % things.length]}${i >= things.length ? ` (${Math.floor(i / things.length) + 1})` : ''}` }));
      s.commitments = Array.from({ length: 14 }, (_, i) => ({ id: `c${i}`, text: `Follow up on item ${i + 1}`, when: 'Fri 7 Nov, 10:00', overdue: i < 2 }));
      s.recent = Array.from({ length: 30 }, (_, i) => ({ ...s.recent[i % s.recent.length], at: at - i * 70e3 }));
    }
    // ?problem: an error was shown earlier (General's Help gets Copy last error). ?note=bad: a failed save, with Copy details.
    // ?update=failed: the last check for updates failed (the button's tooltip says why).
    if (q.has('problem') || q.get('note') === 'bad') s.problem = { code: 'E30', at };
    if (q.get('note') === 'bad') setTimeout(() => window.__panel({ kind: 'note', text: "That key didn't save (E30). Try again.", bad: true, copy: true }), 400);
    if (q.get('update') === 'failed') s.update.result = { ok: false, error: "Couldn't check for updates. Check your internet." };
    if (q.has('checking')) s.update.checking = true;
    // ?studio: VoiceStudio is the voice provider (?studio=off: it isn't running; ?studio=engine: its engine isn't ready; ?studio=empty: no saved voices).
    const STUDIO = {
      on: { ok: true, engine: 'OmniVoice', voices: [{ id: 'a642d572', name: 'Ben' }, { id: 'fa08aff1', name: 'British · Female · Young Adult · High' }], voice: 'fa08aff1' },
      empty: { ok: true, engine: 'KittenTTS', voices: [], voice: null },
      off: { ok: false, reason: 'offline', message: 'Run VoiceStudio first.' },
      engine: { ok: false, reason: 'engine', message: "VoiceStudio's voice engine isn't ready (CosyVoice): not installed. Pick or install an engine in VoiceStudio, then press Check again." },
    };
    if (q.has('studio')) Object.assign(s, { tts: 'voicestudio', studio: STUDIO[q.get('studio')] ?? STUDIO.on });
    if (q.has('uptodate')) s.update.result = { ok: true, at: Date.now() + 60e3 };
    // ?v=0.1.36&from=0.1.35: What's new as it looks just after updating from one version to the other.
    if (q.get('v')) s.version = q.get('v');
    if (q.get('from')) s.whatsNewFrom = q.get('from');
    if (q.get('tab')) setTimeout(() => { if (q.get('mtab')) ui.mtab = q.get('mtab'); if (q.get('atab')) ui.tabs.abilities = q.get('atab'); show(q.get('tab')); }, 0);
    setTimeout(() => window.__panel({ kind: 'state', state: s }), 0);
    return async (cmd, args) => {
      if (cmd === 'pick_folder') return '/Users/you/Documents/Notes';
      if (cmd !== 'sidecar_send') return null;
      console.log('[preview] would send', JSON.stringify(args.msg));
      // A look change comes back as new state, as from the sidecar, so Jarvis's reaction can be seen.
      if (args.msg?.type === 'copy_problem') setTimeout(() => window.__panel({ kind: 'copied', which: 'problem', ok: q.get('copy') !== 'fail' }), 150);
      const id = args.msg?.id ?? '';
      if (id.startsWith('model:')) {
        const rest = id.slice(6), sep = rest.indexOf(':');
        if (sep > 0) {
          const pid = rest.slice(0, sep), mid = rest.slice(sep + 1);
          const p = s.providers.find((x) => x.id === pid), m = p?.models.find((x) => x.id === mid);
          if (p && m) s.model = { provider: pid, id: mid, name: m.name, providerLabel: p.label };
        }
        setTimeout(() => window.__panel({ kind: 'state', state: s }), 60);
      }
      if (id.startsWith('replies:')) { s.replies = id.slice(8); setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id.startsWith('voicemode_')) { s.voiceMode = id.slice(10); setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id.startsWith('geminivoice:')) { s.geminiVoice = id.slice(12); setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id.startsWith('geminimodel:')) { s.geminiModel = id.slice(12); setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id.startsWith('fishmodel:')) { s.fishModel = id.slice(10); setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'kokoro_check' || id === 'kokoro_download') { setTimeout(() => window.__panel({ kind: 'note', text: 'Offline speech models ready (kokoro-multi-lang-v1_0 + sherpa-onnx-whisper-small).' }), 80); }
      if (id === 'voice' && s.voice) { s.voice.on = !s.voice.on; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'wakeword' && s.voice) { s.voice.wakeWord = !s.voice.wakeWord; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'snoozelisten' && s.voice) { s.voice.snoozeListen = !s.voice.snoozeListen; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'mutetalk' && s.voice) { s.voice.mute = !s.voice.mute; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id.startsWith('mic:') && s.voice) { s.voice.mic = id.slice(4); setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'sound') { s.sound = !s.sound; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'actions') { s.actions = !s.actions; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'skipallow') { s.skipAllow = !s.skipAllow; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'learnskills') { s.learnSkills = !s.learnSkills; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'morningbrief' && s.brief) { s.brief.on = !s.brief.on; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'brieftodoist' && s.brief) { s.brief.todoist = !s.brief.todoist; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'privacy:reset' && s.privacy) {
        s.privacy.commands = {
          muteMic: ['mute me', 'mute my mic', 'turn off my mic', 'switch off mic', 'stop listening'],
          muteAi: ['mute yourself', 'mute urself', 'be quiet', 'stop talking'],
          unmuteAi: ['unmute yourself', 'unmute urself', 'talk again'],
          hideScreen: ['hide screen', 'hide my screen', 'stop sharing screen', 'privacy mode'],
          showScreen: ['show screen', 'show my screen', 'share screen'],
        };
        setTimeout(() => { window.__panel({ kind: 'state', state: s }); window.__panel({ kind: 'note', text: 'Privacy voice commands reset to defaults.' }); }, 60);
      }
      if (id.startsWith('size:')) { s.size = id.slice(5); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('pixelstyle:')) { s.pixelStyle = id.slice(11) === 'dots' ? 'dots' : 'squares'; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'orb_toggle') { s.orbParked = !s.orbParked; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'roam:autonomous' || id === 'roam:cursor') { s.roamMode = id.slice(5); setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id.startsWith('orb_rclick:')) { s.orbActions = { ...(s.orbActions || {}), rightClick: id.slice(11) }; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id.startsWith('orb_mclick:')) { s.orbActions = { ...(s.orbActions || {}), middleClick: id.slice(11) }; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'reopen_onboarding') { s.onboarded = false; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (args.msg?.type === 'panel_profile' && args.msg.profile) { s.profile = { ...s.profile, ...args.msg.profile }; setTimeout(() => { window.__panel({ kind: 'state', state: s }); window.__panel({ kind: 'note', text: `Saved profile for ${s.profile.name}.` }); }, 60); }
      if (args.msg?.type === 'panel_onboard_complete') { s.onboarded = true; if (args.msg.profile) s.profile = { ...s.profile, ...args.msg.profile }; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id.startsWith('rest_timeout:')) { s.restTimeoutMin = Number(id.slice(13)) || 0; setTimeout(() => { window.__panel({ kind: 'state', state: s }); window.__panel({ kind: 'note', text: s.restTimeoutMin ? `Auto-rest timer set to ${s.restTimeoutMin} min.` : 'Auto-rest disabled.' }); }, 60); }
      if (id === 'stt:whisper' || id === 'stt:webspeech') { s.sttEngine = id.slice(4); setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (args.msg?.type === 'panel_ask') { s.recent = [{ kind: 'ask', text: args.msg.text, at: Date.now() }, ...s.recent]; setTimeout(() => { window.__panel({ kind: 'state', state: s }); window.__panel({ kind: 'note', text: `Sent to ${s.name}.` }); }, 80); }
      if (id.startsWith('tts:')) { s.tts = id.slice(4); s.studio = s.tts === 'voicestudio' ? STUDIO[q.get('studio')] ?? STUDIO.on : null; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('kokorovoice:') && s.kokoro) { s.kokoro.voice = id.slice(12); setTimeout(() => window.__panel({ kind: 'state', state: s }), 80); }
      if (id.startsWith('customvoice:pick:')) { s.customVoiceId = id.slice(17); setTimeout(() => window.__panel({ kind: 'state', state: s }), 80); }
      if (id.startsWith('customvoice:remove:')) { const rid = id.slice(19); s.customVoiceApis = s.customVoiceApis.filter((x) => x.id !== rid); if (s.customVoiceId === rid) s.customVoiceId = s.customVoiceApis[0]?.id ?? ''; setTimeout(() => window.__panel({ kind: 'state', state: s }), 80); }
      if (id.startsWith('customvoice:voice:')) { const rest = id.slice(18), i = rest.indexOf(':'); if (i > 0) { const cid = rest.slice(0, i), v = rest.slice(i + 1); s.customVoiceApis = s.customVoiceApis.map((x) => (x.id === cid ? { ...x, voice: v } : x)); setTimeout(() => window.__panel({ kind: 'state', state: s }), 80); } }
      if (id === 'privacy:mic') { s.privacy.micMuted = !s.privacy.micMuted; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'privacy:ai') { s.privacy.aiMuted = !s.privacy.aiMuted; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'privacy:screen') { s.privacy.screenHidden = !s.privacy.screenHidden; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (args.msg?.type === 'panel_local_add') {
        const nid = args.msg.label.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `api-${Date.now()}`;
        s.localServers = [...s.localServers, { id: nid, label: args.msg.label, custom: true, baseUrl: args.msg.baseUrl, on: true, note: '' }];
        setTimeout(() => { window.__panel({ kind: 'state', state: s }); window.__panel({ kind: 'note', text: `Added custom API “${args.msg.label}”.` }); }, 80);
      }
      if (id.startsWith('local:remove:')) { const rid = id.slice(13); s.localServers = s.localServers.filter((x) => !(x.custom && x.id === rid)).map((x) => (x.id === rid ? { ...x, on: false } : x)); setTimeout(() => window.__panel({ kind: 'state', state: s }), 80); }
      if (args.msg?.type === 'panel_custom_voice_add') {
        const nid = args.msg.label.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `voice-${Date.now()}`;
        const vs = (args.msg.voices || args.msg.voice || 'alloy').split(',').map((x) => x.trim()).filter(Boolean);
        const item = { id: nid, label: args.msg.label, baseUrl: args.msg.baseUrl, model: args.msg.model || 'tts-1', voice: args.msg.voice || vs[0] || 'alloy', voices: vs.length ? vs : ['alloy'] };
        s.customVoiceApis = [...s.customVoiceApis, item]; s.customVoiceId = nid;
        setTimeout(() => { window.__panel({ kind: 'state', state: s }); window.__panel({ kind: 'note', text: `Added custom voice API “${item.label}”.` }); }, 80);
      }
      if (args.msg?.type === 'panel_privacy_cmd' && s.privacy?.commands?.[args.msg.action]) {
        s.privacy.commands[args.msg.action] = args.msg.phrases.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
        setTimeout(() => { window.__panel({ kind: 'state', state: s }); window.__panel({ kind: 'note', text: 'Updated privacy voice commands.' }); }, 80);
      }
      if (id.startsWith('studiovoice:') && s.studio) { s.studio.voice = id.slice(12) === 'default' ? null : id.slice(12); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'secondbrainclear') { s.secondBrain = { saved: null, using: null, missing: false, found: [] }; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      // The Second brain page's checks and saves, answered with sample results (everything there, or to be made).
      const sbm = args.msg;
      if (sbm?.type === 'secondbrain' && sbm.op === 'check') {
        const status = Object.fromEntries(Object.entries(sbm.form).map(([k, v]) => [k, v ? { path: v, status: sbm.mode === 'create' ? 'will create' : 'found' } : { path: '', status: 'unset' }]));
        const r = sbm.form.root, found = r && sbm.mode !== 'create' ? { raw: `${r}/_raw`, context: `${r}/_context`, research: '', projects: `${r}/projects`, agents: `${r}/.agents` } : {};
        setTimeout(() => window.__panel({ kind: 'brain', op: 'check', seq: sbm.seq, status, found }), 80);
      }
      if (sbm?.type === 'secondbrain' && (sbm.op === 'save' || sbm.op === 'create')) {
        s.secondBrain = { saved: { ...sbm.form }, using: { ...sbm.form }, missing: false, found: ['raw', 'context (wiki)', 'projects', 'skills'] };
        setTimeout(() => window.__panel({ kind: 'state', state: s }), 120);
      }
      if (id === 'modelparams:reset' && s.modelParams) { s.modelParams.current = { thinking: 'auto', contextWindow: 0, balance: 'auto', temperature: null, topP: null, maxTokens: 0, repeatPenalty: null, customized: false }; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (args.msg?.type === 'panel_model_params' && s.modelParams) { s.modelParams.current = { ...s.modelParams.current, ...args.msg.patch, customized: true }; setTimeout(() => window.__panel({ kind: 'state', state: s }), 60); }
      if (id === 'lite') { s.lite = !s.lite; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'hybrid') { s.hybrid.on = !s.hybrid.on; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'backups') { s.fallbacks.on = !s.fallbacks.on; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('effort_')) { const at = id.indexOf(':'); s.efforts[id.slice(7, at)] = id.slice(at + 1); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (s.voice && ['autolisten', 'listenevery'].includes(id)) { const k = id === 'autolisten' ? 'autoListen' : 'listenEvery'; s.voice[k] = !s.voice[k]; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (s.voice && id.startsWith('speechlang:')) { s.voice.lang = id.slice(11); s.voice.langOnline = ['ar-SA', 'he-IL'].includes(s.voice.lang) ? true : null; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (s.voice && id.startsWith('listensecs:')) { s.voice.listenSecs = Number(id.slice(11)); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      // Removing a row (a skill, connection, job, fact or commitment) comes back as new state, as from the sidecar.
      const gone = [[/^skill:forget:(.+)$/, 'skills', (x, v) => x.slug === v], [/^mcp:remove:(.+)$/, 'connections', (x, v) => x.name === v], [/^job:remove:(.+)$/, 'jobs', (x, v) => x.id === v],
        [/^forget:(.+)$/, 'facts', (x, v) => x.id === v], [/^(?:done|drop):(.+)$/, 'commitments', (x, v) => x.id === v]].find(([re]) => re.test(id));
      if (gone) { const v = id.match(gone[0])[1]; s[gone[1]] = s[gone[1]].filter((x) => !gone[2](x, v)); setTimeout(() => window.__panel({ kind: 'state', state: s }), Number(q.get('lag') ?? 120)); }
      if (id.startsWith('look:')) { s.look = id.slice(5); s.name = s.looks.find(([v]) => v === s.look)?.[1] ?? s.name; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      return null;
    };
  }
})();
