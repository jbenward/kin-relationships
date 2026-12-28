import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../screen/lib/engine.js';

const cfgAt = (level, extra = {}) => { const c = E.defaultConfig(); c.settings.level = level; Object.assign(c.settings, extra); return c; };

test('new Kins start Off and ask first', () => {
  const c = E.normalizeConfig(null);
  assert.equal(c.settings.level, 'off');
  assert.equal(c.settings.approval, 'ask');
  assert.equal(E.dueCheck(c, E.defaultState(), null), 'off');
});

test('levels gate categories', () => {
  assert.deepEqual(E.allowedCategories('off'), []);
  assert.deepEqual(E.allowedCategories('life'), ['life', 'family']);
  assert.ok(E.allowedCategories('social').includes('social'));
  assert.ok(!E.allowedCategories('social').includes('romance'));
  assert.ok(E.allowedCategories('full').includes('infidelity'));
});

test('parseDevelopment reads one line, NOTHING and junk', () => {
  assert.equal(E.parseDevelopment('NOTHING'), null);
  assert.equal(E.parseDevelopment('nothing much'), null);
  assert.equal(E.parseDevelopment('hello there'), null);
  const d = E.parseDevelopment('```\nnew | New coworker Dev | social | excited | Dev, Mia | no | She met Dev at work. They had coffee.\n```');
  assert.equal(d.kind, 'new');
  assert.equal(d.category, 'social');
  assert.deepEqual(d.people, ['Dev', 'Mia']);
  assert.equal(d.secret, false);
  assert.match(d.text, /coffee/);
  assert.equal(E.parseDevelopment('new | x | social | happy | | no |'), null);
});

test('proposals outside the level are refused whatever she wrote', () => {
  const dev = E.parseDevelopment('new | Crush | romance | excited | Dev | no | She has a crush on Dev.');
  assert.equal(E.validateDevelopment(dev, cfgAt('social'), E.defaultState()).ok, false);
  assert.equal(E.validateDevelopment(dev, cfgAt('full'), E.defaultState()).ok, true);
});

test('infidelity needs an existing relationship and is kept secret', () => {
  const dev = E.parseDevelopment('new | Late nights | infidelity | guilty | Dev | no | She keeps texting Dev.');
  assert.equal(E.validateDevelopment(dev, cfgAt('full'), E.defaultState()).ok, false);
  const c = cfgAt('full'); c.bond.stage = 'serious';
  const v = E.validateDevelopment(dev, c, E.defaultState());
  assert.equal(v.ok, true);
  assert.equal(v.dev.secret, true);
});

test('storylines move one stage at a time, with a gap', () => {
  const c = cfgAt('full');
  const st = E.defaultState();
  const first = E.validateDevelopment(E.parseDevelopment('new | Dev | romance | excited | Dev | no | A spark with Dev.'), c, st);
  E.applyDevelopment(st, first.dev);
  const id = st.threads[0].id;
  const adv = E.parseDevelopment(`advance | ${id} | romance | happy | Dev | no | They talked all night.`);
  assert.equal(E.validateDevelopment(adv, c, st).reason, 'too soon to move that on');
  const later = Date.now() + 2 * E.DAY_MS;
  const v = E.validateDevelopment(adv, c, st, later);
  assert.equal(v.ok, true);
  E.applyDevelopment(st, v.dev, later);
  assert.equal(E.stageName(st.threads[0]), 'talking');
});

test('cadence: away time, gap and weekly cap', () => {
  const c = cfgAt('life');
  const st = E.defaultState();
  assert.equal(E.dueCheck(c, st, 2), 'chatting lately');
  assert.equal(E.dueCheck(c, st, 30), 'ok');
  c.settings.paused = true;
  assert.equal(E.dueCheck(c, st, 30), 'paused');
  c.settings.paused = false;
  st.lastDevAt = new Date().toISOString();
  assert.equal(E.dueCheck(c, st, 30), 'too soon');
  st.lastDevAt = null;
  st.pending.push({ status: 'pending' });
  assert.equal(E.dueCheck(c, st, 30), 'waiting for approval');
});

test('veto puts the storyline back', () => {
  const c = cfgAt('social');
  const st = E.defaultState();
  const v = E.validateDevelopment(E.parseDevelopment('new | Dev | social | happy | Dev | no | Met Dev.'), c, st);
  const e = E.applyDevelopment(st, v.dev);
  E.vetoEntry(st, e.id);
  assert.equal(st.threads.length, 0);
  assert.equal(st.timeline[0].status, 'vetoed');
});

