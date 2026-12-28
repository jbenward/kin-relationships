// Relationships screen. Talks to the platform with postMessage, like the other Kin apps.
import * as E from './lib/engine.js';
import * as A from './lib/aliases.js';
import * as AT from './lib/aliastab.js';
import * as T from './lib/transfer.js';
import * as SP from './lib/syncpanel.js';
import * as C from './lib/chrome.js';
import * as H from './lib/hiddenpeople.js';


const inFrame = window.parent !== window;
const waiting = new Map(); // id -> { kind, path, done }
let reqSeq = 1;
let onKins = () => {};
const bridgeLog = []; // last few replies, shown when loading fails (helps on phones, where there's no console)

function logBridge(line) {
  bridgeLog.push(line);
  if (bridgeLog.length > 8) bridgeLog.shift();
}

window.addEventListener('message', (ev) => {
  let m = ev.data;
  // Some app versions deliver replies as JSON text rather than objects.
  if (typeof m === 'string') {
    try { m = JSON.parse(m); } catch { return; }
  }
  if (!m || typeof m.kin !== 'string') return;
  if (m.kin === 'kins') onKins(m);
  let id = m.id;
  if (id === undefined || id === null || !waiting.has(id)) {
    // A reply without our id: give it to the oldest request of the same kind (and path, for files).
    id = [...waiting.keys()].find((k) => {
      const w = waiting.get(k);
      return w.kind === m.kin && (m.path === undefined || w.path === undefined || w.path === m.path);
    });
  }
  if (id === undefined) return;
  const w = waiting.get(id);
  waiting.delete(id);
  logBridge(`${m.kin}${m.path ? ` ${m.path}` : ''}: ok=${m.ok}${m.id === undefined ? ', no id' : ''}${m.status ? `, status ${m.status}` : ''}${m.error ? `, ${String(m.error).slice(0, 80)}` : ''}`);
  w.done(m);
});

function send(msg, timeoutMs = 20000) {
  if (!inFrame) return mock(msg);
  const id = reqSeq++;
  return new Promise((resolve) => {
    waiting.set(id, { kind: msg.kin, path: msg.path, done: resolve });
    window.parent.postMessage({ ...msg, id }, '*');
    setTimeout(() => {
      if (waiting.has(id)) {
        waiting.delete(id);
        logBridge(`${msg.kin}${msg.path ? ` ${msg.path}` : ''}: no answer in ${Math.round(timeoutMs / 1000)} s`);
        resolve({ kin: msg.kin, ok: false, timedOut: true, summary: 'No answer from the app. Try again.' });
      }
    }, timeoutMs);
  });
}

// Treat a reply as failed only when it says so: some app versions leave out `ok` on success.
const failed = (r) => r.ok === false;
const replyText = (r) => [r.error, r.message, r.summary, r.status].filter((x) => x !== undefined && x !== null).map(String).join(' ').slice(0, 200);
const isNotFound = (r) => r.status === 404 || /not.?found|no such|does ?n.?t exist|404|ENOENT/i.test(replyText(r));

async function readFile(path, fallback) {
  let r = await send({ kin: 'files.read', path });
  if (failed(r) && !r.timedOut) r = await send({ kin: 'files.read', path }); // one retry
  if (failed(r) && isNotFound(r)) return fallback; // a file not written yet, reported as an error by some app versions
  if (failed(r)) throw new Error(`Could not read ${path}${r.timedOut ? ' (no answer)' : ''}: ${replyText(r) || 'no reason given'}`);
  const body = r.body;
  if (body === null || body === undefined || body === '') return fallback;
  try {
    if (typeof body === 'string') return JSON.parse(body);
    if (typeof body.text === 'function') return JSON.parse(await body.text());
    if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return JSON.parse(new TextDecoder().decode(body));
    return typeof body === 'object' ? body : fallback;
  } catch {
    return fallback;
  }
}

// Writes to one file are queued and merged: the platform refuses writing the same file more than
// about once a second, so a burst (like Add all) sends only the latest value, once.
const writes = new Map(); // path -> { value, promise }
async function writeFile(path, value, { quiet = false } = {}) {
  const pending = writes.get(path);
  if (pending) {
    pending.value = value;
    return pending.promise;
  }
  const entry = { value };
  entry.promise = (async () => {
    await new Promise((r) => setTimeout(r, 300)); // let a burst settle
    writes.delete(path);
    const body = JSON.stringify(entry.value, null, 2);
    let r = await send({ kin: 'files.write', path, body });
    if (failed(r) && !r.timedOut) {
      await new Promise((res) => setTimeout(res, 1500));
      r = await send({ kin: 'files.write', path, body });
    }
    if (failed(r) && !quiet) toast(`Couldn't save ${path.split('/').pop()}. Try again.`);
    return !failed(r);
  })();
  writes.set(path, entry);
  return entry.promise;
}

