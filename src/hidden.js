// Hidden people shared by Intimacy Tracker, and the Looks and Snoops done here. Everything is gated by "Also sync private story details".
import * as k from './kin.js';
import { syncPut, syncList } from './sync.js';
import { HIDDEN_KIND, LOOK_KIND, HIDDEN_FILE, mergeState, safeId, uncoverPerson, addLook } from '../screen/lib/hiddenpeople.js';

const APP = 'relationships';
const LOOKS_FILE = 'sync/hidden-looks.json'; // the Looks done in this app, by Kin, published each sync
const LIVE_FILE = 'sync/hidden-live.json';

/** Reads Intimacy Tracker's hidden list and every app's Looks into hidden-people.json. With the box off, forgets them. */
export function syncHidden(kins, extras) {
  if (!extras) {
    if (k.readJson(LIVE_FILE, null)?.live) { k.writeJson(HIDDEN_FILE, { kins: {} }); k.writeJson(LIVE_FILE, { live: false }); }
    return 0;
  }
  const first = kins[0]?.id || '-';
  const its = syncList(APP, first, HIDDEN_KIND);
  const looks = syncList(APP, first, LOOK_KIND);
  const mine = k.readJson(LOOKS_FILE, null)?.byKin || {};
  const out = {};
  for (const kin of kins) {
    const sid = safeId(kin.id);
    const it = its.find((x) => x.id === sid)?.value;
    const lookVals = looks.filter((x) => x.id.endsWith(`-${sid}`) && x.id !== `${APP}-${sid}`).map((x) => x.value);
    lookVals.push({ looks: mine[kin.id] || [] });
    const st = mergeState(it, lookVals);
    if (st.people.length) { out[kin.id] = st; k.log(`Hidden people for this Kin: ${st.people.length} (${st.people.map((x) => k.cov(x.name || x.label || x.id)).join(', ')})`, { kin: kin.id, hid: true }); }
    if (mine[kin.id]?.length) syncPut(APP, kin.id, LOOK_KIND, `${APP}-${sid}`, { v: 1, kinId: kin.id, updatedAt: new Date().toISOString(), looks: mine[kin.id] });
  }
  k.writeJson(HIDDEN_FILE, { kins: out });
  k.writeJson(LIVE_FILE, { live: true });
  return Object.keys(out).length;
}

/** The user looks at or snoops on one hidden person here. Tells her when she should know. */
export function revealHidden(kinId, id, mode, roll) {
  const all = k.readJson(HIDDEN_FILE, null) || { kins: {} };
  const res = uncoverPerson(all.kins?.[kinId], id, mode, roll);
  if (!res) return 'Already uncovered.';
  all.kins[kinId] = res.state;
  k.writeJson(HIDDEN_FILE, all);
  const mine = k.readJson(LOOKS_FILE, null) || { byKin: {} };
  mine.byKin = { ...mine.byKin, [kinId]: addLook(mine.byKin?.[kinId], res.look) };
  k.writeJson(LOOKS_FILE, mine);
  try { syncPut(APP, kinId, LOOK_KIND, `${APP}-${safeId(kinId)}`, { v: 1, kinId, updatedAt: res.look.at, looks: mine.byKin[kinId] }); } catch { /* published again next sync */ }
  if (res.tell) { try { k.tell(kinId, res.tell, { key: `hidden-${id}`, ttlHours: 168 }); } catch { /* she just does not hear it */ } }
  return res.look.mode === 'look' ? 'You looked. She knows.' : res.look.caught ? 'You snooped. She noticed.' : 'You snooped. She did not notice.';
}