test('the note fits in 1,000 characters and carries secrets as private', () => {
  const c = cfgAt('full');
  const st = E.defaultState();
  for (let i = 0; i < 4; i++) {
    const v = E.validateDevelopment(E.parseDevelopment(`new | Thing ${i} | social | happy | Dev | ${i === 0 ? 'yes' : 'no'} | ${'Something long happened. '.repeat(8)}`), { ...c, settings: { ...c.settings, maxActive: 9 } }, st);
    E.applyDevelopment(st, v.dev);
  }
  const note = E.buildLifeNote(c, st);
  assert.ok(note.length <= 1000);
  assert.match(note, /keeping this to yourself/);
});

test('the feed snapshot leaves secrets out', () => {
  const c = cfgAt('social');
  const st = E.defaultState();
  for (const sec of ['yes', 'no']) {
    const v = E.validateDevelopment(E.parseDevelopment(`new | S-${sec} | social | happy | Dev | ${sec} | Met Dev.`), c, st);
    E.applyDevelopment(st, v.dev);
  }
  const snap = E.buildSnapshot('k1', c, st);
  assert.deepEqual(snap.storylines.map((s) => s.title), ['S-no']);
});

test('parseBond', () => {
  assert.deepEqual(E.parseBond('dating | We are getting closer'), { stage: 'dating', note: 'We are getting closer' });
  assert.equal(E.parseBond('unclear'), null);
});

test('an affair that is found out leaves the secret state, so the feed can carry it', () => {
  const c = cfgAt('full'); c.bond.stage = 'serious';
  const st = E.defaultState();
  const v = E.validateDevelopment(E.parseDevelopment('new | Late nights | infidelity | guilty | Dev | yes | She keeps texting Dev.'), c, st);
  E.applyDevelopment(st, v.dev);
  assert.equal(E.buildSnapshot('k', c, st).storylines.length, 0);
  let now = Date.now();
  for (let i = 0; i < 4; i++) {
    now += 2 * E.DAY_MS;
    const a = E.validateDevelopment(E.parseDevelopment(`advance | ${st.threads[0].id} | infidelity | guilty | Dev | yes | Step ${i}.`), c, st, now);
    E.applyDevelopment(st, a.dev, now);
  }
  assert.equal(E.stageName(st.threads[0]), 'found out');
  assert.equal(E.buildSnapshot('k', c, st).storylines[0].category, 'infidelity');
});

test('secrets export: only secret storylines, sealed under Surprise me, and replies are applied once', () => {
  const c = cfgAt('full', { approval: 'auto' }); c.bond.stage = 'serious';
  const st = E.defaultState();
  const a = E.validateDevelopment(E.parseDevelopment('new | Late nights | infidelity | guilty | Dev | yes | She keeps texting Dev.'), c, st);
  E.applyDevelopment(st, a.dev);
  const b = E.validateDevelopment(E.parseDevelopment('new | Coffee | social | happy | Mia | no | Coffee with Mia.'), c, st);
  E.applyDevelopment(st, b.dev);
  let x = E.buildSecretsExport('k', c, st);
  assert.deepEqual(x.items.map((i) => i.title), ['Late nights']);
  assert.equal(x.items[0].sealed, true);
  const tid = st.threads[0].id;
  E.applyReplies(st, [{ id: 'r1', threadId: tid, action: 'revealed' }]);
  assert.equal(E.buildSecretsExport('k', c, st).items[0].sealed, false);
  E.applyReplies(st, [{ id: 'r2', threadId: tid, action: 'confessed' }]);
  assert.equal(E.stageName(st.threads[0]), 'found out');
  assert.equal(st.threads[0].secret, false);
  assert.equal(E.buildSnapshot('k', c, st).storylines.some((s) => s.category === 'infidelity'), true);
  const n = st.timeline.length;
  E.applyReplies(st, [{ id: 'r2', threadId: tid, action: 'confessed' }]);
  assert.equal(st.timeline.length, n);
});

test('taken back in Secrets, Secrets removes the storyline and reports what to correct', () => {
  const c = cfgAt('full'); c.bond.stage = 'serious';
  const st = E.defaultState();
  const a = E.validateDevelopment(E.parseDevelopment('new | Late nights | infidelity | guilty | Dev | yes | She keeps texting Dev.'), c, st);
  E.applyDevelopment(st, a.dev);
  const r = E.applyReplies(st, [{ id: 'r9', threadId: st.threads[0].id, action: 'taken_back' }]);
  assert.equal(st.threads.length, 0);
  assert.equal(r.vetoed.length, 1);
});

