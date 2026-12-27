#!/usr/bin/env node
// Stand-in for the platform's `kin` command, for tests only.
import { readFileSync, writeFileSync, mkdirSync, appendFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const dir = process.env.FAKE_KIN_DIR;
const [cmd, ...rest] = process.argv.slice(2);
appendFileSync(join(dir, 'calls.jsonl'), JSON.stringify([cmd, ...rest]) + '\n');
const file = (p) => join(dir, 'files', p);

if (cmd === 'kins') {
  process.stdout.write(process.env.FAKE_KINS || '[{"id":"kin1","name":"Ava"}]');
} else if (cmd === 'files') {
  const [sub, path] = rest;
  if (sub === 'get') {
    if (!existsSync(file(path))) { process.stderr.write('kin: not found'); process.exit(1); }
    process.stdout.write(readFileSync(file(path)));
  } else if (sub === 'put') {
    mkdirSync(dirname(file(path)), { recursive: true });
    writeFileSync(file(path), readFileSync(0));
  }
} else if (cmd === 'chat') {
  process.stdout.write(process.env.FAKE_CHAT || '');
} else if (cmd === 'ask') {
  process.stdout.write(process.env.FAKE_ASK || '');
}
