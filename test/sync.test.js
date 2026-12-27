import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
const run = async (script, env) => (await promisify(execFile)('node', ['--input-type=module', '-e', script], { cwd: root, env, encoding: 'utf8' })).stdout; // async: the fake server lives in this process
import { makeKey, normalizeKey } from '../screen/lib/synckey.js';

const root = fileURLToPath(new URL('..', import.meta.url));

test('keys: made, grouped, and accepted in any spacing or case', () => {
  const k = makeKey();
  assert.match(k, /^([A-Z2-9]{5}-){4}[A-Z2-9]{5}$/);
  assert.equal(normalizeKey(k.toLowerCase().replace(/-/g, ' ')), k);
  assert.equal(normalizeKey('nope'), null);
  assert.notEqual(makeKey(), makeKey());
});

// A stand-in for the server: stores what it is given, keyed by the URL, and records everything it saw.
function fakeServer() {
  const items = new Map(), seen = [];
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body });
      const [, , box, id] = req.url.split('?')[0].split('/');
      const j = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
      if (req.method === 'PUT') { const o = JSON.parse(body); items.set(box + '/' + id, { id, kind: o.kind, blob: o.blob, created: 1 }); return j({ ok: true }); }
      const kind = new URL(req.url, 'http://x').searchParams.get('kind');
      j({ items: [...items].filter(([k, v]) => k.startsWith(box + '/') && (!kind || v.kind === kind)).map(([, v]) => v) });
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, seen, base: `http://127.0.0.1:${srv.address().port}` })));
}

test('what goes to the server is ciphertext, and only the same key reads it back', async () => {
  const { srv, seen, base } = await fakeServer();
  try {
    const dir = mkdtempSync(join(tmpdir(), 'kin-sync-'));
    mkdirSync(join(dir, 'files/sync'), { recursive: true });
    const key = makeKey();
    writeFileSync(join(dir, 'files/sync/key.json'), JSON.stringify({ key }));
    writeFileSync(join(dir, 'calls.jsonl'), '');
    const script = `import { syncPut, syncList } from './src/sync.js';
      const a = syncPut('relationships', 'kin1', 'relationships', 'kin1', { people: ['Jodie'] });
      console.log(JSON.stringify({ a, list: syncList('intimacy-tracker', 'kin1', 'relationships') }));`;
    const env = { ...process.env, KIN_CMD: join(root, 'test/fake-kin.mjs'), FAKE_KIN_DIR: dir, KIN_SYNC_URL: base };
    const out = JSON.parse(await run(script, env));
    assert.equal(out.a, true);
    assert.deepEqual(out.list.map((x) => x.value), [{ people: ['Jodie'] }]);
    const put = seen.find((s) => s.method === 'PUT');
    assert.ok(!put.body.includes('Jodie') && !put.url.includes(key.replace(/-/g, '')), 'plain text or key leaked');
    assert.match(put.url, /^\/v1\/[0-9a-f]{64}\//);
    assert.equal(put.headers['x-app'], 'relationships');
    assert.equal(put.headers['x-src'], 'auto');
    assert.match(put.headers['x-ver'], /^\d+\.\d+\.\d+$/);
    // a different key finds nothing
    writeFileSync(join(dir, 'files/sync/key.json'), JSON.stringify({ key: makeKey() }));
    const other = JSON.parse(await run(script.replace(/const a = .*\n/, 'const a = false;\n'), env));
    assert.deepEqual(other.list, []);
  } finally { srv.close(); }
});

test('no key, or a server that is down, never throws', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kin-sync-'));
  writeFileSync(join(dir, 'calls.jsonl'), '');
  const script = `import { syncPut, syncList } from './src/sync.js'; console.log(JSON.stringify([syncPut('x','k','relationships','k',{}), syncList('x','k','relationships')]));`;
  const out = execFileSync('node', ['--input-type=module', '-e', script], { cwd: root, encoding: 'utf8', env: { ...process.env, KIN_CMD: join(root, 'test/fake-kin.mjs'), FAKE_KIN_DIR: dir, KIN_SYNC_URL: 'http://127.0.0.1:9' } });
  assert.deepEqual(JSON.parse(out), [false, []]);
});

test('sync_now shares people and aliases with other apps and fetches theirs, and never sends storylines', async () => {
  const { srv, seen, base } = await fakeServer();
  try {
    const dir = mkdtempSync(join(tmpdir(), 'kin-sync-'));
    mkdirSync(join(dir, 'files/sync'), { recursive: true });
    mkdirSync(join(dir, 'files/kins/kin1'), { recursive: true });
    writeFileSync(join(dir, 'calls.jsonl'), '');
    writeFileSync(join(dir, 'files/sync/key.json'), JSON.stringify({ key: makeKey() }));
    writeFileSync(join(dir, 'files/kins/kin1/config.json'), JSON.stringify({ people: [{ name: 'Mara', note: 'sister', description: 'warm' }] }));
    writeFileSync(join(dir, 'files/kins/kin1/state.json'), JSON.stringify({ threads: [{ id: 't1', title: 'SECRETSTORY', people: [] }] }));
    const env = { ...process.env, KIN_CMD: join(root, 'test/fake-kin.mjs'), FAKE_KIN_DIR: dir, KIN_SYNC_URL: base };
    // another app has already shared a person
    await run(`import { syncPut } from './src/sync.js';
      syncPut('other-life', 'kin1', 'transfer', 'other-life', { format: 'kin-apps-transfer', version: 1, from: 'other-life', at: '2026-01-01T00:00:00Z', aliases: [], circles: { kin1: { kinName: 'Ava', people: [{ name: 'Jodie', relation: 'friend', updated_at: '2026-01-01T00:00:00Z' }] } }, secrets: [] });`, env);
    const child = execFile('node', ['main.js'], { cwd: root, env });
    child.stdin.end(JSON.stringify({ trigger: 'action', action: 'sync_now', input: {} }));
    await new Promise((r) => child.on('close', r));
    const inbox = JSON.parse(readFileSync(join(dir, 'files/sync/inbox.json'), 'utf8'));
    assert.deepEqual(inbox.items[0].circles.kin1.people.map((p) => p.name), ['Jodie']);
    const mine = JSON.parse(await run(`import { syncList } from './src/sync.js'; console.log(JSON.stringify(syncList('x','kin1','transfer')));`, env)).find((i) => i.id === 'relationships');
    assert.deepEqual(mine.value.circles.kin1.people.map((p) => p.name), ['Mara']);
    assert.ok(!JSON.stringify(mine).includes('SECRETSTORY'));
    assert.ok(seen.every((s) => !s.body.includes('SECRETSTORY') && !s.body.includes('Mara')));
  } finally { srv.close(); }
});
