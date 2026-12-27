// a small backup file (the app's own v2 JSON) from a library
const fs = require('fs'); const HERE = '/tmp/claude-0/s/011848073382/scratchpad/refute2/';
/** stores: { 'vot-journal': {list}, ... } ; at: when it was made (ms) */
function backup(name, stores, at = Date.now()) {
  const file = HERE + name; const day = new Date(at).toISOString();
  fs.writeFileSync(file, JSON.stringify({ app: 'VOTReader', exportVersion: 2, exportDate: day, data: {}, stores, media: {} })); return file;
}
const P = (id, text) => ({ id, type: 'p', text });
const entry = (id, title, blocks, t, o = {}) => ({ id, title, blocks: blocks.map((b, i) => typeof b === 'string' ? P(id + '_b' + i, b) : b), mood: null, tags: [], notebookIds: [], pinned: false, created: t, updated: t, ...o });
module.exports = { backup, entry, P };
