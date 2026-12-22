// @ts-nocheck
/* A new collection shows up everywhere, or this says which list forgot it (tools/collection-lists.js; Corbin 12-21: "when
   new letters are added to the official website, add it into the app. The app should automatically update"). */
import { describe, it, expect } from 'vitest';
import { PUBLIC, ON_PURPOSE, collectionLists, listsIn, problems } from './collection-lists.js';

const NEW = { volKey: 'dawn', cardId: 'letters-dawn', readKey: 'letters-dawn', searchVolId: 'dawn', globalName: 'LETTERS_DAWN',
  letterScreen: 'vot-dawn-letter', indexScreen: 'vot-dawn-index', label: 'Letters at Dawn', registryLabel: 'Letters at Dawn', file: 'letters-dawn.js' };

describe('the lists of collections', () => {
  const lists = collectionLists();

  it('every hand-written list names every collection, or says why not', () => {
    expect(problems(lists), '\n' + problems(lists).join('\n')).toEqual([]);
  });

  it('finds the lists by itself: the pages, the search groups, the loader and the build among them', () => {
    const found = lists.map((l) => `${l.file} ${l.name}`);
    for (const id of ['index.html vot', 'index.html SRCH_GROUP_META', 'search-data.js VOLUME_COLLECTIONS', 'src/ui/screen-routes.jsx buildScreenRoutes',
      'src/utils/app-sections.js SECTIONS', 'tools/build.py A_VOT', ...Object.keys(ON_PURPOSE)]) expect(found).toContain(id);
  });

  it('one collection more, and each list that lacks it is named with its file and line', () => {
    const said = problems(collectionLists([...PUBLIC, NEW]));
    expect(said.length).toBe(lists.length);
    for (const s of said) expect(s).toMatch(/^\S+:\d+ .+ names \d+ of the collections by \w+ and not Letters at Dawn \(dawn\)\. Add it there, or say in ON_PURPOSE/);
  });

  it('a new list that forgets one is caught, and a list of numbers is not one', () => {
    const forgot = listsIn("const TILES = ['rebuke', 'wtlb1', 'wtlb2', 'blessed', 'flock', 'timothy'];", PUBLIC);
    expect(forgot[0].name).toBe('TILES');
    expect(forgot[0].missing.map((c) => c.volKey)).toContain('holydays');
    expect(listsIn("const NUM = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];", PUBLIC)).toEqual([]);
  });
});
