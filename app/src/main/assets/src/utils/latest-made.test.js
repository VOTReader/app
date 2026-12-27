// @ts-nocheck -- fake stores on the classic globals.
import { afterEach, describe, expect, it } from 'vitest';
import { latestMade } from './latest-made.js';

const G = ['NoteStore', 'AnnotationStore', 'BookmarkStore', 'JournalStore', 'LinkStore', 'JournalHelpers', 'findEntryContext', 'BOOKS'];
afterEach(() => { for (const k of G) delete globalThis[k]; });
const store = (v) => ({ all: () => v });

describe('latestMade -- the newest thing in each of the reader\'s own lists', () => {
  it('says nothing for empty lists, or with no stores at all', () => {
    expect(latestMade()).toEqual({ notes: null, highlights: null, bookmarks: null, journal: null, links: null });
  });

  it('names the newest of each by its place, updated before created', () => {
    globalThis.NoteStore = store({ a: { keys: ['letter:old:1'], created: 1, updated: 9 }, b: { keys: ['letter:new:1'], created: 5, updated: 5 } });
    globalThis.AnnotationStore = store({
      'letter:new:2': [{ kind: 'highlight', color: 'yellow', created: 3 }],
      'letter:old:4': [{ kind: 'note', color: '', created: 50 }],                 // a note marks no text: not a highlight
    });
    globalThis.BookmarkStore = store([{ hlKey: 'letter:old:1', label: 'Where it starts', created: 2 }, { hlKey: 'letter:new:1', label: '', created: 1 }]);
    globalThis.JournalStore = store([{ title: 'A quiet morning', created: 7 }]);
    globalThis.LinkStore = store([{ source: { label: 'John 3:16' }, target: { label: 'Romans 5:8' }, created: 4 }]);
    globalThis.findEntryContext = (id) => ({ title: id === 'old' ? 'The Wide Path' : 'Chosen by God' });
    expect(latestMade()).toEqual({
      notes: { name: 'The Wide Path', ts: 9 },
      highlights: { name: 'Chosen by God', ts: 3 },
      bookmarks: { name: 'Where it starts', ts: 2 },
      journal: { name: 'A quiet morning', ts: 7 },
      links: { name: 'John 3:16 and Romans 5:8', ts: 4 },
    });
  });

  it('a verse of the study is told from the Bible\'s (matthew-24)', () => {
    globalThis.AnnotationStore = store({ 'study:matthew-5:8': [{ kind: 'highlight', color: 'yellow', created: 3 }] });
    globalThis.NoteStore = store({ a: { keys: ['study:matthew-5:9'], created: 1 } });
    expect([latestMade().highlights.name, latestMade().notes.name]).toEqual([expect.stringMatching(/5:8 \(Study Bible\)$/), expect.stringMatching(/5:9 \(Study Bible\)$/)]);
  });

  it('a highlight over several verses is named by all of them, from where it begins (lane marks 12-27)', () => {
    const part = (created) => [{ groupId: 'long', kind: 'highlight', color: 'yellow', created }];
    globalThis.AnnotationStore = store({ 'bible:john:3:16': part(3), 'bible:john:3:14': part(3), 'bible:john:3:15': part(4), 'bible:john:1:1': [{ groupId: 'older', kind: 'highlight', color: 'yellow', created: 1 }] });
    expect(latestMade().highlights).toEqual({ name: expect.stringMatching(/3:14-16$/), ts: 4 });
  });

  it('never shows a letter\'s bare id: until its title has loaded the row says nothing', () => {
    globalThis.NoteStore = store({ a: { keys: ['letter:my-word-is-fire:1'], created: 1 } });
    globalThis.BookmarkStore = store([{ hlKey: 'letter:my-word-is-fire:1', label: '', created: 1 }]);
    globalThis.findEntryContext = () => null;
    expect(latestMade().notes).toBeNull();
    expect(latestMade().bookmarks).toBeNull();
  });
});
