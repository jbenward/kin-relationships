// The one place that shares data with other apps. Today: the account's shared folder (works on your own
// account only; a copy from the App Library cannot reach it, so every call fails soft). Later: a server.
import * as k from './kin.js';

export const FEED_DIR = 'shared/relationships';

const folder = {
  name: 'folder',
  publish(kinId, snapshot) {
    const safe = String(kinId).replace(/[^A-Za-z0-9_-]/g, '_');
    k.writeJson(`${FEED_DIR}/${safe}.json`, snapshot);
  },
};

// A server would replace this: same publish(kinId, snapshot), sent to the person's own endpoint.
const off = { name: 'off', publish() {} };

export function makeFeed(mode) {
  return mode === 'off' ? off : folder;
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
