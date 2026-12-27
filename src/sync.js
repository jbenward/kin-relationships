// Sync with the kin-sync server (https://github.com/jbenward/kin-sync). Everything is encrypted here before it
// leaves: the server only ever sees a lookup token and ciphertext, never the sync key or what is inside.
// The run code is synchronous, so the network part runs in a short child process (sync-child.mjs).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as k from './kin.js';
import { normalizeKey } from '../screen/lib/synckey.js';

export const SYNC_HOST = 'kin-sync.kinapps-sync.workers.dev';
export const KEY_FILE = 'sync/key.json';
const VERSION = (() => { try { return String(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version || ''); } catch { return ''; } })();
const CHILD = fileURLToPath(new URL('./sync-child.mjs', import.meta.url));

// KIN_SYNC_SRC is 'user' when a person started this run (a button), otherwise it was scheduled. The server only
// counts the two apart, so its traffic-by-hour chart shows when people are really active.

/** The sync key the person made (or pasted in) on the app's screen, or null when sync is not set up. */
export function loadKey() {
  try {
    return normalizeKey(k.readJson(KEY_FILE, null)?.key);
  } catch {
    return null;
  }
}

function call(req) {
  const out = execFileSync(process.execPath, [CHILD], {
    input: JSON.stringify({ ver: VERSION, src: process.env.KIN_SYNC_SRC === 'user' ? 'user' : 'auto', base: process.env.KIN_SYNC_URL || `https://${SYNC_HOST}`, ...req }),
    encoding: 'utf8',
    timeout: 30000,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  return JSON.parse(out);
}

/** Never throws: a server that can't be reached must not stop a run. Returns true when it was stored. */
export function syncPut(app, kinId, kind, id, value) {
  const key = loadKey();
  if (!key) return false;
  try {
    return call({ op: 'put', key, app, kinId, kind, id, value }).ok === true;
  } catch {
    return false;
  }
}

/** Items of one kind, decrypted, as [{ id, created, value }]. Empty when sync is off or unreachable. */
export function syncList(app, kinId, kind) {
  const key = loadKey();
  if (!key) return [];
  try {
    const r = call({ op: 'list', key, app, kinId, kind });
    return Array.isArray(r.items) ? r.items : [];
  } catch {
    return [];
  }
}
