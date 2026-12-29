// Relationships: run entry. The platform sends one JSON object on stdin (schedule, or an action from the screen).
// The screen owns config.json (settings, people, bond). This file owns state.json (storylines, timeline, approvals).
import { readFileSync } from 'node:fs';
import {
  normalizeConfig,
  normalizeSharing,
  effectiveFeed,
  normalizeState,
  dueCheck,
  hoursSinceChat,
  buildDevelopmentQuestion,
  parseDevelopment,
  validateDevelopment,
  applyDevelopment,
  applyAffairs,
  vetoEntry,
  buildLifeNote,
  buildVetoNote,
  buildSnapshot,
  buildSecretsExport,
  buildClueSeeds,
  applyReplies,
  parseBond,
  newId,
} from './screen/lib/engine.js';
import * as k from './src/kin.js';
import { readAliasFile, aliasesForKin, activeAliasFor } from './screen/lib/aliases.js';
import { publish, publishSecrets, publishClues, readReplies, readAffairs } from './src/feed.js';
import { syncPut, syncList, loadKey } from './src/sync.js';
import { KIND, buildPayload, buildInbox } from './src/hub.js';
import { logArchive } from './src/runlog.js';
import { settle, dropGone, runArchiveSync, localIdsSync } from './src/gone.js';
import { SPEC as ARCHIVE_SPEC } from './src/archive-spec.js';
import { syncHidden, revealHidden } from './src/hidden.js';
import { normalizeSharing as normalizePeopleSharing } from './screen/lib/sharing.js';

const ALIASES_FILE = 'aliases.json';
export const SHARING_FILE = 'sharing.json';
const extrasOn = () => normalizePeopleSharing(k.readJson('people-sync.json', null)).extras === true;
const feedFor = (cfg) => effectiveFeed(cfg.settings.feed, normalizeSharing(k.readJson(SHARING_FILE, null)));
// The aliases this Kin knows (see the Aliases tab). The one picked under "My alias" comes first and is marked, so the Kin
// knows who she is talking to right now; if she doesn't know it, her first alias A to Z is marked instead.
const loadAliases = (kinId) => {
  const all = readAliasFile(k.readJson(ALIASES_FILE, null));
  const list = kinId ? aliasesForKin(all, kinId) : all;
  const id = kinId ? activeAliasFor(all, kinId, k.readJson('my-alias.json', null)?.id) : k.readJson('my-alias.json', null)?.id;
  const mine = list.find((a) => a.id === id && !a.deleted);
  return mine ? [{ ...mine, active: true }, ...list.filter((a) => a !== mine)] : list;
};
const NOTE_KEY = 'life';
const VETO_KEY = 'life-veto';
const PENDING_DAYS = 3; // an unanswered approval lapses

export const paths = (kinId) => {
  const safe = String(kinId).replace(/[^A-Za-z0-9_-]/g, '_');
  return { config: `kins/${safe}/config.json`, state: `kins/${safe}/state.json` };
};

function load(kinId) {
  const p = paths(kinId);
  return { p, cfg: normalizeConfig(k.readJson(p.config, null)), st: normalizeState(k.readJson(p.state, null)) };
}

function save(kinId, ctx) {
  k.writeJson(ctx.p.state, ctx.st);
  publish(feedFor(ctx.cfg), kinId, buildSnapshot(kinId, ctx.cfg, ctx.st));
  publishSecrets(feedFor(ctx.cfg), kinId, buildSecretsExport(kinId, ctx.cfg, ctx.st), extrasOn());
  publishClues(feedFor(ctx.cfg), kinId, buildClueSeeds(kinId, ctx.st), extrasOn());
}

/** Re-send the rolling note (or take it back when nothing is live or the app is off/paused). */
function syncNote(kinId, ctx) {
  const s = ctx.cfg.settings;
  const active = s.level !== 'off' && !s.paused && (ctx.st.threads.length > 0);
  if (!active) return k.tell(kinId, 'cleared', { key: NOTE_KEY, ttlHours: 0 });
  k.tell(kinId, buildLifeNote(ctx.cfg, ctx.st, loadAliases(kinId)), { key: NOTE_KEY, ttlHours: s.ttlHours });
}