async function saveSharing(feed) { app.sharing = E.normalizeSharing({ feed }); await writeFile('sharing.json', app.sharing); }

function runAction(name, input) {
  return send({ kin: 'action', name, input }, 1230000);
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const paths = (id) => ({ config: `kins/${String(id).replace(/[^A-Za-z0-9_-]/g, '_')}/config.json`, state: `kins/${String(id).replace(/[^A-Za-z0-9_-]/g, '_')}/state.json` });
const view = document.getElementById('view');
let toastTimer;
function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3500);
}

// ---------- Preview outside the platform ----------
const mockFiles = new Map();
function mock(msg) {
  const ok = (extra) => Promise.resolve({ kin: msg.kin, ok: true, ...extra });
  if (msg.kin === 'kins') {
    setTimeout(() => onKins({ kin: 'kins', ok: true, kins: [{ id: 'demo1', name: 'Abella' }, { id: 'demo2', name: 'Second Kin' }], current: 'demo1' }), 0);
    return ok({});
  }
  if (msg.kin === 'files.read') return ok({ path: msg.path, body: mockFiles.get(msg.path) ?? null });
  if (msg.kin === 'files.write') { mockFiles.set(msg.path, msg.body); return ok({ path: msg.path }); }
  if (msg.kin === 'action') {
    const p = paths(msg.input?.kin || 'demo1').state;
    const st = E.normalizeState(JSON.parse(mockFiles.get(p) || 'null'));
    if (msg.name === 'run_now') {
      st.pending.push({ id: E.newId('d'), at: new Date().toISOString(), status: 'pending', dev: { kind: 'new', title: 'Coworker Dev', category: 'social', mood: 'excited', people: ['Dev'], secret: false, text: 'She met Dev at the new job and they had coffee together.' } });
    } else if (msg.name === 'approve' || msg.name === 'decline') {
      const x = st.pending.find((q) => q.id === msg.input.id);
      if (x) { x.status = msg.name === 'approve' ? 'approved' : 'declined'; if (msg.name === 'approve') E.applyDevelopment(st, x.dev); }
    } else if (msg.name === 'veto') E.vetoEntry(st, msg.input.id);
    else if (msg.name === 'refresh_bond') st.bondSuggestion = { stage: 'close', note: 'We talk every night.', at: new Date().toISOString() };
    mockFiles.set(p, JSON.stringify(st));
    return new Promise((r) => setTimeout(() => r({ kin: 'action', ok: true, summary: 'Done (preview only).' }), 400));
  }
  return ok({});
}

// ---------- State ----------
const app = { myAlias: '', aliases: [], pasteBox: false, kins: [], kinId: null, cfg: E.normalizeConfig(null), st: E.normalizeState(null), tab: 'now', busy: false, loaded: false, sharing: E.defaultSharing(), hidden: null };
const kinName = () => app.kins.find((k) => k.id === app.kinId)?.name || 'your Kin';

async function loadKin(id) {
  app.kinId = id;
  app.loaded = false;
  render();
  try {
    const cfg = await readFile(paths(id).config, null);
    const st = await readFile(paths(id).state, null);
    app.aliases = A.readAliasFile(await readFile('aliases.json', null));
    await loadMyAlias();
    app.sharing = E.normalizeSharing(await readFile('sharing.json', null));
    app.hidden = ((await readFile(H.HIDDEN_FILE, null))?.kins || {})[id] || null;
    if (app.kinId !== id) return;
    app.cfg = E.normalizeConfig(cfg);
    app.st = E.normalizeState(st);
    app.loaded = true;
  } catch (err) {
    view.innerHTML = `<div class="card"><h2>Couldn't load</h2><p class="muted">${esc(err.message)}</p><details class="small muted"><summary>Details</summary>${esc(bridgeLog.join(' | '))}</details></div>`;
    return;
  }
  render();
  startSync();
}

async function reloadState() {
  const st = await readFile(paths(app.kinId).state, null);
  app.st = E.normalizeState(st);
}

