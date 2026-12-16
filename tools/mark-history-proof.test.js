/* Address stage, proof 2a (tools/mark-history-proof.mjs): every block of every corpus version in
   git history that today's corpus still holds sits at its id today, or the move is in
   stores/mark-shifts.js. Needs the history: a shallow clone (CI) skips it; the pre-push run,
   in a full checkout, does not.

   KNOWN_GAPS (ruled frozen, no repair, owning chat 2026-12-15): what the first run found.
   What they are: one version, e714e51e6 (Answers' first version, live 2026-09-22 to 09-25,
   before c62), one entry, 'Regarding Spiritual Gifts': 48 blocks c62 moved that MARK_SHIFTS
   cannot list by design, because their words repeat in the entry ('✦', 'Says The Lord.', a
   passage's date line) or c62 edited them (a "=Romans 12:4-8=" heading folded into its
   paragraph). A mark made on one of them that week sits one paragraph off.
   Why frozen: the remap's word check (stores/corpus-mark-remap.js place) already declines to
   move a mark it cannot confirm, so it never makes such a mark worse, and this stage adds none.
   A NEW gap (any other version, entry or count) must fail this test: never widen KNOWN_GAPS to
   let one through; list the move in mark-shifts.js or keep the block's id. */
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
