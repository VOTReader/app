/**
 * site-sync, for its tests: a small app and the small website it is level with, so the driver (sync.mjs) runs whole
 * against pages that are changed under it. Every word of them is made up.
 *
 *   const { root, letters, answers, page } = miniApp(folder)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { COLLECTION_FILES } from '../corpus-links.js';
import { fakeWiki } from './fake-wiki.mjs';
import { DATA, SHELVES, COMPILATIONS } from './corpus.mjs';
import { entryOf } from './letter.mjs';
import { menuPages } from './look.mjs';
import { printRecord } from './record.mjs';
import { HUB_PAGES, MATTHEW_STUDY_PAGE, OWN_PAGES } from '../../app/src/main/assets/src/utils/site-link.js';

const FLOCK = 'Letters to The Lord\'s Little Flock';
/** A name the app keeps out of every list. */
export const KEPT_OUT = 'A Page Kept Out';

/** A letter's page as the website types one. @param {string} title @param {string} words @param {string} [date] */
export const page = (title, words, date = '1/2/20') => `<br />__TOC__<br />

==${title}==
<p style="text-align:justify"><span style="color:#f2f2f2"><em>${date} <strong>From YahuShua HaMashiach, Our Lord and Savior</strong></em><br />
<em>The Word of The Lord Spoken to Timothy</em><br />
<em>For All Those Who Have Ears to Hear</em></span></p>

<p style="text-align:justify"><br />
<span style="color:#f2f2f2">This is a page of the test for ${title}, and no letter: forty words are the least a page may have, so this one counts lanterns, kettles and windows until there are enough of them, one after another, and then it stops.<ref><font size="1"><em>Genesis 1:1</em></font></ref><br />
${words}</span></p>
<font size="1"><references/></font>

==Audio==
* Coming Soon

==Videos==
* Coming Soon
`;
/** A contents page. @param {string[]} titles */
const contents = (titles) => '==Table of Contents==\n' + titles.map((t) => '# [[' + t + ']]\n').join('') + '\n==Navigation==\n* Return to [[Main Page]]\n';
const section = (/** @type {string} */ title, /** @type {string} */ words) => '==' + title + '==\n<p style="text-align:center"><span style="color:#f2f2f2">' + words + '</span></p>\n\n';

