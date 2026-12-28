// The one place that shares data with other apps. Today: the account's shared folder (works on your own
// account only; a copy from the App Library cannot reach it, so every call fails soft). Later: a server.
import * as k from './kin.js';
import { syncPut, syncList } from './sync.js';

export const FEED_DIR = 'shared/relationships';

const folder = {
  name: 'folder',
  publish(kinId, snapshot) {
    const safe = String(kinId).replace(/[^A-Za-z0-9_-]/g, '_');
    k.writeJson(`${FEED_DIR}/${safe}.json`, snapshot);
  },
};

// Folder first (own account), then the sync server (any account, scrambled before it leaves). Either may fail soft.
const sync = {
  name: 'sync',
  publish(kinId, snapshot) {
    try { folder.publish(kinId, snapshot); } catch { /* a Library copy has no shared folder */ }
    syncPut('relationships', kinId, 'relationships', safeId(kinId), snapshot);
  },
};
const safeId = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '_');

const off = { name: 'off', publish() {} };

export function makeFeed(mode) {
  return mode === 'off' ? off : mode === 'sync' ? sync : folder;
}

/** Never throws: a feed that can't be reached must not stop a run. */
export function publish(mode, kinId, snapshot) {
  try {
    makeFeed(mode).publish(kinId, snapshot);
    return true;
  } catch {
    return false;
  }
}

// Her secrets go to a different folder, so nothing that reads the public feed can see them.
// Secrets, Secrets reads <kin>.json and writes back <kin>.reply.json (what the user did with each one).
export const PRIVATE_DIR = 'shared/relationships-private';
const safe = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '_');

export function publishSecrets(mode, kinId, data, extras = false) {
  if (mode === 'off') return false;
  let ok = false;
  try {
    k.writeJson(`${PRIVATE_DIR}/${safe(kinId)}.json`, data);
    ok = true;
  } catch { /* a Library copy has no shared folder */ }
  // Through the sync server: only Secrets, Secrets reads this kind. Intimacy Tracker never does.
  // Only if the person ticked "Also sync private story details": hidden storylines are the most private thing here.
  if (mode === 'sync' && extras && syncPut('relationships', kinId, 'rel-private', safe(kinId), data)) { ok = true; try { k.writeJson('sync/rel-private-live.json', { live: true }); } catch { /* fine */ } }
  return ok;
}

// One list answers for every Kin on the key, so ask once and keep it for a minute, not once per Kin.
let replyMemo = null;
const allReplies = (kinId) => {
  if (replyMemo && Date.now() - replyMemo.at < 60000) return replyMemo.items;
  const items = syncList('relationships', kinId, 'rel-reply');
  replyMemo = { at: Date.now(), items };
  return items;
};

export function readReplies(mode, kinId, extras = false) {
  if (mode === 'off') return [];
  let out = [];
  try {
    const r = k.readJson(`${PRIVATE_DIR}/${safe(kinId)}.reply.json`, null);
    if (Array.isArray(r?.actions)) out = r.actions;
  } catch { /* none */ }
  if (mode === 'sync' && extras) {
    const it = allReplies(kinId).find((x) => x.id === safe(kinId));
    if (Array.isArray(it?.value?.actions)) out = [...out, ...it.value.actions];
  }
  return out;
}

// What Intimacy Tracker saw in its log, if the person opted in over there: who, month started, month ended or ongoing.
// Own account: shared folder. Any account: the sync server, only with "Also sync private story details" ticked here too.
export const AFFAIRS_DIR = 'shared/intimacy-affairs';
let affairMemo = null;
const allAffairs = (kinId) => {
  if (affairMemo && Date.now() - affairMemo.at < 60000) return affairMemo.items;
  const items = syncList('relationships', kinId, 'it-affairs');
  affairMemo = { at: Date.now(), items };
  return items;
};
export function readAffairs(mode, kinId, extras = false) {
  if (mode === 'off') return null;
  let best = null;
  try { const r = k.readJson(`${AFFAIRS_DIR}/${safe(kinId)}.json`, null); if (Array.isArray(r?.affairs)) best = r; } catch { /* none */ }
  if (mode === 'sync' && extras) {
    const it = allAffairs(kinId).find((x) => x.id === safe(kinId));
    const v = it?.value;
    if (Array.isArray(v?.affairs) && (!best || String(v.updatedAt) > String(best.updatedAt))) best = v;
  }
  return best;
}

// A short phrase per hidden storyline for Random Events' optional clue suggestions. Same rule as the private hand-off:
// the sync server only gets it with "Also sync private story details" ticked.
export const CLUES_DIR = 'shared/clue-seeds';
export function publishClues(mode, kinId, data, extras = false) {
  if (mode === 'off') return false;
  let ok = false;
  try { k.writeJson(`${CLUES_DIR}/${safe(kinId)}.json`, data); ok = true; } catch { /* a Library copy has no shared folder */ }
  if (mode === 'sync' && extras && syncPut('relationships', kinId, 'clue-seeds', safe(kinId), data)) ok = true;
  return ok;
}
