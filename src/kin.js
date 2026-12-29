// Thin wrapper around the platform's `kin` command, which is on PATH inside a run.
// KIN_CMD can point at another command (tests use a fake).
import { execFileSync } from 'node:child_process';

const CMD = process.env.KIN_CMD || 'kin';

export function kin(args, { input, allowFail = false } = {}) {
  try {
    // Windows can't start a .mjs file directly (tests use one), so run it through node.
    const [cmd, argv] = /\.mjs$/.test(CMD) ? [process.execPath, [CMD, ...args]] : [CMD, args];
    return execFileSync(cmd, argv, {
      input,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 16 * 1024 * 1024,
    });
  } catch (err) {
    if (allowFail) return null;
    const msg = (err.stderr || err.message || '').toString().trim();
    throw new Error(`kin ${args[0]} failed: ${msg}`);
  }
}

export function listKins() {
  const out = kin(['kins', '--json'], { allowFail: true });
  if (!out) return [];
  try {
    const list = JSON.parse(out);
    return Array.isArray(list) ? list.filter((k) => k && k.id) : [];
  } catch {
    return [];
  }
}

export function readJson(path, fallback) {
  const out = kin(['files', 'get', path], { allowFail: true });
  if (out === null || out === '') return fallback;
  try {
    return JSON.parse(out);
  } catch {
    return fallback;
  }
}

export function writeJson(path, value) {
  kin(['files', 'put', path, '-'], { input: JSON.stringify(value, null, 2) });
}

/** Every file path the program holds (kin files ls prints size, tab, path). */
export function listNames() {
  const out = kin(['files', 'ls'], { allowFail: true });
  return out ? String(out).split('\n').map((l) => l.split('\t').pop().trim()).filter(Boolean) : [];
}

export function removeFile(path) {
  kin(['files', 'rm', path], { allowFail: true });
}

export function tell(kinId, fact, { key, ttlHours, reachOut } = {}) {
  const args = ['tell', fact, '--kin', kinId];
  if (key) args.push('--key', key);
  if (ttlHours !== undefined) args.push('--ttl', String(ttlHours));
  if (reachOut) args.push('--reach-out', reachOut);
  kin(args);
}

export function ask(kinId, question) {
  return kin(['ask', question, '--kin', kinId]);
}

export function end(summary, { failed = false, next } = {}) {
  const args = ['end'];
  if (failed) args.push('--failed');
  if (next) args.push('--next', next);
  args.push(summary);
  kin(args);
}

/** Recent chat as [{ by, name, text, at }], oldest first. Needs chat:read:<days>. Only timestamps are used here. */
export function chat(kinId, days = 3) {
  const out = kin(['chat', '--days', String(days), '--kin', kinId], { allowFail: true });
  if (!out) return null;
  try {
    const list = JSON.parse(out);
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}
