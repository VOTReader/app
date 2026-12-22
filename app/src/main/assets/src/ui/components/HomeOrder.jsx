/* ═══════════════════════════════════════════════════════════════════════
   HomeOrder: Home's cards in another order without holding and dragging
   ═══════════════════════════════════════════════════════════════════════
   A card moves by being held and carried, or by Alt and an arrow key. A
   voice and a switch can do neither, so after the cards stands "Change the
   order of the cards", unseen until the keyboard is on it (as the reading
   page's door, PassageDoor.jsx). It opens a list of them, each with up and
   down, where the cards were being read; Done puts it away again. The
   screen's status line says each move. */

/** @param {{ cards: { id: string, name: string }[], onMove: (i: number, up: boolean) => void }} props */
export function HomeOrder({ cards, onMove }) {
  const [open, setOpen] = React.useState(false);
  const doorRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  const done = () => { setOpen(false); if (doorRef.current) doorRef.current.focus(); };
  /** The row leaves the place it was pressed at, so the button is brought back into view. @param {HTMLElement} btn @param {number} i @param {boolean} up */
  const carry = (btn, i, up) => { onMove(i, up); requestAnimationFrame(() => { if (btn.scrollIntoView) btn.scrollIntoView({ block: 'nearest' }); }); };
  return (
    <>
      <button type="button" ref={doorRef} className="ui-btn home-order-door" aria-expanded={open} onClick={() => setOpen(!open)}>Change the order of the cards</button>
      {open ? (
        <div className="ui-card home-order" role="group" aria-label="Order of the cards">
          {cards.map((c, i) => (
            <div key={c.id} className="home-order-row">
              <span aria-hidden="true">{c.name}</span>
              {[true, false].map((up) => {
                const end = up ? i === 0 : i === cards.length - 1;
                return <button key={String(up)} type="button" className="ui-btn" aria-label={'Move ' + c.name + (up ? ' up' : ' down')} aria-disabled={end || undefined} onClick={(e) => { if (!end) carry(e.currentTarget, i, up); }}>{up ? 'Up' : 'Down'}</button>;
              })}
            </div>
          ))}
          <button type="button" className="ui-btn" onClick={done}>Done</button>
        </div>
      ) : null}
    </>
  );
}