function lapse(st, now = Date.now()) {
  for (const p of st.pending) if (p.status === 'pending' && now - Date.parse(p.at) > PENDING_DAYS * 86400000) p.status = 'lapsed';
  st.pending = st.pending.filter((p) => p.status === 'pending' || now - Date.parse(p.at) < 7 * 86400000);
}

/** One check for one Kin. Returns a short note for the run summary. */
export function checkKin(kinId, { force = false } = {}) {
  const ctx = load(kinId);
  const { cfg, st } = ctx;
  lapse(st);
  // What the user did in Secrets, Secrets (looked, she confessed, taken back) comes first.
  const rep = applyReplies(st, readReplies(feedFor(cfg), kinId, extrasOn()));
  for (const e of rep.vetoed) k.tell(kinId, buildVetoNote(e), { key: VETO_KEY, ttlHours: 72 });
  // Affairs Intimacy Tracker saw in its log (only if you opted in over there).
  applyAffairs(st, readAffairs(feedFor(cfg), kinId, extrasOn()));
  // Reading the chat is slow; skip it when the app is off or paused for this Kin (the answer is the same).
  const idle = cfg.settings.level === 'off' || cfg.settings.paused;
  const away = idle && !force ? null : hoursSinceChat(k.chat(kinId, 3));
  const due = force && cfg.settings.level !== 'off' && !cfg.settings.paused ? 'ok' : dueCheck(cfg, st, away);
  st.lastRunAt = new Date().toISOString();
  if (due !== 'ok') {
    save(kinId, ctx);
    if (cfg.settings.level !== 'off' && !cfg.settings.paused) syncNote(kinId, ctx);
    return `${kinId}: ${due}`;
  }
  let answer;
  try {
    answer = k.ask(kinId, buildDevelopmentQuestion(cfg, st, loadAliases(kinId)));
  } catch {
    save(kinId, ctx);
    return `${kinId}: no answer`;
  }
  const dev = parseDevelopment(answer);
  const v = validateDevelopment(dev, cfg, st);
  if (!v.ok) {
    save(kinId, ctx);
    syncNote(kinId, ctx);
    return `${kinId}: ${v.reason === 'nothing' ? 'nothing happened' : `set aside (${v.reason})`}`;
  }
  if (cfg.settings.approval === 'ask') {
    st.pending.push({ id: newId('d'), at: new Date().toISOString(), status: 'pending', dev: v.dev });
    save(kinId, ctx);
    syncNote(kinId, ctx);
    return `${kinId}: something happened, waiting for your approval`;
  }
  applyDevelopment(st, v.dev);
  save(kinId, ctx);
  syncNote(kinId, ctx);
  return `${kinId}: a development was added`;
}

function eachKin(fn) {
  const kins = k.listKins();
  return { kins, notes: kins.map((x) => fn(x.id)) };
}

const kinIdFrom = (msg) => msg.kin || msg.input?.kin || null;

/** Shares aliases and each Kin's people with the other apps through the sync server, and fetches theirs into sync/inbox.json.
 *  People only: no storylines, no secrets. The screen applies the inbox with its own import, so nothing is overwritten. */
