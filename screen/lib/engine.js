// Relationships: pure logic shared by main.js (scheduled runs) and the screen. No platform calls in here.

export const HOUR_MS = 3600 * 1000;
export const DAY_MS = 24 * HOUR_MS;

export const LEVELS = ['off', 'life', 'social', 'full'];
export const LEVEL_INFO = {
  off: 'Off: nothing happens between chats.',
  life: 'Life only: job, family, health, money.',
  social: 'Social: adds friends, new people, small crushes of other people.',
  full: 'Full: adds dating, breakups and infidelity, all driven by her personality.',
};
export const MOODS = ['happy', 'excited', 'content', 'anxious', 'sad', 'angry', 'guilty', 'relieved', 'conflicted'];

// Each category needs a level, and moves through stages one step at a time.
export const CATEGORIES = {
  life: { level: 'life', stages: ['news', 'unfolding', 'settled'] },
  family: { level: 'life', stages: ['news', 'unfolding', 'settled'] },
  social: { level: 'social', stages: ['met', 'friendly', 'close'] },
  romance: { level: 'full', stages: ['spark', 'talking', 'flirting', 'dating', 'serious', 'engaged', 'married'] },
  infidelity: { level: 'full', stages: ['temptation', 'closer', 'line crossed', 'hiding it', 'found out'] },
};
export const BOND_STAGES = ['friends', 'close', 'dating', 'serious', 'engaged', 'married'];
export const RELATIONS = ['family', 'in-law', 'friend', 'coworker', 'partner', 'ex', 'other'];
export const FEELINGS = ['loves you', 'warm to you', 'neutral', 'wary of you', 'dislikes you'];

export const defaultSettings = () => ({
  level: 'off', // new Kins start with nothing happening
  paused: false,
  approval: 'ask', // 'ask' = nothing happens until you approve it, 'auto' = surprises
  minAwayHours: 8, // she only lives her own life after this long without chatting
  minGapHours: 20, // between developments
  stageGapHours: 24, // before the same thread can move on
  maxPerWeek: 3,
  maxActive: 4,
  ttlHours: 168,
  feed: 'global', // this Kin: 'global' = follow the global setting, or its own 'folder' / 'sync' / 'off'
  feedV: 2,
});

// Sharing with other apps is set once for everyone (sharing.json), and each Kin follows it unless overridden.
export const FEED_MODES = ['folder', 'sync', 'off'];
export const defaultSharing = () => ({ feed: 'folder' });
export const normalizeSharing = (x) => ({ feed: FEED_MODES.includes(x?.feed) ? x.feed : 'folder' });
/** What a Kin really does: its own setting when it has one, otherwise the global one. */
export const effectiveFeed = (kinFeed, sharing) => (FEED_MODES.includes(kinFeed) ? kinFeed : normalizeSharing(sharing).feed);

export const defaultConfig = () => ({ settings: defaultSettings(), people: [], bond: { stage: 'friends', note: '' } });
export const defaultState = () => ({ threads: [], timeline: [], pending: [], lastRunAt: null, lastDevAt: null, devTimes: [] });

export const newId = (p = 'x') => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function normalizeConfig(c) {
  const d = defaultConfig();
  const s = { ...d.settings, ...((c && c.settings) || {}) };
  if (!LEVELS.includes(s.level)) s.level = 'off';
  if (s.approval !== 'auto') s.approval = 'ask';
  for (const k of ['minAwayHours', 'minGapHours', 'stageGapHours', 'maxPerWeek', 'maxActive', 'ttlHours']) {
    const n = Number(s[k]);
    s[k] = Number.isFinite(n) && n >= 0 ? n : d.settings[k];
  }
  s.ttlHours = Math.min(168, Math.max(1, s.ttlHours));
  s.paused = !!s.paused;
  // Before the global setting, every Kin was saved with 'folder' as its default. Those follow the global one now.
  // A Kin that was set to 'off' (or 'sync') keeps that, so nothing starts sharing that was not.
  if (c?.settings?.feedV !== 2) { if (c?.settings?.feed === 'folder' || !c?.settings?.feed) s.feed = 'global'; s.feedV = 2; }
  if (s.feed !== 'global' && !FEED_MODES.includes(s.feed)) s.feed = 'global';
  const people = Array.isArray(c?.people) ? c.people.filter((p) => p && p.name).map(normalizePerson) : [];
  const bond = { ...d.bond, ...((c && c.bond) || {}) };
  if (!BOND_STAGES.includes(bond.stage)) bond.stage = 'friends';
  return { settings: s, people, bond };
}

