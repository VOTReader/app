/* StudyIntroduction: the opening pages of the study Bible (data/matthew.js, `preface`), first on its contents page under
   the book's own title. Folded it says its first paragraph (whose text this is, and what is corrected in it); a tap
   unfolds all of it in place, and it stays as he left it when he comes back from a letter it names: his place in it is kept by
   its paragraphs (data-place, utils/scroll-place.js), not by the list's first row, a page or more further down. */
import { keepView, viewOf } from '../../utils/tab-view.js';
import { BgDrawContext } from './bg-draw.js';
import { ListGroup, ListRow } from './UiParts.jsx';
import { Segments } from './Segments.jsx';

/** @param {{ preface: any, onInAppLink: (link: any, from: any) => void }} props */
export function StudyIntroduction({ preface: { title, blocks }, onInAppLink }) {
  const drawn = /** @type {any} */ (React.useContext(BgDrawContext));
  const [open, setOpen] = React.useState(() => !!viewOf('matthew-idx', drawn));
  const line = (/** @type {any[]} */ segments) => <Segments {.../** @type {any} */ ({ segments, onInAppLink: (/** @type {any} */ link) => onInAppLink(link, { sourceLetterTitle: title }) })} />;
  return (
    <ListGroup className="std-intro">
      <ListRow noLead className="sty-row" title={title} meta={open ? null : line(blocks[0].segments)} expanded={open}
        onClick={() => { keepView('matthew-idx', open ? null : { intro: true }); setOpen(!open); }} />
      {open ? (
        <div className="std-intro-words">
          {blocks.map((/** @type {any} */ b, /** @type {number} */ i) => (b.type === 'heading' ? <h2 key={i} data-place={'intro ' + i} className="letter-heading">{b.text}</h2>
            : b.lines ? <div key={i} data-place={'intro ' + i} className="letter-poetry is-upright">{b.lines.map((/** @type {any[]} */ l, /** @type {number} */ n) => <div key={n} className="poetry-line">{line(l)}</div>)}</div>
              : <p key={i} data-place={'intro ' + i} className="letter-para">{line(b.segments)}</p>))}
        </div>
      ) : null}
    </ListGroup>
  );
}