test('importing people: relations map, the user is skipped, existing people are kept', () => {
  const c = E.defaultConfig();
  const aliases = [{ id: 'a1', name: 'Ben', fullName: 'Ben Ward', aka: 'Mr. Ward, Benny', note: '', updatedAt: '2026-01-01T00:00:00Z' }];
  const r = E.importPeople(c, [
    { name: 'Jodie', relation: 'older sister', blurb: 'Bossy and funny.' },
    { name: 'Ben', relation: 'husband' },
    { name: 'benny', relation: 'friend' },
    { name: 'Marcus', relation: 'ex-boyfriend' },
    { name: 'Mother-in-law Pat', relation: 'mother-in-law' },
  ], aliases);
  assert.deepEqual(r, { added: 3, updated: 0, skipped: 2 });
  assert.deepEqual(c.people.map((p) => p.relation), ['family', 'ex', 'in-law']);
  assert.equal(c.people[0].description, 'Bossy and funny.');
  c.people[0].feeling = 'loves you';
  const r2 = E.importPeople(c, [{ name: 'JODIE', relation: 'sister', blurb: 'changed' }], aliases);
  assert.equal(c.people[0].feeling, 'loves you');
  assert.equal(c.people[0].description, 'Bossy and funny.');
  assert.equal(r2.added, 0);
});

test('the user alias is told to her as the user, in the note and the question', () => {
  const c = E.defaultConfig(); c.settings.level = 'life';
  const aliases = [{ id: 'a1', name: 'Ben', fullName: 'Ben Ward', aka: 'Mr. Ward', updatedAt: 'x' }];
  assert.match(E.buildDevelopmentQuestion(c, E.defaultState(), aliases), /Ben \(called Ben Ward in Kindroid, also called Mr\. Ward\)/);
  const st = E.defaultState();
  st.threads.push({ id: 't', title: 'x', category: 'life', stage: 0, status: 'active', people: [], secret: false });
  assert.match(E.buildLifeNote(c, st, aliases), /never someone else in your life/);
});

test('sharing: a Kin follows the global setting unless it has its own, and old configs migrate safely', async () => {
  const { effectiveFeed, normalizeSharing, normalizeConfig } = await import('../screen/lib/engine.js');
  assert.equal(effectiveFeed('global', { feed: 'sync' }), 'sync');
  assert.equal(effectiveFeed('off', { feed: 'sync' }), 'off'); // off for one Kin while global is on
  assert.equal(effectiveFeed('sync', { feed: 'off' }), 'sync'); // on for one Kin while global is off
  assert.equal(effectiveFeed('global', null), 'folder');
  assert.equal(normalizeSharing({ feed: 'nope' }).feed, 'folder');
  // saved before the global setting: the old default 'folder' now follows global; 'off' stays off
  assert.equal(normalizeConfig({ settings: { feed: 'folder' } }).settings.feed, 'global');
  assert.equal(normalizeConfig({ settings: { feed: 'off' } }).settings.feed, 'off');
  assert.equal(normalizeConfig({ settings: { feed: 'sync' } }).settings.feed, 'sync');
  assert.equal(normalizeConfig(null).settings.feed, 'global');
  assert.equal(normalizeConfig({ settings: { feed: 'off', feedV: 2 } }).settings.feed, 'off');
});

// ---------- Affairs that end, come out, or stay secret ----------
const DAYS = (n) => n * E.DAY_MS;
function affair(startMs) {
  const st = E.defaultState();
  const cfg = cfgAt('full'); cfg.bond.stage = 'serious';
  E.applyDevelopment(st, { kind: 'new', title: 'Dev from work', category: 'infidelity', mood: 'conflicted', people: ['Dev'], secret: true, text: 'Started meeting Dev.' }, startMs);
  return { st, cfg };
}