export function normalizePerson(p) {
  return {
    id: p.id || newId('p'),
    name: String(p.name).trim().slice(0, 60),
    relation: RELATIONS.includes(p.relation) ? p.relation : 'other',
    feeling: FEELINGS.includes(p.feeling) ? p.feeling : 'neutral', // how they feel about the user
    note: String(p.note || '').slice(0, 300),
    // Who plays them: Kin-driven NPC for now. A spun-off Kin of their own can be linked later (kinId).
    driver: p.driver === 'kin' ? 'kin' : 'npc',
    kinId: p.kinId || null,
    description: String(p.description || '').slice(0, 400), // personality, looks, style, for a later spin-off
    kinRel: String(p.kinRel || '').slice(0, 40), // who they are to the Kin and how she feels, as Intimacy Tracker labels them (shown only)
    kinFeel: String(p.kinFeel || '').slice(0, 40),
  };
}

export function normalizeState(s) {
  const d = defaultState();
  const o = { ...d, ...(s || {}) };
  for (const k of ['threads', 'timeline', 'pending', 'devTimes']) if (!Array.isArray(o[k])) o[k] = [];
  return o;
}

export const levelAllows = (level, category) => {
  const c = CATEGORIES[category];
  return !!c && LEVELS.indexOf(level) >= LEVELS.indexOf(c.level) && LEVELS.indexOf(level) > 0;
};
export const allowedCategories = (level) => Object.keys(CATEGORIES).filter((c) => levelAllows(level, c));
export const stageName = (thread) => CATEGORIES[thread.category]?.stages[thread.stage] || '';
export const activeThreads = (st) => st.threads.filter((t) => t.status === 'active');

/** How long a storyline lasted (or has lasted so far), in plain words: "3 months", "5 weeks", "9 days". */
export function lengthText(t, now = Date.now()) {
  const from = Date.parse(t.startedAt);
  if (!Number.isFinite(from)) return '';
  const to = Date.parse(t.endedAt || t.foundOutAt) || now;
  const days = Math.max(1, Math.round((to - from) / DAY_MS));
  if (days >= 60) return `${Math.round(days / 30)} months`;
  if (days >= 14) return `${Math.round(days / 7)} weeks`;
  return days === 1 ? '1 day' : `${days} days`;
}

/** Where a storyline stands as a short phrase: running, ended unnoticed, found out, came clean. */
export function outcomeText(t, now = Date.now()) {
  const len = lengthText(t, now);
  if (t.status === 'closed' && t.secret) return `ended after ${len}, never found out`;
  if (t.status === 'closed') return `ended after ${len}`;
  if (t.outcome === 'confessed') return `came clean after ${len}`;
  if (t.foundOutAt) return `found out after ${len}`;
  return t.secret && t.category === 'infidelity' ? `going on for ${len}` : '';
}

/** Storylines that are over but still weigh on her: secrets that ended unnoticed, and affairs that came out lately. */
export function pastThreads(st, now = Date.now()) {
  return st.threads.filter((t) => t.category === 'infidelity' && (
    (t.status === 'closed' && t.secret && now - Date.parse(t.endedAt || t.startedAt) < 365 * DAY_MS)
    || (t.foundOutAt && now - Date.parse(t.foundOutAt) < 90 * DAY_MS)));
}

/** Hours since the last chat message, from kin chat lines ({ at }). Null when unknown. */
export function hoursSinceChat(lines, now = Date.now()) {
  if (!Array.isArray(lines) || !lines.length) return null;
  let last = 0;
  for (const l of lines) {
    const t = Date.parse(l?.at);
    if (t > last) last = t;
  }
  return last ? (now - last) / HOUR_MS : null;
}

// ---------- Deciding whether to ask at all ----------

export function dueCheck(cfg, st, awayHours, now = Date.now()) {
  const s = cfg.settings;
  if (s.level === 'off') return 'off';
  if (s.paused) return 'paused';
  if (st.pending.some((p) => p.status === 'pending')) return 'waiting for approval';
  if (awayHours !== null && awayHours < s.minAwayHours) return 'chatting lately';
  if (st.lastDevAt && now - Date.parse(st.lastDevAt) < s.minGapHours * HOUR_MS) return 'too soon';
  const weekAgo = now - 7 * DAY_MS;
  if (st.devTimes.filter((t) => Date.parse(t) > weekAgo).length >= s.maxPerWeek) return 'weekly cap';
  return 'ok';
}

