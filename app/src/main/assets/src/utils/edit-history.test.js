import { describe, it, expect, vi } from 'vitest';
import { newHistory, recordEdit, stepEdit, placeOfStep, noteCutParts, takeCutParts } from './edit-history.js';

const p = (id, text) => ({ id, type: 'p', text });
const at = (title, ...blocks) => ({ title, blocks });
/** Types `text` letter by letter into part `id`, `gap` ms between two. */
function type(h, id, text, clock, gap = 150) {
  for (const ch of text) {
    clock.t += gap;
    recordEdit(h, { title: h.now.title, blocks: h.now.blocks.map((b) => (b.id === id ? { ...b, text: b.text + ch } : b)) }, clock.t);
  }
}

describe('edit-history', () => {
  it('words typed in one go are one step; a pause starts another', () => {
    const h = newHistory(at('', p('a', ''))), clock = { t: 0 };
    type(h, 'a', 'Lord, teach me', clock);
    clock.t += 3000;
    type(h, 'a', ' to be quiet.', clock);
    expect(stepEdit(h, -1).blocks[0].text).toBe('Lord, teach me');
    expect(stepEdit(h, -1).blocks[0].text).toBe('');
    expect(stepEdit(h, -1)).toBeNull();
    expect(stepEdit(h, 1).blocks[0].text).toBe('Lord, teach me');
    expect(stepEdit(h, 1).blocks[0].text).toBe('Lord, teach me to be quiet.');
    expect(stepEdit(h, 1)).toBeNull();
  });

  it('a photo picked before an Undo and saved after it leaves the steps ahead, and stands in them', () => {
    const photo = { id: 'ph', type: 'image' }, tail = p('t', '');
    const h = newHistory(at('', p('a', 'one')));
    recordEdit(h, at('', p('a', 'one two')), 5000);
    recordEdit(h, at('', p('a', 'one two'), p('b', 'three')), 10000);
    stepEdit(h, -1); stepEdit(h, -1);
    recordEdit(h, at('', p('a', 'one'), photo, tail), 12000, 'ph');
    expect(stepEdit(h, 1).blocks.map((b) => b.text || b.id)).toEqual(['one two', 'ph', 't']);
    expect(stepEdit(h, 1).blocks.map((b) => b.text || b.id), 'no empty line between it and what follows').toEqual(['one two', 'ph', 'three']);
    expect(stepEdit(h, 1)).toBeNull();
    for (let i = 0; i < 3; i++) stepEdit(h, -1);
    expect(h.now.blocks.map((b) => b.text || b.id), 'and Undo takes the photo out as a step of its own').toEqual(['one']);
  });

  /* review of batch 50: the photo came back in the joined entry with the old paragraph under it, so its words stood there twice. */
  it('words joined to the text above, deleted or moved in the steps ahead do not come along with such a photo', () => {
    const A = p('a', 'Alpha.'), B = p('b', 'Beta.'), photo = { id: 'ph', type: 'image' };
    const redo = (first, ahead, now = [first[0], photo, ...first.slice(1)]) => {
      const h = newHistory(at('', ...first));
      recordEdit(h, at('', ...ahead), 5000);
      stepEdit(h, -1);
      recordEdit(h, at('', ...now), 10000, 'ph');
      const is = stepEdit(h, 1).blocks;
      expect(new Set(is.map((b) => b.id)).size, 'every part has its own id').toBe(is.length);
      return is.map((b) => b.text ?? b.id);
    };
    expect(redo([A, B], [p('a', 'Alpha.Beta.')]), 'joined').toEqual(['Alpha.Beta.', 'ph', '']);
    expect(redo([A, B], [A]), 'deleted').toEqual(['Alpha.', 'ph', '']);
    expect(redo([A, B], [B, A]), 'moved').toEqual(['Beta.', 'Alpha.', 'ph', '']);
    expect(redo([A, p('e', '')], [A], [A, photo, p('e', '')]), 'an empty line under it is where the writing goes on').toEqual(['Alpha.', 'ph', '']);
  });

  it('who writes without a pause gets steps of about a line, never cut inside a word', () => {
    const words = 'He was there before I was awake and He will be there when I sleep again '.repeat(4);
    const h = newHistory(at('', p('a', ''))), clock = { t: 0 };
    type(h, 'a', words, clock);
    expect(h.past.length).toBeGreaterThan(2);
    expect(h.past.length).toBeLessThan(6);
    for (let s = stepEdit(h, -1); s; s = stepEdit(h, -1)) {
      const kept = s.blocks[0].text;
      expect(words.startsWith(kept)).toBe(true);
      expect(kept === '' || /\s/.test(words[kept.length]), kept.slice(-12)).toBe(true);
    }
  });

  it('writing over the whole text is a step of its own: one Undo past the new letters brings all of it back', () => {
    const long = 'a long prayer '.repeat(20);
    const h = newHistory(at('', p('a', long)));
    recordEdit(h, at('', p('a', 'x')), 100);
    recordEdit(h, at('', p('a', 'xy')), 200);
    expect(stepEdit(h, -1).blocks[0].text).toBe('x');
    expect(stepEdit(h, -1).blocks[0].text).toBe(long);
  });

  it('rubbing out after writing, another part, the title, and a part put in are each their own step', () => {
    const h = newHistory(at('', p('a', ''), p('b', ''))), clock = { t: 0 };
    type(h, 'a', 'one', clock);
    recordEdit(h, at('', p('a', 'on'), h.now.blocks[1]), clock.t += 100);
    type(h, 'b', 'two', clock, 100);
    recordEdit(h, { title: 'T', blocks: h.now.blocks }, clock.t += 100);
    recordEdit(h, { title: 'T', blocks: [...h.now.blocks, { id: 'c', type: 'image', mediaId: 'm' }] }, clock.t += 100);
    expect(h.past).toHaveLength(5);
    expect(stepEdit(h, -1).blocks).toHaveLength(2);
    expect(stepEdit(h, -1).title).toBe('');
    expect(stepEdit(h, -1).blocks.map((b) => b.text)).toEqual(['on', '']);
    expect(stepEdit(h, -1).blocks[0].text).toBe('one');
  });

  it('something new after an Undo ends the Redo; the same state again is no step', () => {
    const h = newHistory(at('', p('a', '')));
    recordEdit(h, at('', p('a', 'one')), 0);
    stepEdit(h, -1);
    recordEdit(h, h.now, 10);
    expect(h.future).toHaveLength(1);
    recordEdit(h, at('', p('a', 'two')), 20);
    expect(h.future).toHaveLength(0);
    expect(stepEdit(h, -1).blocks[0].text).toBe('');
  });

  it('keeps the last 200 steps', () => {
    const h = newHistory(at('', p('a', '')));
    for (let i = 1; i <= 260; i++) recordEdit(h, at('', p('a', 'n' + i)), i * 5000);
    expect(h.past).toHaveLength(200);
  });

  it('the caret goes behind what changed; to a card only the eye goes; a part gone leaves it at the end of the text above', () => {
    const a = p('a', 'Give us today our bread'), b = p('b', 'Amen'), img = { id: 'i', type: 'image', mediaId: 'm' };
    expect(placeOfStep(at('', p('a', 'Give us our bread'), b), at('', a, b))).toEqual({ id: 'a', caret: 14 });
    expect(placeOfStep(at('Dream', a), at('Dreams', a))).toEqual({ id: 'title', caret: 6 });
    expect(placeOfStep(at('', a, b), at('', a, img, b))).toEqual({ id: 'i', caret: -1 });
    expect(placeOfStep(at('', a, img, b), at('', a, b))).toEqual({ id: 'a', caret: 23 });
    expect(placeOfStep(at('', a), at('', a, b))).toEqual({ id: 'b', caret: 4 });
  });

  it('parts deleted when the app went to the background are told once, entry by entry', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const told = [];
    const purge = (eid, id) => told.push(eid + ':' + id);
    noteCutParts('e1', [{ id: 'a' }, { id: 'b' }]);
    noteCutParts('e2', [{ id: 'c' }]);
    noteCutParts('e1', [{ id: 'b' }]);
    takeCutParts(purge);
    expect(told, 'a second window opened now: the page with the Undo may still be open in the first').toEqual([]);
    vi.setSystemTime(Date.now() + 86400000);
    noteCutParts('e3', [{ id: 'd' }]);
    takeCutParts(purge);
    takeCutParts(purge);
    expect(told.sort(), 'a day later, once; what was deleted just now waits').toEqual(['e1:b', 'e2:c']);
    noteCutParts('e3', []);
    vi.useRealTimers();
    noteCutParts('e1', [{ id: 'a' }]);
    noteCutParts('e1', []);
    expect(localStorage.getItem('vot-journal-cut')).toBeNull();
  });
});