const saveCfg = () => writeFile(paths(app.kinId).config, app.cfg);

async function act(name, input, label) {
  if (app.busy) return;
  app.busy = true;
  render();
  const r = await runAction(name, { kin: app.kinId, ...input });
  app.busy = false;
  await reloadState();
  toast(failed(r) ? (r.summary || 'That did not work. Try again.') : (r.summary || label || 'Done.'));
  render();
}

// ---------- Views ----------
const ago = (iso) => {
  const h = (Date.now() - Date.parse(iso)) / 3600e3;
  return h < 1 ? 'just now' : h < 48 ? `${Math.round(h)}h ago` : `${Math.round(h / 24)}d ago`;
};
// In Surprise me mode a hidden storyline stays covered here until you have looked at it in Secrets, Secrets.
const coveredThread = (t) => !!t && t.secret === true && app.cfg.settings.approval === 'auto' && !t.revealed;
const coveredEntry = (e) => e.secret === true && coveredThread(app.st.threads.find((t) => t.id === e.threadId) || { secret: true });
const coverCard = '<div class="item"><b>🔒 Something she\'s keeping</b><div class="small muted">Look at it in Secrets, Secrets to uncover it.</div></div>';
const moodChip = (m) => `<span class="chip mood-${esc(m)}">${esc(m)}</span>`;


// People she keeps private (from Intimacy Tracker, only with "Also sync private story details"). A Look or Snoop here counts in every app.
function hiddenCard() {
  if (!app.hidden) return '';
  const inStories = app.st.threads.filter((t) => t.secret === true && !t.revealed).flatMap((t) => t.people || []);
  const rows = H.cardsToShow(app.hidden, inStories);
  if (!rows.length) return '';
  const row = (p) => p.revealed
    ? `<div class="item">${esc(H.revealedLine(p))}</div>`
    : `<div class="item"><b>🔒 ${esc(kinName())} has a secret</b><div class="small muted">Someone she keeps private.</div>
      <div class="row" style="margin-top:6px"><button class="btn" data-hid="look" data-id="${esc(p.id)}">Look</button><button class="btn ghost" data-hid="snoop" data-id="${esc(p.id)}">Snoop</button></div>
      <div class="small muted">Look is open: she knows you looked. Snoop is sneaky, and she might notice.</div></div>`;
  return `<div class="card"><h2>Kept private</h2>${rows.map(row).join('')}</div>`;
}

