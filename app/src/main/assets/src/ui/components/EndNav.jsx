/* EndNav: the two cards that end a reading page, Previous on the left and Next on the right. One part for every kind of
   page; what stands on them, and where they go, is the page's own list (ui/pager/page-ends.js), and a tap turns the page as a
   swipe does. A side with nowhere to go draws nothing: the other card takes the row (the grid's auto-fit tracks collapse).
   Under them, once, what this is, for somebody a link brought here (WhatThisIs), then a page's own row (children: the letters
   that quote a chapter): the row comes in when its file has, so nothing may stand under it. */
import { PageContext } from '../pager/page-context.js';
import { pageEnds } from '../pager/page-ends.js';
import { readingHost, readingOf } from '../../utils/reading-list.js';
import { WhatThisIs } from './WhatThisIs.jsx';

/** @param {{ side: import('../pager/page-ends.js').End, next?: boolean }} props */
function EndNavCard({ side, next = false }) {
  return (
    <button type="button" className={'bottom-nav-card' + (next ? ' next' : '')} onClick={side.onClick}>
      <div className="bottom-nav-label">{side.label}</div>
      <div className="bottom-nav-title">{side.title}</div>
    </button>
  );
}

/** What is before and after this page: from the strip it stands on, or for a view on its own, the tab's page. */
export function usePageEnds() {
  const page = React.useContext(PageContext);
  if (page) return page.ends;
  const host = readingHost();
  return pageEnds(host ? readingOf(host.tab()).page : null);
}

/** @param {{ children?: any }} props */
export function EndNav({ children }) {
  const { prev, next } = usePageEnds();
  return (
    <>
      <div className="bottom-nav">
        {prev ? <EndNavCard side={prev} /> : null}
        {next ? <EndNavCard side={next} next /> : null}
      </div>
      <WhatThisIs />
      {children}
    </>
  );
}