// ---------- Asking her ----------

const line = (t) => `${t.title} [${t.category}, ${stageName(t)}${t.stage + 1 < CATEGORIES[t.category].stages.length ? `, next: ${CATEGORIES[t.category].stages[t.stage + 1]}` : ', last stage'}]`;

export function buildDevelopmentQuestion(cfg, st, aliases = []) {
  const s = cfg.settings;
  const cats = allowedCategories(s.level);
  const threads = activeThreads(st).map((t) => `${t.id}: ${line(t)}`);
  const recent = st.timeline.filter((e) => e.status === 'live').slice(-5).map((e) => e.text);
  const people = cfg.people.slice(0, 12).map((p) => `${p.name} (${p.relation}, ${p.feeling})`);
  return [
    'Private question from your Relationships app, not a chat message. Stay in character: decide what, if anything, has happened in YOUR OWN life since you last talked with the person you chat with.',
    aliasLine(aliases),
    `Where things stand with them: ${cfg.bond.stage}${cfg.bond.note ? ` (${cfg.bond.note})` : ''}.`,
    `Allowed kinds of events: ${cats.join(', ')}. Nothing outside these.`,
    threads.length ? `Open storylines: ${threads.join('; ')}.` : 'Open storylines: none.',
    recent.length ? `Recent: ${recent.join(' / ')}.` : '',
    people.length ? `People in your life: ${people.join('; ')}.` : '',
    'Rules: most of the time nothing important happens, so answer NOTHING often. Let your personality decide: a loyal, devoted you does not stray; a restless or neglected you might notice someone. Things build slowly: move an open storyline forward by one step at most, or start one new small thing. Infidelity only if you are already in a relationship and it has built up over steps. Keep it non-explicit. When a storyline ends, or an affair comes out, let MOOD show how you really feel about it (guilty, relieved, sad, conflicted).',
    'Answer on ONE line, nothing else. Either NOTHING, or: KIND | STORYLINE | CATEGORY | MOOD | PEOPLE | SECRET | WHAT HAPPENED',
    `KIND is new, advance or end. STORYLINE is the id of an open storyline (advance/end) or a short title (new). CATEGORY is one of ${cats.join('/')}. MOOD is one of ${MOODS.join('/')}. PEOPLE are names separated by commas. SECRET is yes if you would hide it from them, else no. WHAT HAPPENED is one or two plain sentences, written as a fact about you.`,
  ].filter(Boolean).join('\n');
}

