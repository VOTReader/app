/* ═══════════════════════════════════════════════════════════════════════
   WhatThisIs — for somebody a link brought here: what he is reading in, once
   ═══════════════════════════════════════════════════════════════════════
   Whoever opens the app by its address meets the Welcome page. Whoever taps a link to one letter or one verse opens on
   those words and nothing before them (utils/opening.js), so nothing had told him what this is, whose words they are,
   what else is here, or how to keep it. It stands under the last thing on the page (EndNav), in the page itself: no
   window, no button to answer, nothing before or beside the words. The sentence is the Welcome page's own.

   Once: when he has had it in front of him for a second it counts as the welcome he did not get (AboutSeenFlagStore), so
   no later page shows it; on the page where he saw it, it stays. Until then his session is a first one
   (utils/unasked.js): no install window, no tip. Settings > About VOTReader has all of it for good.
   ═══════════════════════════════════════════════════════════════════════ */
import { markFirstRunSession } from '../../utils/unasked.js';
import { LinkRow } from './about-parts.jsx';
import { InstallRow } from './InstallCard.jsx';
import { ListGroup, ListRow } from './UiParts.jsx';

const SEEN_MS = 1000;

/** The app's own copy of the flag (bundle-b's); a page mounted without it has nothing to tell. */
const flag = () => (typeof AboutSeenFlagStore !== 'undefined' ? AboutSeenFlagStore : null);
const subscribe = (/** @type {() => void} */ cb) => { const f = flag(); return f ? f.subscribe(cb) : () => {}; };
const isTold = () => { const f = flag(); return !f || f.is(); };

export function WhatThisIs() {
  const told = React.useSyncExternalStore(subscribe, isTold);
  const [here, setHere] = React.useState(false);   // it was on this page that he saw it
  const ref = React.useRef(/** @type {HTMLParagraphElement | null} */ (null));
  React.useEffect(() => { if (!told) markFirstRunSession(); }, [told]);
  React.useEffect(() => {
    const el = ref.current;
    if (told || !el || typeof IntersectionObserver !== 'function') return undefined;
    /** @type {any} */
    let t = 0;
    const io = new IntersectionObserver((es) => {
      clearTimeout(t);
      if (es[es.length - 1].isIntersecting) t = setTimeout(() => setHere(true), SEEN_MS);
    }, { threshold: 1 });
    io.observe(el);
    return () => { clearTimeout(t); io.disconnect(); };
  }, [told]);
  // Told once `here` is drawn. The two at once left the page without this part for a frame, and Safari pulled its end down with it.
  React.useEffect(() => { if (here) AboutSeenFlagStore.set(); }, [here]);
  if (told && !here) return null;
  return (
    <section className="what-this-is" aria-label="About VOTReader">
      <p className="what-this-is-words" ref={ref}>This is VOTReader, made by a disciple for personal study. It is not the canonical source.</p>
      <ListGroup ariaLabel="About VOTReader">
        <LinkRow href="https://www.thevolumesoftruth.com" title="thevolumesoftruth.com" meta="The source" />
        <ListRow noLead title="What else is here" meta="The Letters, the Bible, studies and songs" onClick={() => { if (window.__goHome) window.__goHome(); }} />
        <InstallRow Row={ListRow} />
      </ListGroup>
    </section>
  );
}
