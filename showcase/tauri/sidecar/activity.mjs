// What Jarvis is doing and has done, in plain words, for the panel: "Reading notes.md" while a tool runs,
// then "Read notes.md" in the recent list. Only names a file, app or site,
// never a path, a command or what was typed.
// Either slash, whatever the OS: a Windows path must never show in full on a Mac, or the other way round.
const base = (p) => String(p ?? '').split(/[\\/]+/).filter(Boolean).at(-1) || 'a folder';
const host = (u) => { try { return new URL(String(u)).hostname.replace(/^www\./, ''); } catch { return 'a page'; } };
const short = (s, n = 28) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const appOf = (t) => { t = String(t ?? '').trim(); return !t || t === 'screen' || t === 'front' || t.startsWith('window:') ? '' : short(t, 20); };

// [while it runs, once it's done] for a tool call; null for the ones that aren't worth a line.
export function describe(name, args = {}) {
  switch (name) {
    case 'take_screenshot': { const a = appOf(args.target); return a ? [`Looking at ${a}`, `Looked at ${a}`] : ['Looking at your screen', 'Looked at your screen']; }
    case 'list_windows': return ['Checking your windows', 'Checked your windows'];
    case 'read_window': { const a = appOf(args.target); return a ? [`Reading ${a}`, `Read ${a}`] : ['Reading a window', 'Read a window']; }
    case 'act_in_app': { const a = appOf(args.target); return a ? [`Working in ${a}`, `Worked in ${a}`] : ['Working in an app', 'Worked in an app']; }
    case 'draw': return (args.beats ?? []).length ? ['Drawing on your screen', 'Drew on your screen'] : ['Changing the drawing', 'Changed the drawing'];
    case 'see_photo': return args.url ? [`Looking at a picture on ${host(args.url)}`, `Looked at a picture on ${host(args.url)}`] : ['Looking at a picture', 'Looked at a picture'];
    case 'read_file': return [`Reading ${short(base(args.path))}`, `Read ${short(base(args.path))}`];
    case 'list_files': return [`Looking in ${short(base(args.dir))}`, `Looked in ${short(base(args.dir))}`];
    case 'search_files': return ['Searching your files', 'Searched your files'];
    case 'write_file': return [`Saving ${short(base(args.path))}`, `Saved ${short(base(args.path))}`];
    case 'run_command': return ['Running a command', 'Ran a command'];
    case 'web_fetch': return [`Opening ${host(args.url)}`, `Read ${host(args.url)}`];
    case 'web_search': return ['Searching the web', 'Searched the web'];
    case 'remember_commitment': return ['Adding a reminder', 'Added a reminder'];
    case 'update_commitment': return ['Updating a reminder', 'Updated a reminder'];
    case 'forget_fact': return ['Forgetting it', 'Forgot it'];
    case 'start_focus': return ['Starting a focus block', 'Started a focus block'];
    case 'stop_focus': return ['Ending the focus block', 'Ended the focus block'];
    case 'snooze_reminder': return ['Snoozing a reminder', 'Snoozed a reminder'];
    case 'use_skill': return [`Following ${short(args.name)}`, `Followed ${short(args.name)}`];
    case 'save_skill': return [`Learning ${short(args.name)}`, `Learned: ${short(args.name)}`];
    case 'install_skill': return [args.name ? `Installing ${short(args.name)}` : 'Installing a skill', args.name ? `Installed ${short(args.name)}` : 'Installed a skill'];
    case 'forget_skill': return ['Forgetting a skill', 'Forgot a skill'];
    case 'add_connection': return args.name ? [`Connecting ${short(args.name)}`, `Connected ${short(args.name)}`] : ['Checking connections', 'Checked connections'];
    case 'remove_connection': return [`Removing ${short(args.name)}`, `Removed ${short(args.name)}`];
    case 'connection_tools': return [`Checking ${short(args.server)}`, `Checked ${short(args.server)}`];
    case 'use_connection': return [`Using ${short(args.server)}`, `Used ${short(args.server)}`];
    case 'schedule_job': return [`Scheduling ${short(args.title)}`, `Scheduled ${short(args.title)}`];
    case 'update_job': return args.action === 'run_now' ? ['Starting a job', 'Started a job'] : ['Updating a job', 'Updated a job'];
    case 'music_play': return [`Playing ${short(args.query || 'music')}`, `Played ${short(args.query || 'music')}`];
    case 'music_control': return ['Controlling media', `Media: ${args.action || 'updated'}`];
    case 'google_app': return [`Opening ${short(args.app || 'Google')}`, `Used ${short(args.app || 'Google')}`];
    case 'open': {
      const t = String(args.target ?? '');
      const what = /^https?:\/\//i.test(t) ? host(t) : /^mailto:/i.test(t) ? 'an email' : short(base(t));
      return [`Opening ${what}`, `Opened ${what}`];
    }
    default: return null;
  }
}