function syncPeople() {
  try {
    if (!loadKey()) { k.log('Sync is off (no sync key).'); return 'Sync is off: make or paste a sync key on the screen first.'; }
    const sharing = normalizePeopleSharing(k.readJson('people-sync.json', null));
    const kins = k.listKins();
    const first = kins[0]?.id || '-';
    const circles = {};
    for (const kin of kins) {
      const cfg = load(kin.id).cfg;
      circles[kin.id] = { kinName: kin.name, people: cfg.people.map((p) => ({ name: p.name, relation: p.note || p.relation, blurb: p.description })) };
    }
    if (!sharing.extras && k.readJson('sync/rel-private-live.json', null)?.live) {
      // The box was unticked: overwrite the hidden-storyline items already on the server with empty ones.
      for (const kin of kins) syncPut('relationships', kin.id, 'rel-private', kin.id.replace(/[^A-Za-z0-9_-]/g, '_'), { v: 1, kinId: kin.id, updatedAt: new Date().toISOString(), items: [] });
      k.writeJson('sync/rel-private-live.json', { live: false });
    }
    try { syncHidden(kins, sharing.extras); } catch { /* the rest of the sync goes on */ }
    // Deleted Kins: what other apps still hold for her is dropped here (see src/gone.js for how she is told from an unticked Kin).
    const items = syncList('relationships', first, KIND);
    const st = settle({ k, app: 'relationships', own: kins.map((x) => x.id), items, circles, localIds: localIdsSync(k, ARCHIVE_SPEC) });
    const moved = runArchiveSync({ k, spec: ARCHIVE_SPEC, gone: st.gone, restore: st.restoreIds, kinNames: st.kinNames });
    logArchive(st, moved);
    if (moved.problems.length) k.writeJson('sync/archive-problems.json', { at: new Date().toISOString(), problems: moved.problems });
    syncPut('relationships', first, KIND, 'relationships', buildPayload({ app: 'relationships', aliases: k.readJson(ALIASES_FILE, null), circles: st.circles, kins, sharing }));
    k.writeJson('sync/inbox.json', dropGone(buildInbox({ app: 'relationships', items, sharing }), st.gone));
    k.writeJson('sync/last.json', { at: new Date().toISOString(), note: items.some((i) => i.id !== 'relationships') ? 'other apps found' : 'no other app has shared yet' });
    k.log('Synced people and aliases with the server.');
    return 'Synced.';
  } catch (e) {
    k.log(`Sync did not work: ${String(e.message || e).slice(0, 100)}`, { bad: true });
    return `Sync did not work: ${String(e.message || e).slice(0, 120)}`;
  }
}

function onRevealHidden(msg) {
  const kinId = kinIdFrom(msg);
  if (!kinId || !msg.input?.id) return k.end('No person given.', { failed: true });
  if (!extrasOn()) return k.end('Hidden people are off: tick "Also sync private story details" in Settings.', { failed: true });
  k.log(`Uncovering ${k.cov(String(msg.input.id))} (${msg.input.mode === 'look' ? 'look' : 'snoop'})`, { kin: kinId, hid: true });
  k.end(revealHidden(kinId, String(msg.input.id), msg.input.mode === 'look' ? 'look' : 'snoop'));
}

function onSyncNow() {
  k.end(syncPeople());
}

const RUN_BUDGET_MS = 16 * 60 * 1000; // kin.json allows 20 minutes
function onSchedule() {
  const started = Date.now();
  syncPeople();
  // Many Kins (Ben has ~30) can take longer than one run may last. Go through them oldest-checked first and stop with
  // a safety margin before the 20 minute limit; the Kins left over are the oldest-checked at the next run.
  const kins = k.listKins().map((x) => ({ id: x.id, last: Date.parse(load(x.id).st.lastRunAt || '') || 0 })).sort((a, b) => a.last - b.last);
  const notes = [];
  let left = 0;
  for (const x of kins) {
    if (Date.now() - started > RUN_BUDGET_MS) { left += 1; continue; }
    const r = checkKin(x.id);
    notes.push(r);
    k.log(r.replace(/^[^:]*: /, ''), { kin: x.id, bad: /failed|no answer/i.test(r) });
  }
  if (left) k.log(`Out of time: ${left} Kin${left === 1 ? '' : 's'} left for the next run.`);
  if (left) notes.push(`${left} Kin${left === 1 ? '' : 's'} left for the next run`);
  k.end(kins.length ? notes.join('; ') : 'No Kins attached yet.');
}

function onRunNow(msg) {
  const kinId = kinIdFrom(msg);
  if (!kinId) return k.end('No Kin given.', { failed: true });
  k.end(checkKin(kinId, { force: true }));
}

function pendingOf(ctx, id) {
  return ctx.st.pending.find((p) => p.id === id && p.status === 'pending');
}

