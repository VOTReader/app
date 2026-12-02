/* reading2-6 (audit 11-23): a letter's "Bible Study" row opens the study in the app when the app ships it. Every
   bibleStudies row in the letters carries an in-app link naming a study bible-studies.js has (its title twice: the
   registry's study::study key, index.html), so LetterView never sends it to the website. */
import { it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = dirname(fileURLToPath(import.meta.url));
const studies = readFileSync(resolve(DATA, 'bible-studies.js'), 'utf8');
const titles = new Set([...studies.matchAll(/^    "title": "((?:[^"\\]|\\.)*)",$/gm)].map((m) => JSON.parse('"' + m[1] + '"')));

it('every Bible Study row in the letters opens a study the app ships', () => {
  const rows = [];
  for (const f of readdirSync(DATA).filter((n) => /\.js$/.test(n) && !/test|bible-studies/.test(n))) {
    const src = readFileSync(resolve(DATA, f), 'utf8');
    for (const m of src.matchAll(/bibleStudies: \[([\s\S]*?)\n {4}\],/g)) {
      for (const row of m[1].split(/\n {6}\{ label: /).slice(1)) rows.push({ f, row });
    }
  }
  expect(rows.length).toBeGreaterThanOrEqual(4);
  expect(titles.has('YahuShua The Messiah, The Lamb of God')).toBe(true);
  for (const { f, row } of rows) {
    const link = /link: \{ collection: "((?:[^"\\]|\\.)*)", letterTitle: "((?:[^"\\]|\\.)*)" \}/.exec(row);
    expect(link, f + ': ' + row.slice(0, 60) + ' has no in-app link').not.toBeNull();
    const col = JSON.parse('"' + link[1] + '"');
    expect(titles.has(col), f + ': ' + col + ' is no study in bible-studies.js').toBe(true);
    expect(JSON.parse('"' + link[2] + '"')).toBe(col);
  }
});