/** Parse her one-line answer into a proposal, or null for NOTHING / unreadable. */
export function parseDevelopment(text) {
  if (!text) return null;
  let t = String(text).replace(/```[a-z]*/gi, '').trim();
  const first = t.split('\n').map((x) => x.trim()).find((x) => /\|/.test(x) || /^nothing\b/i.test(x));
  if (!first || /^nothing\b/i.test(first)) return null;
  const parts = first.split('|').map((x) => x.trim());
  if (parts.length < 7) return null;
  const [kind, story, category, mood, people, secret, ...rest] = parts;
  const k = kind.toLowerCase();
  if (!['new', 'advance', 'end'].includes(k)) return null;
  const body = rest.join(' | ').trim();
  if (!body) return null;
  return {
    kind: k,
    story: story.slice(0, 80),
    category: category.toLowerCase(),
    mood: MOODS.includes(mood.toLowerCase()) ? mood.toLowerCase() : 'conflicted',
    people: people.split(',').map((x) => x.trim()).filter((x) => x && !/^(none|n\/a|-)$/i.test(x)).slice(0, 5),
    secret: /^y/i.test(secret),
    text: body.slice(0, 400),
  };
}

/** Check a proposal against the rules, in code, whatever she wrote. Returns { ok, reason, dev }. */
export function validateDevelopment(dev, cfg, st, now = Date.now()) {
  const s = cfg.settings;
  if (!dev) return { ok: false, reason: 'nothing' };
  if (!levelAllows(s.level, dev.category)) return { ok: false, reason: `${dev.category} is not allowed at this level` };
  const out = { ...dev };
  if (dev.kind === 'new') {
    if (activeThreads(st).length >= s.maxActive) return { ok: false, reason: 'too many open storylines' };
    if (dev.category === 'infidelity') {
      const partnered = ['dating', 'serious', 'engaged', 'married'].includes(cfg.bond.stage)
        || activeThreads(st).some((t) => t.category === 'romance' && t.stage >= 3);
      if (!partnered) return { ok: false, reason: 'infidelity needs an existing relationship' };
      if (dev.secret === false) out.secret = true;
    }
    out.title = dev.story || dev.text.slice(0, 40);
    return { ok: true, dev: out };
  }
  const t = st.threads.find((x) => x.id === dev.story && x.status === 'active')
    || activeThreads(st).find((x) => x.title.toLowerCase() === dev.story.toLowerCase());
  if (!t) return { ok: false, reason: 'no such open storyline' };
  out.threadId = t.id;
  out.category = t.category;
  if (dev.kind === 'advance') {
    if (t.stage + 1 >= CATEGORIES[t.category].stages.length) return { ok: false, reason: 'already at the last stage' };
    if (t.lastStageAt && now - Date.parse(t.lastStageAt) < s.stageGapHours * HOUR_MS) return { ok: false, reason: 'too soon to move that on' };
  }
  return { ok: true, dev: out };
}

// ---------- Applying, vetoing ----------

/** Apply an approved development to state. Mutates st. Returns the timeline entry. */
export function applyDevelopment(st, dev, now = Date.now()) {
  const at = new Date(now).toISOString();
  let thread;
  if (dev.kind === 'new') {
    thread = { id: newId('t'), title: dev.title, category: dev.category, people: dev.people, stage: 0, status: 'active', secret: !!dev.secret, startedAt: at, lastStageAt: at };
    st.threads.push(thread);
  } else {
    thread = st.threads.find((t) => t.id === dev.threadId);
    if (dev.kind === 'advance') { thread.stage += 1; thread.lastStageAt = at; } else { thread.status = 'closed'; thread.endedAt = at; thread.outcome = thread.secret || dev.secret ? 'ended' : 'closed'; }
    for (const p of dev.people) if (!thread.people.includes(p)) thread.people.push(p);
    if (dev.secret) thread.secret = true;
    // Once an affair is found out it is no longer a secret, so it may appear in the shared feed.
    if (thread.category === 'infidelity' && stageName(thread) === 'found out') { thread.secret = false; thread.foundOutAt = at; thread.outcome = 'found out'; }
  }
  const entry = { id: newId('e'), at, threadId: thread.id, kind: dev.kind, category: thread.category, stage: stageName(thread), mood: dev.mood, people: dev.people, secret: !!thread.secret, text: dev.text, status: 'live' };
  st.timeline.push(entry);
  st.lastDevAt = at;
  st.devTimes = [...st.devTimes, at].filter((t) => now - Date.parse(t) < 14 * DAY_MS);
  return entry;
}

/** Take an entry back: the storyline returns to how it was. Mutates st. */
export function vetoEntry(st, entryId) {
  const e = st.timeline.find((x) => x.id === entryId);
  if (!e || e.status !== 'live') return null;
  e.status = 'vetoed';
  const t = st.threads.find((x) => x.id === e.threadId);
  if (t) {
    if (e.kind === 'new') st.threads = st.threads.filter((x) => x.id !== t.id);
    else if (e.kind === 'advance') t.stage = Math.max(0, t.stage - 1);
    else { t.status = 'active'; delete t.endedAt; delete t.outcome; }
    if (e.kind === 'advance' && t.foundOutAt && stageName(t) !== 'found out') { delete t.foundOutAt; t.outcome = ''; if (t.category === 'infidelity') t.secret = true; }
  }
  return e;
}

// ---------- What she is told ----------

/** The rolling private note. Re-sent each run so it outlives the 7-day limit on a tell. Max 1,000 characters. */
export function buildLifeNote(cfg, st, aliases = []) {
  const head = 'Your own life lately (private notes from your Relationships app; they are real in your story. Bring one up only when it fits, never all at once, and never invent beyond them):';
  const bits = [];
  const al = aliasLine(aliases);
  if (al) bits.push(al);
  bits.push(`With the person you chat with: ${cfg.bond.stage}${cfg.bond.note ? `, ${cfg.bond.note}` : ''}.`);
  for (const t of activeThreads(st)) {
    const last = [...st.timeline].reverse().find((e) => e.threadId === t.id && e.status === 'live');
    bits.push(`${t.title} (${stageName(t)}${t.secret ? ', you are keeping this to yourself' : ''}): ${last ? last.text : ''}`.trim());
  }
  for (const t of pastThreads(st).slice(-2)) {
    const how = t.secret ? 'you never told them, and it still weighs on you at times' : t.outcome === 'confessed' ? 'you told them yourself; there is relief and some guilt' : 'it is out now; part of you feels relief, part guilt';
    bits.push(`Past: ${t.title} ${outcomeText(t)} (${how}).`);
  }
  const ppl = cfg.people.slice(0, 4).map((p) => `${p.name} ${p.feeling.replace('you', 'them')}`);
  if (ppl.length) bits.push(`Others: ${ppl.join('; ')}.`);
  let out = `${head} ${bits.join(' ')}`;
  if (out.length > 990) out = `${out.slice(0, 987)}...`;
  return out;
}

export const buildVetoNote = (entry) => `Correction from your Relationships app: this did not happen after all, forget it: ${entry.text}`.slice(0, 990);

// ---------- Feed snapshot (what other apps may read) ----------

/** Secrets never leave the app. Other apps get partners, storylines and people only. */
export function buildSnapshot(kinId, cfg, st, now = Date.now()) {
  return {
    v: 1,
    kinId,
    updatedAt: new Date(now).toISOString(),
    bond: cfg.bond.stage,
    people: cfg.people.map((p) => ({ name: p.name, relation: p.relation, feeling: p.feeling, driver: p.driver })),
    // Hidden storylines stay out until they come out or you have looked at them in Secrets, Secrets.
    storylines: st.threads.filter((t) => !t.secret || t.revealed).map((t) => ({ title: t.title, category: t.category, stage: stageName(t), status: t.status, people: t.people, startedAt: t.startedAt || '', endedAt: t.endedAt || '', foundOutAt: t.foundOutAt || '', outcome: t.outcome || '' })),
  };
}

export function parseBond(text) {
  const m = String(text || '').toLowerCase();
  const found = BOND_STAGES.find((s) => new RegExp(`\\b${s}\\b`).test(m.split(/[|\n:]/)[0]));
  const note = (String(text || '').split('|')[1] || '').trim().slice(0, 200);
  return found ? { stage: found, note } : null;
}

// ---------- Affairs seen in Intimacy Tracker's log (opt-in over there) ----------

/**
 * Turn Intimacy Tracker's short summary ({ affairs: [{ who, started: 'YYYY-MM', ongoing } | { who, started, ended: 'YYYY-MM' }] })
 * into hidden affair storylines. Never doubles one that already has the same person, and never brings back one you took back.
 * Mutates st. Returns true when something changed.
 */
export function applyAffairs(st, summary, now = Date.now()) {
  const list = Array.isArray(summary?.affairs) ? summary.affairs : [];
  st.affairSeen = Array.isArray(st.affairSeen) ? st.affairSeen : [];
  const month = /^\d{4}-\d{2}$/;
  let changed = false;
  for (const a of list.slice(0, 8)) {
    const who = String(a?.who || '').trim().slice(0, 60);
    if (!who || !month.test(String(a.started || ''))) continue;
    const ended = month.test(String(a.ended || '')) && !a.ongoing ? a.ended : '';
    const mine = st.threads.find((t) => t.category === 'infidelity' && t.people.some((n) => n.toLowerCase() === who.toLowerCase()));
    if (mine) {
      // Already known (its own, or one she made up): only close an affair this log says is over.
      if (mine.source === 'intimacy-tracker' && ended && mine.status === 'active') { mine.status = 'closed'; mine.endedAt = `${ended}-15T00:00:00.000Z`; mine.outcome = 'ended'; changed = true; }
      continue;
    }
    const key = `${who.toLowerCase()}|${a.started}`;
    if (st.affairSeen.includes(key)) continue;
    st.affairSeen = [...st.affairSeen, key].slice(-40);
    const at = new Date(now).toISOString();
    const t = { id: newId('t'), title: `Affair with ${who}`, category: 'infidelity', people: [who], stage: 3, status: ended ? 'closed' : 'active', secret: true, source: 'intimacy-tracker', startedAt: `${a.started}-01T00:00:00.000Z`, lastStageAt: at, ...(ended ? { endedAt: `${ended}-15T00:00:00.000Z`, outcome: 'ended' } : {}) };
    st.threads.push(t);
    st.timeline.push({ id: newId('e'), at, threadId: t.id, kind: 'new', category: 'infidelity', stage: stageName(t), mood: ended ? 'guilty' : 'conflicted', people: [who], secret: true, text: `Seen in Intimacy Tracker: an affair with ${who}, from ${a.started}${ended ? ` to ${ended}` : ', still going on'}.`, status: 'live' });
    changed = true;
  }
  return changed;
}

// ---------- Clue seeds for Random Events (only with the private-details box ticked) ----------

/** One short phrase per hidden storyline, so Random Events can suggest a small clue. No notes, no dates, no exact wording. */
export function buildClueSeeds(kinId, st, now = Date.now()) {
  const kinds = { infidelity: 'an affair', romance: 'a romance she is keeping quiet', life: 'something about her life she is keeping quiet', family: 'something about her family she is keeping quiet', social: 'a friendship she is keeping quiet' };
  const items = st.threads.filter((t) => t.secret && (t.status === 'active' || (t.endedAt && now - Date.parse(t.endedAt) < 365 * DAY_MS))).slice(0, 5);
  return {
    v: 1,
    kinId,
    updatedAt: new Date(now).toISOString(),
    seeds: items.map((t) => {
      const who = t.people.length ? ` with ${t.people.slice(0, 2).join(' and ')}` : '';
      const state = t.status === 'closed' ? `ended after ${lengthText(t, now)}, never found out` : t.category === 'infidelity' ? `going on for ${lengthText(t, now)}` : 'ongoing';
      return { id: t.id, gist: `${kinds[t.category] || 'a secret'}${who} (${state})` };
    }),
  };
}

// ---------- Private hand-off to Secrets, Secrets (a separate file that Intimacy Tracker never reads) ----------

/** Her own secrets, for the Secrets, Secrets app. Sealed (hidden until opened) when events arrive as surprises. */
export function buildSecretsExport(kinId, cfg, st, now = Date.now()) {
  return {
    v: 1,
    kinId,
    updatedAt: new Date(now).toISOString(),
    items: st.threads.filter((t) => t.secret && (t.status === 'active' || (t.status === 'closed' && t.endedAt && now - Date.parse(t.endedAt) < 365 * DAY_MS))).map((t) => {
      const live = st.timeline.filter((e) => e.threadId === t.id && e.status === 'live');
      return {
        id: t.id,
        title: t.title,
        category: t.category,
        stage: stageName(t),
        people: t.people,
        text: live.map((e) => e.text).join(' ').slice(0, 900),
        since: t.startedAt,
        ended: t.status === 'closed' ? t.endedAt || '' : '',
        length: lengthText(t, now),
        outcome: outcomeText(t, now),
        sealed: cfg.settings.approval === 'auto' && !t.revealed,
      };
    }),
  };
}

/**
 * Apply what Secrets, Secrets reported back: [{ id, threadId, action: 'revealed' | 'confessed' | 'taken_back', at }].
 * Mutates st. Returns { changed, vetoed: [entries] } (vetoed ones need a correction note to her).
 */
export function applyReplies(st, actions, now = Date.now()) {
  st.appliedReplies = Array.isArray(st.appliedReplies) ? st.appliedReplies : [];
  const out = { changed: false, vetoed: [] };
  for (const a of Array.isArray(actions) ? actions : []) {
    if (!a || !a.id || st.appliedReplies.includes(a.id)) continue;
    const t = st.threads.find((x) => x.id === a.threadId);
    st.appliedReplies = [...st.appliedReplies, a.id].slice(-60);
    if (!t) continue;
    out.changed = true;
    if (a.action === 'revealed') t.revealed = true;
    else if (a.action === 'confessed') {
      t.secret = false;
      t.revealed = true;
      if (t.category === 'infidelity') { t.stage = CATEGORIES.infidelity.stages.length - 1; t.foundOutAt = new Date(now).toISOString(); }
      t.outcome = 'confessed';
      st.timeline.push({ id: newId('e'), at: new Date(now).toISOString(), threadId: t.id, kind: 'advance', category: t.category, stage: stageName(t), mood: 'conflicted', people: t.people, secret: false, text: `She came clean about "${t.title}".`, status: 'live' });
    } else if (a.action === 'taken_back') {
      for (const e of [...st.timeline].reverse().filter((x) => x.threadId === t.id && x.status === 'live')) {
        const v = vetoEntry(st, e.id);
        if (v && v.kind === 'new') out.vetoed.push(v);
      }
      st.threads = st.threads.filter((x) => x.id !== t.id);
      if (!out.vetoed.length) st.timeline.filter((x) => x.threadId === a.threadId).forEach((x) => { x.status = 'vetoed'; });
    }
  }
  return out;
}

// ---------- Bringing people and aliases in from the other Kin apps ----------

const low = (x) => String(x || '').trim().toLowerCase();

/** Maps a free-text relation from The Other Life of a Kin ("older sister", "ex-boyfriend") onto ours. */
export function mapRelation(text) {
  const t = low(text);
  if (/in-law|mother-in|father-in|sister-in|brother-in/.test(t)) return 'in-law';
  if (/\bex\b|ex-|former/.test(t)) return 'ex';
  if (/wife|husband|spouse|partner|girlfriend|boyfriend|fianc|lover/.test(t)) return 'partner';
  if (/mom|mother|dad|father|sister|brother|aunt|uncle|cousin|grand|son\b|daughter|niece|nephew|family|parent|sibling/.test(t)) return 'family';
  if (/coworker|co-worker|colleague|boss|manager|client|work/.test(t)) return 'coworker';
  if (/friend|roommate|neighbo|buddy|pal/.test(t)) return 'friend';
  return 'other';
}

/** Names that mean the user (aliases and their other names). Never imported as one of her people. */
export function userNames(aliases) {
  const out = new Set();
  for (const a of aliases || []) {
    if (a.deleted) continue;
    for (const n of [a.name, a.fullName, ...String(a.aka || '').split(/[,;]/)]) if (low(n)) out.add(low(n));
  }
  return out;
}

/** Merge people from a transfer or the shared folder into cfg.people. Mutates cfg. Returns { added, updated, skipped }. */
export function importPeople(cfg, incoming, aliases = []) {
  const mine = userNames(aliases);
  const out = { added: 0, updated: 0, skipped: 0 };
  for (const p of Array.isArray(incoming) ? incoming : []) {
    const name = String(p?.name || '').trim();
    if (!name) continue;
    if (mine.has(low(name))) { out.skipped += 1; continue; }
    const rel = String(p.relation || '').slice(0, 120);
    const desc = [p.blurb, p.canon].map((x) => String(x || '').trim()).filter(Boolean).join(' ').slice(0, 400);
    const cur = cfg.people.find((x) => low(x.name) === low(name));
    if (!cur) {
      cfg.people.push(normalizePerson({ name, relation: mapRelation(rel), note: rel, description: desc, kinRel: p.rel, kinFeel: p.feel }));
      out.added += 1;
    } else {
      let changed = false;
      if (!cur.note && rel) { cur.note = rel.slice(0, 300); changed = true; }
      if (!cur.description && desc) { cur.description = desc; changed = true; }
      if (cur.relation === 'other' && mapRelation(rel) !== 'other') { cur.relation = mapRelation(rel); changed = true; }
      const kr = String(p.rel || '').slice(0, 40), kf = String(p.feel || '').slice(0, 40);
      if (kr && cur.kinRel !== kr) { cur.kinRel = kr; changed = true; }
      if (kf && cur.kinFeel !== kf) { cur.kinFeel = kf; changed = true; }
      if (changed) out.updated += 1;
    }
  }
  return out;
}

export const aliasLine = (aliases) => {
  const live = (aliases || []).filter((a) => !a.deleted && a.name);
  if (!live.length) return '';
  const act = live.find((a) => a.active);
  const lead = act ? `Right now they are chatting as ${act.name}. ` : '';
  return `${lead}The person you chat with: ${live.slice(0, 4).map((a) => `${a.name}${[a.fullName && low(a.fullName) !== low(a.name) ? `called ${a.fullName} in Kindroid` : '', a.aka ? `also called ${a.aka}` : ''].filter(Boolean).length ? ` (${[a.fullName && low(a.fullName) !== low(a.name) ? `called ${a.fullName} in Kindroid` : '', a.aka ? `also called ${a.aka}` : ''].filter(Boolean).join(', ')})` : ''}`).join(' or ')}. They are the user, never someone else in your life.`;
};