/** @param {string} root an empty folder */
export function miniApp(root) {
  const put = (/** @type {string} */ f, /** @type {string} */ s) => { mkdirSync(dirname(resolve(root, f)), { recursive: true }); writeFileSync(resolve(root, f), s); };
  /** @type {Record<string, string>} */ const pages = {};
  /** @type {Record<string, Record<string, any>>} */ const files = {};
  const list = (/** @type {string} */ file, /** @type {string} */ name, /** @type {any} */ v) => { (files[file] ??= {})[name] = v; };

  SHELVES.forEach((s, i) => {
    const titles = s.index === 'Volume Three' ? ['The First Lantern', 'The Second Lantern', 'The Third Lantern'] : ['Page ' + (i + 1)];
    pages[s.index] = contents(titles);
    list(s.file, s.list, titles.map((t, n) => {
      pages[t] = page(t, t === 'The First Lantern' ? 'It names another.<ref><font size="1"><em>See: [https://www.thevolumesoftruth.com/The_Copper_Kettle "The Copper Kettle"]</em></font></ref>' : 'The lantern of ' + t + ' was lit at dusk.');
      const e = entryOf(t, pages[t], { link: () => null });
      for (const f of Object.values(e.footnotes)) delete f.bare;
      return { ...e, nkjv: { 'Genesis 1:1': 'A made-up verse.' }, num: n + 1 };
    }));
    if (s.preface) list(s.file, s.preface, []);
  });
  const KETTLES = 'The kettle sings before the lamp is lit,<br />\nAnd the window waits for morning.';
  COMPILATIONS.forEach((c, i) => {
    const words = [KETTLES, 'Nine boats came home and nine went out again.'], names = [Object.keys(OWN_PAGES)[i] || 'Kettles ' + i, 'Boats ' + i];   // (two of them have a page of their own as well)
    pages[c.page] = names.map((n, k) => section(n, words[k])).join('');
    list(c.file, c.list, names.map((n, k) => ({ id: n.toLowerCase().replace(/ /g, '-'), num: k + 1, title: n, paragraphs: [{ align: 'center', text: words[k].replace('<br />', '') }] })));
  });
  for (const t of [...HUB_PAGES, 'From The Volumes of Truth: A Return to the Garden', 'Odds Chart - YahuShua Fulfills Over 200 Messianic Prophecies']) pages[t] = 'A page the app has in a form of its own.';
  for (const t of Object.keys(OWN_PAGES)) pages[t] = section(t, KETTLES);
  const boats = files['wtlb-one.js'].WTLB_ONE[1];
  list('holy-days.js', 'HOLY_DAYS', [{ id: 'hd-boats', num: 1, title: boats.title, type: 'wtlb', sourceLabel: 'Words To Live By: Part One', paragraphs: boats.paragraphs }]);
  pages['Regarding The Holy Days'] = contents([boats.title]);
  pages['Bible/Letter Studies'] = '==Table of Contents==\n* [[A Study of Lanterns]]\n* [[' + MATTHEW_STUDY_PAGE + ']]\n';
  // (a rule across the page, and a player's script, as the studies' pages have them)
  pages['A Study of Lanterns'] = section('Lanterns', 'A lantern was lit at dusk, and another at dawn, and a third at noon.') + '----\n<script src="http://api.html5media.info/1.1.5/html5media.min.js"></script>\n<p>The wicks were trimmed.</p>\n';
  list('bible-studies.js', 'BIBLE_STUDIES', [{ id: 'lanterns', title: 'A Study of Lanterns', chapters: [{ id: 'one', title: 'Lanterns', blocks: [{ type: 'para', segments: [{ t: 't', v: 'A lantern was lit at dusk, and another at dawn, and a third at noon.' }] }, { type: 'heading', level: 3, text: '❖' }, { type: 'para', segments: [{ t: 't', v: 'The wicks were trimmed.' }] }] }] }]);
  pages['MediaWiki:Sidebar'] = '* Navigate\n' + [...SHELVES.map((s) => s.index), 'Bible/Letter Studies'].map((t) => '** ' + t + ' | ' + t + '\n').join('');

  list('contents-links.js', 'CONTENTS_LINKS', { one: { videos: [] } });
  list('answers.js', 'ANSWERS', []);
  list('answers-meta.js', 'ANSWERS_META', {});
  list('books.js', 'BOOKS', [{ id: 'genesis', title: 'Genesis', chapters: [{ num: 1, verses: [{ n: 1, text: 'A made-up verse.' }, { n: 2, text: 'And a second.' }] }] }]);
  for (const [f, n] of [['wtlb-scriptures.js', 'WTLB_SCRIPTURES'], ['matthew.js', 'MATTHEW'], ['matthew-nkjv.js', 'MATTHEW_NKJV'], ['matthew-plain.js', 'MATTHEW_PLAIN']]) list(f, n, {});
  for (const v of ['KJV', 'ASV', 'HNV', 'WEB', 'YLT']) list('bible-' + v.toLowerCase() + '.js', 'BIBLE_' + v, []);
  for (const [n, f] of Object.entries(COLLECTION_FILES)) if (!files[f] || !(n in files[f])) throw new Error('mini-app: no ' + n);
  for (const [f, vars] of Object.entries(files)) put(DATA + f, Object.entries(vars).map(([n, v]) => 'var ' + n + ' = ' + JSON.stringify(v, null, 2) + ';\n').join('\n'));

  const letters = fakeWiki({ pages }), answers = fakeWiki({ pages: { 'Regarding Lanterns': '==Lanterns==\nA topic.', 'MediaWiki:Sidebar': '* Topics\n** Regarding Lanterns\n', 'My wiki:About': 'About.' } });
  const level = (/** @type {typeof letters} */ w) => Object.fromEntries([...w.pages].map(([t, p]) => [t, /** @type {[number, number]} */ ([p.pageid, p.revid])]));
  put('app/src/main/assets/index.html', '<script>const HIDDEN_MANNA_TITLES = new Set(["' + KEPT_OUT + '"]);</script>\n');
  put('tools/site-pages.json', JSON.stringify({ pages: [], redirects: {}, sections: {} }));
  put('tools/site-sync/accepted.json', '{}\n');
  put('tools/site-sync/record.json', printRecord({ letters: level(letters), answers: level(answers), menu: menuPages(pages['MediaWiki:Sidebar']) }));
  return { root, letters, answers, FLOCK };
}
