/* ═══════════════════════════════════════════════════════════════════════
   InlineEcho — Cluster D (esbuild bundle-d.js)
   A study note can belong to several verses ("5:22, 29, 30"): it stands after the first, and each of the others ends
   with this link up to it (Settings > Reading > Links back to a study note). One link for a verse, however many notes
   wait there: it goes to the notes themselves, and the line a link leaves (landing-mark.js) stands beside each.
   ═══════════════════════════════════════════════════════════════════════ */

import { scrollBehavior } from '../../utils/reduced-motion.js';
import { lastVerseOfFirstRange } from '../../utils/scripture-parse.js';
import { markPlace, scrollLandingIntoView } from '../../utils/landing-mark.js';

export function InlineEcho({ scriptures, votNotes }) {
  const refs = [...scriptures, ...votNotes].map((n) => n.ref);
  if (!refs.length) return null;
  const at = refs.map((ref) => lastVerseOfFirstRange(ref));   // the verse each of them stands at
  return (
    <div className="inline-echo">
      {[...new Set(at)].map((verse) => {
        const count = at.filter((v) => v === verse).length;
        return (
          <button key={verse} type="button" className="inline-echo-pill" onClick={(e) => {
            const v = e.currentTarget.closest('.screen-scroll').querySelector('#v-' + verse);   // this page's own verse: its neighbours have the same numbers
            // InlineNotes stands under it, and each of its rows names the verses of its note.
            const rows = [...v.nextElementSibling.children].filter((row) => refs.includes(row.querySelector('.inline-note-tag, .inline-vot-ref')?.textContent));
            scrollLandingIntoView(rows[0] || v, null, scrollBehavior());
            setTimeout(markPlace, 900, rows);   // once it is there: the way up runs past the last of them, and a line goes when its place leaves the screen
          }}>
            <span className="echo-arrow" aria-hidden="true">{"↑"}</span>
            <span>{(count > 1 ? count + ' notes' : 'Note') + ' at verse ' + verse}</span>
          </button>
        );
      })}
    </div>
  );
}