// The recent list: newest first, at most `max` lines. Persisted when `load`/`save` are provided so
// the Dashboard's clickable Recent History lets users inspect full prompts, tools, AI replies, re-run, or delete.
export function createActivity({ max = 25, now = () => Date.now(), initial = null, onSave = null } = {}) {
  let seq = 0;
  const recent = Array.isArray(initial)
    ? initial.filter((x) => x && typeof x.text === 'string').slice(0, max).map((x) => ({
      id: x.id || `h${++seq}-${x.at || 0}`,
      at: Number(x.at) || 0,
      kind: x.kind || 'ask',
      text: x.text,
      ...(x.prompt ? { prompt: String(x.prompt).slice(0, 2000) } : {}),
      ...(x.reply ? { reply: String(x.reply).slice(0, 4000) } : {}),
      ...(Array.isArray(x.tools) ? { tools: x.tools.slice(0, 16) } : {}),
      ...(x.model ? { model: String(x.model).slice(0, 80) } : {}),
      ...(x.look ? { look: String(x.look).slice(0, 32) } : {}),
      ...(Number.isFinite(x.ms) ? { ms: x.ms } : {}),
      ...(x.error ? { error: String(x.error).slice(0, 400) } : {}),
    }))
    : [];
  const running = new Map();
  const persist = () => { if (onSave) try { onSave(recent); } catch {} };
  const add = (kind, text, extra = {}) => {
    const entry = { id: `a${++seq}-${now()}`, at: now(), kind, text, ...extra };
    recent.unshift(entry);
    recent.length = Math.min(recent.length, max);
    persist();
    return entry.id;
  };
  return {
    recent,
    asked(text, meta = {}) {
      const full = String(text ?? '').trim().slice(0, 2000);
      return add('ask', short(text, 80), {
        prompt: full,
        reply: '',
        tools: [],
        ...(meta.model ? { model: String(meta.model).slice(0, 80) } : {}),
        ...(meta.look ? { look: String(meta.look).slice(0, 32) } : {}),
      });
    },
    noteTool(askId, text, bad = false) {
      if (!askId || !text) return;
      const item = recent.find((r) => r.id === askId);
      if (!item) return;
      if (!Array.isArray(item.tools)) item.tools = [];
      if (item.tools.length < 16) item.tools.push({ text: String(text).slice(0, 120), bad: !!bad });
      persist();
    },
    answered(askId, reply, { ms = null, error = null } = {}) {
      if (!askId) return;
      const item = recent.find((r) => r.id === askId);
      if (!item) return;
      if (typeof reply === 'string' && reply.trim()) item.reply = reply.trim().slice(0, 4000);
      if (Number.isFinite(ms)) item.ms = Math.max(0, Math.round(ms));
      if (error) { item.error = String(error).slice(0, 400); if (!item.reply) item.kind = 'bad'; }
      persist();
    },
    get(id) { return recent.find((r) => r.id === id) ?? null; },
    remove(id) {
      const idx = recent.findIndex((r) => r.id === id);
      if (idx < 0) return false;
      recent.splice(idx, 1);
      persist();
      return true;
    },
    clear() { recent.length = 0; persist(); },
    // A drawing handed part of the work on: said in the list like anything else it did.
    handoff(task) { return add('did', `Handed off: ${short(task, 60)}`); },
    // A skill the learning pass kept, so nothing is learned silently.
    learned(name, updated = false) { return add('did', `${updated ? 'Improved' : 'Learned'}: ${short(name, 60)}`); },
    // Every tool is tracked, even ones with no line, so stopped() can say which never finished.
    start(id, name, args) { const d = describe(name, args); running.set(id, d); return d?.[0] ?? null; },
    end(id, isError) { const d = running.get(id); running.delete(id); if (d) add(isError ? 'bad' : 'did', isError ? `Couldn't finish: ${d[1].charAt(0).toLowerCase()}${d[1].slice(1)}` : d[1]); },
    // What it's doing right now (the newest tool still running), or null.
    doing() { return [...running.values()].filter(Boolean).at(-1)?.[0] ?? null; },
    // The request ended: the ids of tools that never reported back (it was cancelled mid-call).
    stopped() { const left = [...running.keys()]; running.clear(); return left; },
  };
}
