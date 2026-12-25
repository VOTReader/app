// @ts-nocheck
/* Every "Further study" row of the Matthew Study Bible names a page the app has: the row opens it here instead of
   sending the reader out to the browser. Run over the study's own data, so a new link the map does not know fails. */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { studyLinkEndpoint, studyNamedIn } from './study-links.js';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '../data');
const read = (f) => readFileSync(resolve(DATA, f), 'utf8');
let links, notes;
beforeAll(() => {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(read('matthew.js') + '\n;globalThis.__M = MATTHEW;', ctx);
  links = ctx.__M.chapters.flatMap((c) => c.links || []);
  notes = ctx.__M.chapters.flatMap((c) => c.scriptures || []).map((s) => s.cite);
});

describe('studyNamedIn', () => {
  it('knows the study in every note that says "See online", under the name the study has', () => {
    const online = notes.filter((n) => /See online/i.test(n));
    expect(online).toHaveLength(2);
    for (const n of online) {
      const s = studyNamedIn(n);
      expect(n.slice(s.from, s.from + s.name.length)).toBe(s.name);
      expect(read('bible-studies.js')).toContain(s.name);
      expect(read('bible-studies.js')).toContain('"slug": "' + s.at.studyId + '"');
    }
    expect(notes.filter((n) => studyNamedIn(n))).toEqual(online);
  });
});

describe('studyLinkEndpoint', () => {
  it('opens every further-study link of all 28 chapters in the app', () => {
    expect(links.length).toBeGreaterThan(100);
    expect(links.filter((l) => !l.study && !studyLinkEndpoint(l.url)).map((l) => l.url)).toEqual([]);
  });

  it('the letters, the study and the lists it names exist under those names', () => {
    const vol1 = read('volume-one.js');
    const byUrl = (u) => studyLinkEndpoint('https://thevolumesoftruth.com/' + u);
    for (const u of ['Judge_Not_Others', 'Wisdom_Regarding_Those_Who_Killed_The_Messiah']) {
      const e = byUrl(u);
      expect(e.type).toBe('letter');
      expect(e.screen).toBeUndefined();   // navigateToLink finds it, and fetches the letters first
      expect(vol1).toContain('"' + e.letterId + '"');
    }
    expect(read('bible-studies.js')).toContain('"slug": "' + byUrl('The_State_of_the_Dead_and_The_Fate_of_the_Wicked').studyId + '"');
    expect(studyLinkEndpoint('https://rb.gy/wz75yb')).toEqual(byUrl('The_State_of_the_Dead_and_The_Fate_of_the_Wicked'));
    expect(byUrl('Bible/Letter_Studies')).toEqual({ screen: 'studies-home' });
    expect(byUrl('The_Blessed:_More_Declarations_of_Blessedness')).toEqual({ screen: 'blessed-index' });
  });

  it('leaves a page the app does not carry to the web', () => {
    for (const u of ['https://thevolumesoftruth.com/Main_Page', 'https://example.com/Judge_Not_Others', '', null]) expect(studyLinkEndpoint(u)).toBeNull();
  });
});
