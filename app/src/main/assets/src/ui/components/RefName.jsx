/* ═══════════════════════════════════════════════════════════════════════
   RefName: a reference that wraps between its words, never in "3:2-5"
   ═══════════════════════════════════════════════════════════════════════
   A line may break after a hyphen, which at large text left the last verse
   of a heading alone on the next line. The words are the same. */

/** @param {{ name: string }} props */
export function RefName({ name }) {
  const at = name.lastIndexOf(' ') + 1;
  return at > 0 && /\d/.test(name.slice(at)) ? <>{name.slice(0, at)}<span className="ref-verses">{name.slice(at)}</span></> : <>{name}</>;
}