function onApprove(msg) {
  const kinId = kinIdFrom(msg);
  if (!kinId) return k.end('No Kin given.', { failed: true });
  const ctx = load(kinId);
  const p = pendingOf(ctx, msg.input?.id);
  if (!p) return k.end('That one is no longer waiting.', { failed: true });
  // Re-check against the rules now: the storyline may have changed while it waited.
  const v = validateDevelopment(p.dev, ctx.cfg, ctx.st);
  if (!v.ok) {
    p.status = 'lapsed';
    save(kinId, ctx);
    return k.end(`It no longer fits (${v.reason}).`, { failed: true });
  }
  p.status = 'approved';
  applyDevelopment(ctx.st, v.dev);
  save(kinId, ctx);
  syncNote(kinId, ctx);
  k.end('Approved. Your Kin has been told.');
}

function onDecline(msg) {
  const kinId = kinIdFrom(msg);
  if (!kinId) return k.end('No Kin given.', { failed: true });
  const ctx = load(kinId);
  const p = pendingOf(ctx, msg.input?.id);
  if (!p) return k.end('That one is no longer waiting.', { failed: true });
  p.status = 'declined';
  save(kinId, ctx);
  k.end('Declined. It never happened.');
}

function onVeto(msg) {
  const kinId = kinIdFrom(msg);
  if (!kinId) return k.end('No Kin given.', { failed: true });
  const ctx = load(kinId);
  const e = vetoEntry(ctx.st, msg.input?.id);
  if (!e) return k.end('Nothing to take back.', { failed: true });
  k.tell(kinId, buildVetoNote(e), { key: VETO_KEY, ttlHours: 72 });
  save(kinId, ctx);
  syncNote(kinId, ctx);
  k.end('Taken back. Your Kin has been told it did not happen.');
}

function onRefreshBond(msg) {
  const kinId = kinIdFrom(msg);
  if (!kinId) return k.end('No Kin given.', { failed: true });
  const ctx = load(kinId);
  let answer;
  try {
    answer = k.ask(kinId, 'Private question from your Relationships app, not a chat message. How do things stand between you and the person you chat with? Answer on one line as: STAGE | one short sentence. STAGE is one of friends, close, dating, serious, engaged, married.');
  } catch {
    return k.end("Your Kin didn't answer this time. Try again in a moment.", { failed: true });
  }
  const b = parseBond(answer);
  if (!b) return k.end("Couldn't read her answer. Try again.", { failed: true });
  ctx.st.bondSuggestion = { ...b, at: new Date().toISOString() };
  k.writeJson(ctx.p.state, ctx.st);
  k.end(`She says: ${b.stage}.`);
}

export function main(raw) {
  let msg;
  try {
    msg = JSON.parse(raw || '{}');
  } catch {
    return k.end('Could not read the trigger.', { failed: true });
  }
  process.env.KIN_SYNC_SRC = msg.trigger === 'action' ? 'user' : 'auto';
  k.log(`Run started: ${msg.trigger === 'action' ? `action ${msg.action || '?'} (from the screen or a Kin)` : msg.trigger || 'unknown trigger'}`, { kin: msg.trigger === 'action' ? kinIdFrom(msg) : '' });
  try {
    if (msg.trigger === 'schedule') return onSchedule();
    if (msg.trigger === 'action') {
      switch (msg.action) {
        case 'sync_now': return onSyncNow();
        case 'reveal_hidden': return onRevealHidden(msg);
        case 'run_now': return onRunNow(msg);
        case 'approve': return onApprove(msg);
        case 'decline': return onDecline(msg);
        case 'veto': return onVeto(msg);
        case 'refresh_bond': return onRefreshBond(msg);
      }
    }
    k.end(`Nothing to do for ${msg.trigger || 'this trigger'}.`);
  } catch (err) {
    k.log(`Run failed: ${String(err.message || err).slice(0, 100)}`, { bad: true });
    k.end(String(err.message || err).slice(0, 500), { failed: true });
  }
}

const isEntry = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isEntry) main(readFileSync(0, 'utf8'));
