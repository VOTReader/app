/* a made-up catalogue of songs over real letters of the app (their own ids and titles, read from the app's data), the same for both copies */
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
const F = new URL('./songs.json', import.meta.url);
const SETS = [['volume-one.js', 'LETTERS_V1', 'one'], ['volume-two.js', 'LETTERS', 'two'], ['volume-five.js', 'LETTERS_V5', 'five'], ['wtlb-one.js', 'WTLB_ONE', 'wtlb1'], ['the-blessed.js', 'THE_BLESSED', 'blessed'], ['letters-flock.js', 'LETTERS_FLOCK', 'flock']];
const G = ['worship', 'folk', 'country', 'rock', 'pop', 'cinematic', 'ambient', 'a-cappella'], M = ['hmarie777', 'Sky', 'A. Singer', null];
export async function songs() {
  if (existsSync(F)) return readFileSync(F, 'utf8');
  const { data } = await import('../fn/load.mjs'); const list = [], fams = []; let n = 0;
  const id = () => (0xabc000000000 + ++n * 7919).toString(16).slice(0, 12);
  const song = (o) => ({ t: 'Untitled', f: '', v: '', st: [], dl: 'sung', lang: 'en', src: { k: 'none', id: '', c: 'l' }, d: 120 + (n * 37) % 200, b: 3000000 + n * 1000, sh: 1 + (n % 3), cr: M[n % 4], lyr: n % 3, rd: null, fs: '2026-0' + (1 + (n % 9)) + '-1' + (n % 9), hid: false, dup: null, lu: -14 - (n % 5), ...o });
  for (const [file, name, vol] of SETS) { const box = await data('wt-lane', 'src/data/' + file); const L = box[name];
    for (let i = 0; i < Math.min(14, L.length); i += vol === 'blessed' ? 3 : 1) { const l = L[i], f = l.id + '-' + vol, src = { k: 'letter', id: vol + ':' + l.id, c: i % 6 === 5 ? 'm' : 'h' }; const ids = [];
      for (let v = 0; v < 1 + (i % 3); v++) { const g = G[(i + v * 3) % G.length], sid = id(); ids.push(sid); list.push(song({ id: sid, t: l.title.replace(/<[^>]+>/g, ''), f, v: g[0].toUpperCase() + g.slice(1) + (n % 4 === 0 ? ' · hmarie777' : ''), st: [g], src, w: ['only', 'part', 'own'][(i + v) % 3], k: 'letter', g, g2: G[(i + 5) % G.length], vb: 0.9 - v * 0.3, vs: v === 0, bs: v === 0 ? 'letter-words' : 'letter-inspired', ...(i === 7 && v === 0 ? { dl: 'spoken', dv: 'spoken' } : {}), ...(i === 8 && v === 0 ? { dl: 'instrumental' } : {}), ...(i === 9 ? { lang: 'es' } : {}) })); }
      fams.push({ id: f, t: l.title.replace(/<[^>]+>/g, ''), feat: ids[0], n: ids.length, col: vol, src, lb: 'letter words', vs: true, vfeat: ids[0], nvs: 1 }); } }
  for (const [t, ref] of [['Psalm 23', 'psalms:23'], ['The Beatitudes', 'matthew:5'], ['Love Is Patient', '1corinthians:13']]) { const sid = id(); list.push(song({ id: sid, t, f: 'b-' + ref, v: 'Folk', st: ['folk'], src: { k: 'bible', id: ref, c: 'h' }, w: 'only', k: 'bible', g: 'folk', bs: 'bible-words', vs: true, vb: 1 })); fams.push({ id: 'b-' + ref, t, feat: sid, n: 1, col: 'bible', src: { k: 'bible', id: ref, c: 'h' }, lb: 'bible words' }); }
  for (const [t, col, bs] of [['Lead Me To That Place', 'inspired', 'inspired'], ['A Prayer At Dusk', 'prayers', 'prayer'], ['Our Own Song', 'originals', 'original']]) { const sid = id(); list.push(song({ id: sid, t, f: 'o-' + col, v: 'Pop', st: ['pop'], bs, w: 'own', g: 'pop' })); fams.push({ id: 'o-' + col, t, feat: sid, n: 1, col, src: { k: 'none', id: '', c: 'l' }, lb: '' }); }
  const zip = (n0) => ({ u: 'https://github.com/VOTReader/songs/releases/download/sets-2026-11-28/words-' + n0 + '.zip', b: 212000000, n: n0, at: '2026-11-28' });
  const t = JSON.stringify({ schema: 1, version: '2026-12-20.1', generated: '2026-12-20T09:00:00Z', songs: list, families: fams, readings: [], styles: { spanish: 'Spanish', instrumental: 'Instrumental' }, zips: { all: zip(list.length), 'col:one': zip(20), 'style:folk': { b: 1700, n: 580, at: '2026-11-28', p: [{ u: 'https://example.org/i-1.zip', b: 900000000, n: 300 }, { u: 'https://example.org/i-2.zip', b: 800000000, n: 280 }] } } });
  writeFileSync(F, t); return t;
}
/** what the songs' host answers: the catalogue, the words of a song; pictures are not there */
export const giveSongs = (cat) => (u) => (/\/songs\/catalog\.json/.test(u) ? { contentType: 'application/json', body: cat } : /\/songs\/lyrics\/([0-9a-f]{12})\.json/.test(u) ? { contentType: 'application/json', body: JSON.stringify({ synced: true, lines: [{ t: 'The first line of the song', s: 0, e: 4 }, { t: 'The second line, a little longer than the first', s: 4, e: 9 }, { t: '', s: 9, e: 10 }, { t: 'And the last', s: 10, e: 18 }] }) } : null);
if (process.argv[1].endsWith('songs.mjs')) { const c = JSON.parse(await songs()); console.log(c.songs.length, 'songs', c.families.length, 'families', JSON.stringify(c.songs[5])); }
