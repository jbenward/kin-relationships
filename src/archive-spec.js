// What this app holds about one Kin, for src/gone.js to move out of the main files when she is cleared.
const safe = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '_');
export const SPEC = {
  files: (id) => [`kins/${safe(id)}/config.json`, `kins/${safe(id)}/state.json`],
  slices: [{ file: 'hidden-people.json', mode: 'kins' }],
  ids: (mem, names) => names.map((n) => /^kins\/([^/]+)\//.exec(n)?.[1]).filter(Boolean),
};
