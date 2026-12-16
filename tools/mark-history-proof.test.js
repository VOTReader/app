/* Address stage, proof 2a (tools/mark-history-proof.mjs): every block of every corpus version in
   git history that today's corpus still holds sits at its id today, or the move is in
   stores/mark-shifts.js. Needs the history: a shallow clone (CI) skips it; the pre-push run,
   in a full checkout, does not.

   KNOWN_GAPS is what the first run found (2026-12-15), reported to the owning chat, not
   repaired here: in e714e51e6 (Answers' first version, live 2026-09-22 to 09-25, before c62),
   48 blocks of 'Regarding Spiritual Gifts' that c62 moved but MARK_SHIFTS cannot list, because
   their words repeat in the entry ('✦', 'Says The Lord.', a passage's date line) or c62 edited
   them (a "=Romans 12:4-8=" heading folded into its paragraph). A mark made on one of them that
   week sits one paragraph off. Any other gap, or a change to these, fails here. */
import { describe, it, expect } from 'vitest';
import { proveHistory, hasHistory } from './mark-history-proof.mjs';

const KNOWN_GAPS = { version: 'e714e51e6', file: 'answers.js', prefix: 'wtlb:regarding-spiritual-gifts:', count: 48 };

describe.skipIf(!hasHistory())('mark history proof (address stage 2a)', () => {
  it('every kept block of every version is at its id today or on a listed move', () => {
    const r = proveHistory();
    expect(r.unread).toEqual([]);
    expect(r.versions).toBeGreaterThanOrEqual(109);
    const known = r.gaps.filter((g) => g.startsWith(KNOWN_GAPS.version + ' ' + KNOWN_GAPS.file + ' ' + KNOWN_GAPS.prefix));
    expect(r.gaps.filter((g) => !known.includes(g)), 'a new gap: a mark made on that version lands on other words').toEqual([]);
    expect(known.length).toBe(KNOWN_GAPS.count);
  }, 300000);
});