test('an affair that ends unnoticed is kept, with its length, and stays secret', () => {
  const t0 = Date.parse('2026-06-01T00:00:00Z');
  const { st, cfg } = affair(t0);
  const t = st.threads[0];
  E.applyDevelopment(st, { kind: 'end', threadId: t.id, category: 'infidelity', mood: 'guilty', people: [], secret: false, text: 'She ended it.' }, t0 + DAYS(92));
  assert.equal(t.status, 'closed');
  assert.equal(t.secret, true);
  assert.equal(E.lengthText(t, t0 + DAYS(400)), '3 months');
  assert.equal(E.outcomeText(t), 'ended after 3 months, never found out');
  assert.equal(E.pastThreads(st, t0 + DAYS(120)).length, 1);
  // Secrets, Secrets gets it as a past secret, the public feed does not.
  const items = E.buildSecretsExport('k', cfg, st, t0 + DAYS(120)).items;
  assert.equal(items.length, 1);
  assert.equal(items[0].outcome, 'ended after 3 months, never found out');
  assert.ok(items[0].ended);
  assert.equal(E.buildSnapshot('k', cfg, st, t0 + DAYS(120)).storylines.length, 0);
  // She is told, so she can think back on it.
  assert.match(E.buildLifeNote(cfg, st), /never told them/);
  // Taking the ending back reopens it.
  E.vetoEntry(st, st.timeline.at(-1).id);
  assert.equal(t.status, 'active');
  assert.equal(t.endedAt, undefined);
});

test('an affair found out moves to the feed with its length and relief in her note', () => {
  const t0 = Date.now() - DAYS(100);
  const { st, cfg } = affair(t0);
  const t = st.threads[0];
  t.stage = 3; // hiding it
  E.applyDevelopment(st, { kind: 'advance', threadId: t.id, category: 'infidelity', mood: 'relieved', people: [], secret: false, text: 'It came out.' }, t0 + DAYS(90));
  assert.equal(t.secret, false);
  assert.equal(t.outcome, 'found out');
  const s = E.buildSnapshot('k', cfg, st).storylines;
  assert.equal(s.length, 1);
  assert.equal(s[0].outcome, 'found out');
  assert.ok(s[0].startedAt && s[0].foundOutAt);
  assert.match(E.buildLifeNote(cfg, st), /relief/);
});

test('a hidden storyline reaches the feed once you have looked at it', () => {
  const { st, cfg } = affair(Date.now());
  assert.equal(E.buildSnapshot('k', cfg, st).storylines.length, 0);
  st.threads[0].revealed = true;
  assert.equal(E.buildSnapshot('k', cfg, st).storylines.length, 1);
});

test('affairs seen in Intimacy Tracker become hidden storylines once, and an ended one closes', () => {
  const st = E.defaultState();
  const now = Date.parse('2026-12-27T00:00:00Z');
  assert.equal(E.applyAffairs(st, { affairs: [{ who: 'Dev', started: '2026-09', ongoing: true }, { who: 'Rex', started: '2026-02', ended: '2026-04' }, { who: '', started: '2026-01' }, { who: 'Bad', started: 'soon' }] }, now), true);
  assert.equal(st.threads.length, 2);
  const dev = st.threads.find((t) => t.people[0] === 'Dev');
  const rex = st.threads.find((t) => t.people[0] === 'Rex');
  assert.equal(dev.secret, true); assert.equal(dev.status, 'active');
  assert.equal(rex.status, 'closed'); assert.equal(E.outcomeText(rex), 'ended after 2 months, never found out');
  // No doubling, even when she already has one with that person.
  assert.equal(E.applyAffairs(st, { affairs: [{ who: 'dev', started: '2026-09', ongoing: true }] }, now), false);
  assert.equal(st.threads.length, 2);
  // Later the log says it is over: it closes.
  assert.equal(E.applyAffairs(st, { affairs: [{ who: 'Dev', started: '2026-09', ended: '2026-12' }] }, now), true);
  assert.equal(dev.status, 'closed');
  // Taking it back means it does not return.
  E.vetoEntry(st, st.timeline.find((e) => e.threadId === rex.id).id);
  assert.equal(E.applyAffairs(st, { affairs: [{ who: 'Rex', started: '2026-02', ended: '2026-04' }] }, now), false);
  assert.equal(st.threads.some((t) => t.people[0] === 'Rex'), false);
});

test('clue seeds are one short phrase per hidden storyline', () => {
  const t0 = Date.parse('2026-06-01T00:00:00Z');
  const { st } = affair(t0);
  const seeds = E.buildClueSeeds('k', st, t0 + DAYS(92)).seeds;
  assert.equal(seeds.length, 1);
  assert.equal(seeds[0].gist, 'an affair with Dev (going on for 3 months)');
  st.threads[0].secret = false;
  assert.equal(E.buildClueSeeds('k', st, t0).seeds.length, 0);
});