function viewNow() {
  const s = app.cfg.settings;
  const pend = app.st.pending.filter((p) => p.status === 'pending');
  const threads = E.activeThreads(app.st);
  const state = s.level === 'off' ? 'Off. Nothing happens between chats.' : s.paused ? 'Paused.' : `${E.LEVEL_INFO[s.level]} ${s.approval === 'ask' ? 'Asks you first.' : 'Surprises you.'}`;
  const sug = app.st.bondSuggestion;
  return `
    <div class="card"><h2>${esc(kinName())}'s life between chats</h2>
      <p class="muted">${esc(state)}</p>
      <div class="row">
        <button class="btn primary" data-act="run_now" ${app.busy || s.level === 'off' || s.paused ? 'disabled' : ''}>${app.busy ? 'Asking…' : 'Check now'}</button>
        ${s.level !== 'off' ? `<button class="btn" data-pause>${s.paused ? 'Resume' : 'Pause'}</button>` : '<button class="btn" data-tab-go="settings">Turn on…</button>'}
      </div>
      ${app.st.lastRunAt ? `<p class="small muted">Last checked ${ago(app.st.lastRunAt)}.</p>` : ''}
    </div>
    ${pend.length ? `<div class="card"><h2>Waiting for you</h2>${pend.map((p) => `
      <div class="item"><div>${moodChip(p.dev.mood)} <b>${esc(p.dev.title || p.dev.story)}</b> <span class="muted small">${esc(p.dev.kind)} · ${esc(p.dev.category)}${p.dev.secret ? ' · secret' : ''}</span></div>
      <p>${esc(p.dev.text)}</p>
      <div class="row"><button class="btn primary" data-act="approve" data-id="${esc(p.id)}" ${app.busy ? 'disabled' : ''}>Approve</button><button class="btn" data-act="decline" data-id="${esc(p.id)}" ${app.busy ? 'disabled' : ''}>Decline</button></div></div>`).join('')}</div>` : ''}
    <div class="card"><h2>With you</h2>
      <div class="row"><select id="bondStage">${E.BOND_STAGES.map((b) => `<option ${b === app.cfg.bond.stage ? 'selected' : ''}>${b}</option>`).join('')}</select>
      <input type="text" id="bondNote" class="grow" maxlength="200" placeholder="Where things stand, in a line" value="${esc(app.cfg.bond.note)}">
      <button class="btn" data-act="refresh_bond" ${app.busy ? 'disabled' : ''}>Ask her</button></div>
      ${sug ? `<p class="small">She says: <b>${esc(sug.stage)}</b>${sug.note ? ` · ${esc(sug.note)}` : ''} <button class="btn ghost" data-use-bond>Use this</button></p>` : ''}
    </div>
    <div class="card"><h2>Open storylines</h2>${threads.length ? threads.map((t) => {
      if (coveredThread(t)) return coverCard;
      const stages = E.CATEGORIES[t.category].stages;
      return `<div class="item"><b>${esc(t.title)}</b> <span class="muted small">${esc(t.category)}${t.secret ? ' · secret' : ''}${E.outcomeText(t) ? ` · ${esc(E.outcomeText(t))}` : ''}</span>
        <div class="steps">${stages.map((n, i) => `<i class="${i < t.stage ? 'done' : i === t.stage ? 'cur' : ''}" title="${esc(n)}"></i>`).join('')}</div>
        <div class="small muted">${esc(E.stageName(t))}${t.people.length ? ` · ${esc(t.people.join(', '))}` : ''}</div></div>`;
    }).join('') : '<p class="muted">Nothing open.</p>'}</div>
    ${(() => { const past = E.pastThreads(app.st); return past.length ? `<div class="card"><h2>Behind her</h2>${past.map((t) => coveredThread(t) ? coverCard : `<div class="item"><b>${esc(t.title)}</b> <span class="muted small">${esc(t.category)}${t.secret ? ' · still secret' : ''}</span><div class="small muted">${esc(E.outcomeText(t))}${t.people.length ? ` · ${esc(t.people.join(', '))}` : ''}</div></div>`).join('')}<p class="small muted">These can still weigh on her: guilt if it stayed secret, some relief if it came out.</p></div>` : ''; })()}`;
}

function viewTimeline() {
  const items = [...app.st.timeline].reverse();
  if (!items.length) return '<div class="card"><p class="muted">Nothing has happened yet.</p></div>';
  return `<div class="card">${items.map((e) => coveredEntry(e) ? coverCard : `
    <div class="item ${e.status === 'vetoed' ? 'struck' : ''}">
      <div>${moodChip(e.mood)} <span class="muted small">${ago(e.at)} · ${esc(e.category)} · ${esc(e.stage)}${e.secret ? ' · secret' : ''}</span></div>
      <p>${esc(e.text)}</p>
      ${e.people.length ? `<div class="small muted">${esc(e.people.join(', '))}</div>` : ''}
      ${e.status === 'live' ? `<button class="btn ghost danger" data-act="veto" data-id="${esc(e.id)}" ${app.busy ? 'disabled' : ''}>Take back</button>` : '<span class="small muted">Taken back</span>'}
    </div>`).join('')}</div>`;
}

// Which Kin knows which alias (the grid is shared by every Kin app).
function viewAliases() { return AT.aliasTabHtml({ aliases: app.aliases, kins: app.kins, kinId: app.kinId }); }
const aliasGrid = {
  get aliases() { return app.aliases; },
  get kins() { return app.kins; },
  toast,
  rerender: () => render(),
  save: (list) => saveAliases(list),
};
view.addEventListener('click', (e) => { if (app.tab === 'aliases') AT.aliasTabEvent(e, aliasGrid); });
view.addEventListener('change', (e) => { if (app.tab === 'aliases') AT.aliasTabEvent(e, aliasGrid); });

