/* WrittenRefs: a reader's own words, drawn as they are, with the places of Scripture in them open to a tap
   (utils/written-refs.js). The text stays letter for letter what he wrote: marks on a journal page count its letters. */
import { writtenRefs } from '../../utils/written-refs.js';

/** Words in a line that open a place; they wrap as the line does. @param {{ onGo: () => void, children: any }} props */
export const WordLink = ({ onGo, children }) => (
  <span className="written-ref" role="link" tabIndex={0} onClick={onGo} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onGo(); } }}>{children}</span>
);

/** @param {{ text: string, onRef?: ((endpoint: any) => void) | null }} props */
export function WrittenRefs({ text, onRef }) {
  const refs = onRef ? writtenRefs(text) : [];
  if (!refs.length || !onRef) return text;
  let at = 0;
  const parts = refs.map((r) => {
    const before = text.slice(at, r.at);
    at = r.to;
    return (
      <React.Fragment key={r.at}>
        {before}
        <WordLink onGo={() => onRef(r.go)}>{text.slice(r.at, r.to)}</WordLink>
      </React.Fragment>
    );
  });
  return <>{parts}{text.slice(at)}</>;
}
