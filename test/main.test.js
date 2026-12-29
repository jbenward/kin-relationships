import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../screen/lib/engine.js';

const root = fileURLToPath(new URL('..', import.meta.url));

function setup(settings) {
  const dir = mkdtempSync(join(tmpdir(), 'kin-test-'));
  mkdirSync(join(dir, 'files/kins/kin1'), { recursive: true });
  writeFileSync(join(dir, 'calls.jsonl'), '');
  const cfg = E.defaultConfig();
  Object.assign(cfg.settings, settings);
  writeFileSync(join(dir, 'files/kins/kin1/config.json'), JSON.stringify(cfg));
  return dir;
}
function run(dir, msg, env = {}) {
  execFileSync('node', ['main.js'], { cwd: root, input: JSON.stringify(msg), env: { ...process.env, KIN_CMD: join(root, 'test/fake-kin.mjs'), FAKE_KIN_DIR: dir, ...env } });
  return readFileSync(join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
const state = (dir) => JSON.parse(readFileSync(join(dir, 'files/kins/kin1/state.json'), 'utf8'));
const ANSWER = 'new | Coworker Dev | social | excited | Dev | no | She met Dev at work and they had coffee.';

test('Off asks nothing', () => {
  const dir = setup({ level: 'off' });
  const calls = run(dir, { trigger: 'schedule' }, { FAKE_ASK: ANSWER });
  assert.ok(!calls.some((c) => c[0] === 'ask'));
});

test('ask first: waits for approval, tells nothing until approved', () => {
  const dir = setup({ level: 'social' });
  let calls = run(dir, { trigger: 'schedule' }, { FAKE_ASK: ANSWER });
  assert.ok(calls.some((c) => c[0] === 'ask'));
  assert.ok(!calls.some((c) => c[0] === 'tell' && /Dev/.test(c[1])));
  const st = state(dir);
  assert.equal(st.pending.length, 1);
  assert.equal(st.threads.length, 0);
  calls = run(dir, { trigger: 'action', action: 'approve', input: { kin: 'kin1', id: st.pending[0].id } });
  assert.ok(calls.some((c) => c[0] === 'tell' && /Dev/.test(c[1])));
  assert.equal(state(dir).threads.length, 1);
  assert.ok(existsSync(join(dir, 'files/shared/relationships/kin1.json')));
});

test('surprise mode applies at once, and veto takes it back', () => {
  const dir = setup({ level: 'social', approval: 'auto' });
  run(dir, { trigger: 'schedule' }, { FAKE_ASK: ANSWER });
  let st = state(dir);
  assert.equal(st.threads.length, 1);
  const calls = run(dir, { trigger: 'action', action: 'veto', input: { kin: 'kin1', id: st.timeline[0].id } });
  assert.ok(calls.some((c) => c[0] === 'tell' && /did not happen/.test(c[1])));
  st = state(dir);
  assert.equal(st.threads.length, 0);
});

test('chatting recently skips the ask; paused skips too', () => {
  let dir = setup({ level: 'social', approval: 'auto' });
  let calls = run(dir, { trigger: 'schedule' }, { FAKE_ASK: ANSWER, FAKE_CHAT: JSON.stringify([{ by: 'user', text: 'hi', at: new Date().toISOString() }]) });
  assert.ok(!calls.some((c) => c[0] === 'ask'));
  dir = setup({ level: 'social', paused: true });
  calls = run(dir, { trigger: 'schedule' }, { FAKE_ASK: ANSWER });
  assert.ok(!calls.some((c) => c[0] === 'ask'));
});

test('a feed that cannot be written does not stop the run', () => {
  const dir = setup({ level: 'social', approval: 'auto', feed: 'off' });
  run(dir, { trigger: 'schedule' }, { FAKE_ASK: ANSWER });
  assert.equal(state(dir).threads.length, 1);
  assert.ok(!existsSync(join(dir, 'files/shared')));
});

test('secrets go to a private folder, never the public feed, and replies come back', () => {
  const dir = setup({ level: 'full', approval: 'auto' });
  const cfgPath = join(dir, 'files/kins/kin1/config.json');
  const c = JSON.parse(readFileSync(cfgPath, 'utf8')); c.bond.stage = 'serious';
  writeFileSync(cfgPath, JSON.stringify(c));
  run(dir, { trigger: 'schedule' }, { FAKE_ASK: 'new | Late nights | infidelity | guilty | Dev | yes | She keeps texting Dev.' });
  const pub = readFileSync(join(dir, 'files/shared/relationships/kin1.json'), 'utf8');
  assert.ok(!/Late nights|texting/.test(pub));
  const priv = JSON.parse(readFileSync(join(dir, 'files/shared/relationships-private/kin1.json'), 'utf8'));
  assert.equal(priv.items.length, 1);
  assert.equal(priv.items[0].sealed, true);
  mkdirSync(join(dir, 'files/shared/relationships-private'), { recursive: true });
  writeFileSync(join(dir, 'files/shared/relationships-private/kin1.reply.json'), JSON.stringify({ actions: [{ id: 'a1', threadId: priv.items[0].id, action: 'confessed' }] }));
  run(dir, { trigger: 'action', action: 'run_now', input: { kin: 'kin1' } }, { FAKE_ASK: 'NOTHING' });
  const pub2 = JSON.parse(readFileSync(join(dir, 'files/shared/relationships/kin1.json'), 'utf8'));
  assert.equal(pub2.storylines[0].stage, 'found out');
});

test('hidden people: Look tells her and uncovers the person; nothing happens with the private-details box off', async () => {
  const H = await import('../screen/lib/hiddenpeople.js');
  const put = (dir, extras) => {
    writeFileSync(join(dir, 'files/people-sync.json'), JSON.stringify({ sync: 'on', kins: {}, extras }));
    writeFileSync(join(dir, 'files/hidden-people.json'), JSON.stringify({ kins: { kin1: { people: [{ id: H.hiddenId('Dev'), name: 'Dev', rel: 'Colleague', feel: 'Crush', revealed: '', caught: false }] } } }));
  };
  const off = setup({ level: 'off' });
  put(off, false);
  const c0 = run(off, { trigger: 'action', action: 'reveal_hidden', input: { kin: 'kin1', id: H.hiddenId('Dev'), mode: 'look' } });
  assert.ok(!c0.some((c) => c[0] === 'tell'));
  const on = setup({ level: 'off' });
  put(on, true);
  const c1 = run(on, { trigger: 'action', action: 'reveal_hidden', input: { kin: 'kin1', id: H.hiddenId('Dev'), mode: 'look' } });
  assert.ok(c1.some((c) => c[0] === 'tell' && /Dev/.test(c[1])));
  const saved = JSON.parse(readFileSync(join(on, 'files/hidden-people.json'), 'utf8'));
  assert.equal(saved.kins.kin1.people[0].revealed, 'look');
  const c2 = run(on, { trigger: 'action', action: 'reveal_hidden', input: { kin: 'kin1', id: H.hiddenId('Dev'), mode: 'look' } });
  assert.equal(c2.filter((c) => c[0] === 'tell').length, 1); // already uncovered: she is not told twice
});

test('a hidden person inside a covered hidden storyline gets no card of their own', async () => {
  const H = await import('../screen/lib/hiddenpeople.js');
  const st = { people: [{ id: 'h-1', name: 'Dev Patel', revealed: '' }, { id: 'h-2', name: 'Sam', revealed: '' }] };
  assert.deepEqual(H.cardsToShow(st, ['dev']).map((p) => p.name), ['Sam']);
});

test('the run leaves lines in the app log: a Kin\'s lines carry her name, sizes only, never what was said', () => {
  const dir = setup({ level: 'social' });
  run(dir, { trigger: 'schedule' }, { FAKE_ASK: ANSWER });
  const file = join(dir, 'files/sync/log.json');
  assert.ok(existsSync(file), 'sync/log.json was written');
  const lines = JSON.parse(readFileSync(file, 'utf8')).lines;
  assert.ok(lines.some((l) => /^Run started: schedule/.test(l.t) && !l.kin), 'a general line about the run');
  const asked = lines.find((l) => /^Asked a question/.test(l.t));
  assert.ok(asked && asked.kin, 'the ask is logged with her name');
  assert.ok(!JSON.stringify(lines).includes('coffee'), 'what the Kin said never reaches the log');
});