function viewBringIn() {
  const you = A.liveAliases(app.aliases);
  return `<div class="card"><h2>Bring in from your other apps</h2>
    ${panel.key ? '<p class="muted small">Sync is on, so people and characters come in from your other apps by themselves. Press <b>Sync now</b> in Settings to fetch the latest.</p>' : `<p class="muted small">Press <b>Copy everything</b> in The Other Life of a Kin (or Random Events, Secrets, Secrets), then <b>Paste</b> here. Your own names are never added as people in her life.</p>
    <div class="row"><button class="btn primary" data-paste>Paste</button><button class="btn" data-pull>Pull from shared folder</button><button class="btn" data-copy>Copy everything</button></div>
    ${app.pasteBox ? `<p class="small muted" style="margin:8px 0 4px">This device won't let the app read the clipboard directly. ${esc(T.pasteHint())}: it imports as soon as it lands.</p><textarea id="pasteTarget" placeholder="Paste here"></textarea>` : ''}`}
    <p class="small muted" style="margin-top:12px">You have ${you.length} alias${you.length === 1 ? '' : 'es'} (the characters you chat as). Add, edit and choose which Kins know each one on the Aliases tab. Your own names are never added as people in her life.</p><div class="row"><button class="btn" data-tab-go="aliases">Open Aliases</button></div></div>`;
}

function viewPeople() {
  const rows = app.cfg.people.map((p) => `
    <div class="item" data-pid="${esc(p.id)}"><div class="row"><b class="grow">${esc(p.name)}</b><button class="btn ghost danger" data-del-person>Remove</button></div>
      <div class="row"><select data-f="relation">${E.RELATIONS.map((r) => `<option ${r === p.relation ? 'selected' : ''}>${r}</option>`).join('')}</select>
      <select data-f="feeling">${E.FEELINGS.map((r) => `<option ${r === p.feeling ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
      <input type="text" data-f="note" maxlength="300" placeholder="Note, e.g. Calls every Sunday" value="${esc(p.note)}" style="width:100%;margin-top:6px">
      <textarea data-f="description" maxlength="400" placeholder="Describe them (personality, looks, style). Kept for later, when they could become a Kin of their own.">${esc(p.description)}</textarea>
      ${p.kinRel || p.kinFeel ? `<div class="small muted">To ${esc(kinName())} (from Intimacy Tracker): ${esc([p.kinRel, p.kinFeel].filter(Boolean).join(' · '))}</div>` : ''}
      <div class="small muted">Played by: ${p.driver === 'kin' ? 'their own Kin' : `${esc(kinName())}, as an NPC`}</div></div>`).join('');
  return `${viewBringIn()}${hiddenCard()}<div class="card"><h2>People in ${esc(kinName())}'s life</h2>
    <p class="muted small">Family, friends, in-laws. How they feel about you shapes what she is told.</p>${rows || '<p class="muted">No one yet.</p>'}
    <div class="row"><input type="text" id="newName" class="grow" maxlength="60" placeholder="Add a person, e.g. Jodie"><button class="btn primary" data-add-person>Add</button></div></div>`;
}

const FEED_LABEL = { folder: 'shared folder', sync: 'sync server', off: 'off' };
function feedOptions(name, cur) {
  const row = (v, title, text) => `<label class="opt"><input type="radio" name="${name}" value="${v}" ${cur === v ? 'checked' : ''}> <span><b>${title}</b>${text ? `<br><span class="muted small">${text}</span>` : ''}</span></label>`;
  return row('folder', 'Shared folder', "Writes partners, storylines and people (never secrets) to your account's shared folder, so your other apps can read them. Works on your own account only.")
    + row('sync', 'Sync server', 'Also sends the same, scrambled, through the sync server below, so your apps share it on any account. Needs a sync key.')
    + row('off', 'Off', '');
}

function viewSettings() {
  const s = app.cfg.settings;
  const lvl = E.LEVELS.map((l) => `<label class="opt"><input type="radio" name="level" value="${l}" ${s.level === l ? 'checked' : ''}> <span><b>${l[0].toUpperCase() + l.slice(1)}</b><br><span class="muted small">${esc(E.LEVEL_INFO[l].replace(/^[^:]+: /, ''))}</span></span></label>`).join('');
  const num = (k, label) => `<label class="row"><span class="grow">${label}</span><input type="number" min="0" data-n="${k}" value="${s[k]}"></label>`;
  return `<div class="card"><h2>How much life should ${esc(kinName())} have?</h2>${lvl}
      <p class="small muted">Things build in small steps, and her personality decides whether anything happens. Cheating and breakups only exist at Full, and only after an existing relationship has built up.</p></div>
    <div class="card"><h2>Who decides</h2>
      <label class="opt"><input type="radio" name="approval" value="ask" ${s.approval === 'ask' ? 'checked' : ''}> <span><b>Ask me first</b><br><span class="muted small">Nothing reaches her until you approve it.</span></span></label>
      <label class="opt"><input type="radio" name="approval" value="auto" ${s.approval === 'auto' ? 'checked' : ''}> <span><b>Surprise me</b><br><span class="muted small">It happens and she's told. You can take any of it back.</span></span></label></div>
    <div class="card"><h2>Pacing</h2>
      ${num('minAwayHours', 'Only after this many hours without chatting')}
      ${num('minGapHours', 'Hours between things happening')}
      ${num('stageGapHours', 'Hours before a storyline moves on')}
      ${num('maxPerWeek', 'Most things per week')}
      ${num('maxActive', 'Most open storylines')}</div>
    <div class="card"><h2>Sharing storylines: all Kins</h2>
      <p class="small muted">The setting every Kin follows unless you change it for one Kin below.</p>
      ${feedOptions('gfeed', app.sharing.feed)}</div>
    <div class="card"><h2>Sharing storylines: ${esc(kinName())}</h2>
      <label class="opt"><input type="radio" name="feed" value="global" ${s.feed === 'global' ? 'checked' : ''}> <span><b>Use the setting for all Kins</b><br><span class="muted small">Currently: ${esc(FEED_LABEL[app.sharing.feed])}.</span></span></label>
      ${feedOptions('feed', s.feed)}</div>
    <div class="card"><p class="small muted">This app reads only when you last chatted (never what was said). It asks ${esc(kinName())} one short question a few times a day, only when a level is on. Changes here save as you make them.</p></div>
    <div id="syncHost"></div>`;
}

function render() {
  chrome.setTab(app.tab);
  drawStatus();
  if (!app.kinId || !app.loaded) { if (!view.querySelector('.card')) view.innerHTML = '<p class="muted pad">Loading…</p>'; if (!app.loaded) return; }
  view.innerHTML = { now: viewNow, timeline: viewTimeline, people: viewPeople, aliases: viewAliases, settings: viewSettings, how: viewHow }[app.tab]();
  if (app.tab === 'settings') drawSync();
}

// People and characters shared with your other apps through the sync server (hidden storylines only if you tick the private-details box).
const panel = SP.makePanel({
  syncWhat: 'your characters (aliases), which of your Kins know each one, the people in your Kins\' lives, and who each person is to her (one label like Parent or Colleague)',
  extras: {
    label: 'Also sync private story details',
    what: 'Sends your Kins\' hidden storylines (affairs and other secrets: title, who is in them and a short summary) to Secrets, Secrets through the sync server, and takes back what you do with them there. If you also tick the matching box in Intimacy Tracker, the people she keeps private come here too, still covered until you Look or Snoop.',
    benefit: 'Hidden storylines can surface as secrets in Secrets, Secrets, and what you decide there comes back here.',
    risk: 'The one-word feelings Intimacy Tracker sends for your people (like Friend or Wary, never her sentences) pass through too. These details pass through the maker\'s server. They are scrambled with your key, but anyone who has your key could read them. Her private people are sent as names only, and only when the Intimacy Tracker box is ticked as well. Dates of encounters and log entries are never sent. Off, they stay on your device.',
  },
  onChange: (on) => { if (!!on !== !!app.syncOn) { app.syncOn = !!on; if (app.tab === 'people') render(); } },
  onKey: async (key) => { if (key && app.sharing.feed === 'folder') await saveSharing('sync'); if (!key && app.sharing.feed === 'sync') await saveSharing('folder'); },
  read: (p, f) => readFile(p, f), write: (p, v) => writeFile(p, v), toast: (m) => toast(m),
  kins: () => app.kins, kinId: () => app.kinId,
  runAction: (n) => runAction(n, {}).catch(() => ({ ok: false })),
  importText: (t) => importTransferText(t),
  replacedBy: async () => [], // this app only fills in blanks, so an incoming edit never replaces a person
});
const drawSync = async () => { await SP.loadPanel(panel); SP.drawPanel(panel, document.getElementById('syncHost')); };
let syncStarted = false;
async function startSync() {
  if (syncStarted) return;
  syncStarted = true;
  await SP.loadPanel(panel);
  render();
  if (panel.key && (await SP.applyInbox(panel))) render();
}

// ---------- Events ----------
onKins = (m) => {
  const list = Array.isArray(m.kins) ? m.kins : [];
  app.kins = C.sortKins(list);
  const next = app.kins.find((k) => k.id === app.kinId)?.id || app.kins.find((k) => k.id === m.current)?.id || app.kins[0]?.id;
  chrome.setKins(app.kins, next);
  if (!next) { view.innerHTML = '<div class="card"><h2>No Kin attached</h2><p class="muted">Attach this app to a Kin in Apps settings, then open it again.</p></div>'; return; }
  if (next !== app.kinId) loadKin(next);
};
const chrome = C.mountChrome({
  host: document.getElementById('chrome'), title: 'Relationships', tab: 'now',
  tabs: [['now', 'Now'], ['timeline', 'Timeline'], ['people', 'People'], ['aliases', 'Aliases'], ['settings', 'Settings'], ['how', 'How to use']],
  onKin: (id) => loadKin(id),
  onLog: (t) => panel.logger.add(t),
  onAlias: async (id) => { app.myAlias = id; await writeFile(C.MY_ALIAS_FILE, { id }); toast('Saved. Your Kin will be told you are chatting as this alias.'); },
  onTab: (t) => { app.tab = t; render(); if (t !== 'settings' && t !== 'people' && t !== 'how' && t !== 'aliases') reloadState().then(render); },
});
async function loadMyAlias() {
  try { app.myAlias = (await readFile(C.MY_ALIAS_FILE, null))?.id || ''; } catch { /* keep */ }
  app.myAlias = chrome.setAliases(app.aliases, app.myAlias, app.kinId);
}
function drawStatus() {
  if (!app.kinId || !app.loaded) return chrome.setStatus('busy', 'Loading…');
  const s = app.cfg.settings;
  const pend = app.st.pending.filter((p) => p.status === 'pending').length;
  if (app.busy) return chrome.setStatus('busy', `Asking ${kinName()}…`);
  if (pend) return chrome.setStatus('wait', `${pend} waiting for you`);
  if (s.level === 'off') return chrome.setStatus('off', 'Off: nothing happens between chats');
  if (s.paused) return chrome.setStatus('wait', 'Paused');
  chrome.setStatus('ok', `On: ${s.level}${s.approval === 'ask' ? ', asks first' : ''}`);
}
function viewHow() {
  return C.howToHtml({ app: 'relationships', name: 'Relationships',
    basics: [
      'Pick your Kin at the top (Working Kin) and who you are chatting as (My alias). The Aliases tab says which Kins know which alias.',
      'Open Settings and choose a level. Off means nothing happens, Life only, Social and Full add more. New Kins start Off.',
      'Leave "Ask me first" on. When something happens in her life it appears on Now, and you press Approve or Veto.',
      'The Timeline keeps what happened. People holds the people in her life; add them by hand or bring them in from the other apps.',
      'Check now asks her straight away. Pause stops it without losing anything.',
    ],
    tips: [
      'Add her family and friends in People first. The more she knows about who is who, the more believable the storylines.',
      'Use Sync (Settings) or Copy everything and Paste (People) to bring people from The Other Life of a Kin and aliases from the other apps.',
      'Use Veto freely. It teaches the app what you do not want in her life.',
      'Try "Surprise me" only when you are happy to be surprised; most people stay on "Ask me first".',
      'Set each Kin\'s own level. A Kin you only chat with now and then can stay Off.',
    ] });
}
async function saveAliases(list) {
  app.aliases = list;
  await writeFile('aliases.json', A.aliasFile(list));
  app.myAlias = chrome.setAliases(app.aliases, app.myAlias, app.kinId);
}

// Merge people into every attached Kin the transfer has a circle for; the current Kin's config is kept in memory.
async function importFor(kinCircles) {
  const added = { added: 0, updated: 0, skipped: 0 };
  for (const kin of app.kins) {
    const people = kinCircles[kin.id]?.people;
    if (!people || !people.length) continue;
    const isCur = kin.id === app.kinId;
    const cfg = isCur ? app.cfg : E.normalizeConfig(await readFile(paths(kin.id).config, null));
    const r = E.importPeople(cfg, people, A.aliasesForKin(app.aliases, kin.id));
    added.added += r.added; added.updated += r.updated; added.skipped += r.skipped;
    if (r.added || r.updated) await writeFile(paths(kin.id).config, cfg);
  }
  return added;
}

async function importTransferText(text) {
  const r = T.parseTransfer(text);
  if (!r.ok) { app.pasteBox = true; render(); toast(r.error); return; }
  if (r.aliases.length) await saveAliases(A.mergeAliases(app.aliases, r.aliases).aliases);
  const res = await importFor(r.circles);
  const known = new Set(app.kins.map((k) => k.id));
  const skippedKins = Object.keys(r.circles).filter((id) => !known.has(id)).length;
  app.pasteBox = false;
  toast(T.describeImport({ aliasCount: r.aliases.length, added: res.added, updated: res.updated, skippedKins }));
  render();
}

async function pullShared() {
  const circles = {};
  for (const kin of app.kins) {
    const f = await readFile(`shared/kin-people/${kin.id}.json`, null).catch(() => null);
    if (f && Array.isArray(f.people)) circles[kin.id] = { people: f.people };
  }
  const al = await readFile('shared/kin-aliases.json', null).catch(() => null);
  const aliases = A.readAliasFile(al);
  if (!Object.keys(circles).length && !aliases.length) { toast("Nothing there. This only works on your own account, after The Other Life of a Kin has run. Try Paste instead."); return; }
  if (aliases.length) await saveAliases(A.mergeAliases(app.aliases, aliases).aliases);
  const res = await importFor(circles);
  toast(T.describeImport({ aliasCount: aliases.length, added: res.added, updated: res.updated, skippedKins: 0 }));
  render();
}

T.listenForPaste((text) => importTransferText(text));

view.addEventListener('click', async (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.hasAttribute('data-paste')) {
    const text = await T.readClipboard();
    if (text === null) { app.pasteBox = true; return render(); }
    return importTransferText(text);
  }
  if (t.hasAttribute('data-pull')) return pullShared();
  if (t.hasAttribute('data-copy')) {
    const circles = { [app.kinId]: { kinName: kinName(), people: app.cfg.people.map((p) => ({ name: p.name, relation: p.note || p.relation, blurb: p.description })) } };
    const text = T.buildTransfer({ from: 'relationships', aliases: app.aliases, circles });
    return toast((await T.copyText(text)) ? 'Copied. Open another Kin app and press Paste.' : "Couldn't copy here. Try again.");
  }
  if (t.dataset.act) return act(t.dataset.act, t.dataset.id ? { id: t.dataset.id } : {});
  if (t.dataset.tabGo) { app.tab = t.dataset.tabGo; return render(); }
  if (t.hasAttribute('data-pause')) { app.cfg.settings.paused = !app.cfg.settings.paused; saveCfg(); return render(); }
  if (t.hasAttribute('data-use-bond')) {
    const sug = app.st.bondSuggestion;
    app.cfg.bond = { stage: sug.stage, note: sug.note || app.cfg.bond.note };
    saveCfg();
    return render();
  }
  if (t.hasAttribute('data-hid')) {
    t.disabled = true;
    const r = await runAction('reveal_hidden', { kin: app.kinId, id: t.dataset.id, mode: t.dataset.hid }).catch(() => null);
    app.hidden = ((await readFile(H.HIDDEN_FILE, null))?.kins || {})[app.kinId] || null;
    toast(r && !r.failed && r.ok !== false ? 'Done.' : 'That did not work. Is "Also sync private story details" ticked?');
    return render();
  }
  if (t.hasAttribute('data-add-person')) {
    const input = document.getElementById('newName');
    const name = input.value.trim();
    if (!name) return;
    app.cfg.people.push(E.normalizePerson({ name }));
    saveCfg();
    return render();
  }
  if (t.hasAttribute('data-del-person')) {
    const id = t.closest('[data-pid]').dataset.pid;
    app.cfg.people = app.cfg.people.filter((p) => p.id !== id);
    saveCfg();
    return render();
  }
});

view.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.name === 'gfeed') { await saveSharing(el.value); return render(); }
  if (el.name === 'level' || el.name === 'approval' || el.name === 'feed') { app.cfg.settings[el.name] = el.value; saveCfg(); render(); return; }
  if (el.dataset.n) { app.cfg.settings[el.dataset.n] = Math.max(0, Number(el.value) || 0); app.cfg = E.normalizeConfig(app.cfg); saveCfg(); return; }
  if (el.id === 'bondStage') { app.cfg.bond.stage = el.value; saveCfg(); return; }
  if (el.id === 'bondNote') { app.cfg.bond.note = el.value.slice(0, 200); saveCfg(); return; }
  const card = el.closest('[data-pid]');
  if (card && el.dataset.f) {
    const p = app.cfg.people.find((x) => x.id === card.dataset.pid);
    if (p) { p[el.dataset.f] = el.value; saveCfg(); }
  }
});

send({ kin: 'kins' });
