/* The app's shared parts. Every screen is built from these and so has the one look; their CSS is the "SHARED PARTS"
   block in app.css.
   No raw colour, no new radius, no box inside a card, ONE filled button on a screen.
   the page DoorCard in a .ui-doors column (opens a place) · LeadCard (one that plays) · SectionLabel · ListGroup +
   ListRow to press UiButton (primary = filled; secondary = outline; text) · Chip · Segmented · ValueTool a contents
   page ContentsHero, then NextCard (where the reader is in it), then its lists to say EmptyState · Notice elsewhere the
   bars: RootNav.jsx · sheets: SelectField.jsx (SelectSheet, ActionSheet) · icons: UiIcon.jsx · toasts:
   utils/toast.js
   A row takes ONE mark and ONE menu, an empty state ONE action, a tool always says its value. The words are the
   caller's. */

import { UiIcon } from './UiIcon.jsx';
import { measureFitScale } from '../../utils/fit-words.js';
import { unbroken } from '../../utils/dot-line.js';

const cx = (...parts) => parts.filter(Boolean).join(' ');

/** What `re` (one group) finds in the words is never broken over two rows. @param {string} text @param {RegExp} re */
export const nowrap = (text, re) => text.split(re).map((s, i) => (i % 2 ? <span key={i} className="ui-nowrap">{s}</span> : s));

/**
 * Facts in a line, "Letter 12 · April 18, 2005 · 7 min read"; the empty ones are left out, and a string may hold
 * several. It breaks between two facts, and inside one only when that one is longer than the line; then at neither
 * "4 min" nor "Letter 2" (utils/dot-line.js), nor the hyphen of "Genesis 17-20" and "Read-along".
 * The dot one sees is painted on the space between two facts (app.css, .ui-dot), which a browser drops where the line
 * breaks: no line begins or ends with a loose dot. The character stands unseen at the end of the fact before it, for a
 * copy and a screen reader.
 * @param {any[]} list @returns {any} null when there are none
 */
export const dotted = (list) => {
  const on = list.flatMap((f) => (typeof f === 'string' ? unbroken(f).split(/[ \u00a0]· /) : [f])).filter(Boolean)
    .map((f) => (typeof f === 'string' && /\d-\d|Read-a|Auto-s/.test(f) ? nowrap(f, /(\S*\d-\d\S*|Read-along|Auto-scroll)/) : f));
  const last = on.length - 1;
  return last < 1 ? (last < 0 ? null : on[0]) : on.map((f, i) => (
    <React.Fragment key={i}><span className="ui-fact">{f}{i < last ? <i>{'\u00a0·'}</i> : null}</span>{i < last ? <span className="ui-dot"> </span> : null}</React.Fragment>
  ));
};

/** A small line given as words: its facts as above. @param {any} said */
export const whole = (said) => (typeof said === 'string' ? dotted([said]) : said);

/**
 * The card that plays (Continue listening): its words open it, the round button at its end plays. `facts`: the line
 * under the name;
 * `aside`: its end ("4 min left"); `progress`: a node that draws how far.
 * @param {{ icon?: string, label: any, name: string, facts?: string | null, aside?: string | null, failed?: boolean, progress?: any,
 * open: { label: string, onClick: () => void }, action: { label: string, icon: string, onClick: () => void, busy?: boolean } }} props  every label is the button's whole name
 */
export function LeadCard({ icon, label, name, facts, aside, failed = false, progress = null, open, action }) {
  const line = [facts, aside].filter(Boolean).join(' · ');
  return (
    <section className="ui-door is-own ui-lead">
      {icon ? <UiIcon name={icon} className="ui-door-icon" /> : null}
      <div className="ui-door-text">
        <h2 className="ui-eyebrow">{label}</h2>
        <span className="ui-door-name" aria-hidden="true">{whole(name)}</span>
        {line ? <span className={cx('ui-door-line', failed && 'listen-failed')} aria-hidden="true">{whole(line)}</span> : null}
        {progress}
      </div>
      <button type="button" className="ui-lead-open" onClick={open.onClick} aria-label={open.label} />
      <button type="button" className="ui-row-lead is-play ui-lead-act" onClick={action.onClick} aria-label={action.label} aria-busy={action.busy || undefined}>
        <UiIcon name={action.icon} filled />
      </button>
    </section>
  );
}

/**
 * A card that opens a place. `icon`: a UiIcon name; `label`: the small line over `name`; `line`: one italic line.
 * Without label and line it is the slim one. Anything else (data-*, handlers, `btnRef`) lands on the button.
 * @param {{ icon: string, label?: any, name: any, line?: any, onClick: () => void, btnRef?: any, className?: string, [k: string]: any }} props
 */
export function DoorCard({ icon, label, name, line, onClick, btnRef, className = '', ...rest }) {
  return (
    <button type="button" className={cx('ui-door', className)} onClick={onClick} ref={btnRef} {...rest}>
      <UiIcon name={icon} className="ui-door-icon" />
      <span className="ui-door-text">
        {label ? <span className="ui-eyebrow">{label}</span> : null}
        <span className="ui-door-name">{whole(name)}</span>
        {line ? <span className="ui-door-line">{whole(line)}</span> : null}
      </span>
      <UiIcon name="chev" className="ui-door-chev" />
    </button>
  );
}

/**
 * The gold section label, with an aside: a muted count, or a link when `onAside` is given. `asideLabel` names the link
 * where several read the same; `asideLive` announces a count that changes while typing.
 * @param {{ children: any, aside?: any, onAside?: () => void, asideLabel?: string, asideLive?: boolean, id?: string }} props
 */
export function SectionLabel({ children, aside, onAside, asideLabel, asideLive = false, id }) {
  if (aside == null) return <h2 className="ui-label" id={id}>{children}</h2>;
  return (
    <div className="ui-label-row">
      <h2 className="ui-label" id={id}>{children}</h2>
      {onAside ? <button type="button" className="ui-link" onClick={onAside} aria-label={asideLabel}>{aside}</button> : <span className="ui-label-aside" aria-live={asideLive ? 'polite' : undefined}>{aside}</span>}
    </div>
  );
}

/**
 * One card with rows, its section label above. `inset`: inside a card or sheet. `numbers`: the highest `num` of its
 * rows, which sets the column's width.
 * @param {{ label?: any, aside?: any, onAside?: () => void, asideLabel?: string, inset?: boolean, children: any, className?: string, ariaLabel?: string, numbers?: number }} props
 */
export function ListGroup({ label, aside, onAside, asideLabel, inset = false, children, className = '', ariaLabel, numbers = 0 }) {
  const labelId = React.useId();
  return (
    <>
      {label ? <SectionLabel aside={aside} onAside={onAside} asideLabel={asideLabel} id={labelId}>{label}</SectionLabel> : null}
      <div className={cx('ui-group', inset && 'is-inset', numbers > 99 && 'is-num-3', className)} role="group"
        aria-labelledby={label ? labelId : undefined} aria-label={label ? undefined : ariaLabel}>{children}</div>
    </>
  );
}

/**
 * A row:
 * icon a UiIcon name; or `lead` (any node: a cover, a play button) in its place
 * value a short value at the right ("2", "NKJV")
 * mark ONE state: { label, icon? }, or { tick: true, label } (a round tick, named by label)
 * menu ONE menu: { label, onClick }; the row's own tap is then a separate button beside it
 * onClick opens something: a button, with a chevron unless `chevron={false}` or it has a menu
 * one a one-line row; `noLead` drops the leading slot
 * switchOn a switch row (true / false): the whole row is one role="switch"
 * star its one button besides the menu: { on, label, onClick }
 * remove a × in the menu's place: { label, onClick }
 * over a small line above the title
 * num its place in a contents list ('' holds the column for a row without one); numLabel says what is counted
 * ("Letter") place what the reader's place in the list is kept by (utils/scroll-place.js PLACES), or null: the title
 * and its number,
 *          unless the title isn't plain words or the list puts what he opens at its top
 * @param {{ icon?: string, lead?: any, over?: any, title: any, meta?: any, value?: any,
 * mark?: { label: string, icon?: string, tick?: boolean } | null, menu?: { label: string, onClick: () => void } | null,
 * star?: { on: boolean, label: string, onClick: () => void } | null, remove?: { label: string, onClick: () => void } | null, switchOn?: boolean,
 * onClick?: (e?: any) => void, chevron?: boolean, one?: boolean, noLead?: boolean, ariaLabel?: string, className?: string,
 * current?: boolean, expanded?: boolean, num?: any, numLabel?: string, place?: string | null }} props  (expanded: the row shows or hides a list under it, aria-expanded)
 */
export function ListRow({ icon, lead, over, title, meta, value, mark = null, menu = null, star = null, remove = null, switchOn, onClick, chevron,
  one = false, noLead = false, ariaLabel, className = '', current = false, expanded = undefined, num, numLabel = '', place = typeof title === 'string' ? (num ? num + '|' : '') + title : null }) {
  const leading = noLead ? null : (lead || (icon ? <span className="ui-row-lead" aria-hidden="true"><UiIcon name={icon} /></span> : null));
  const showChev = chevron === undefined ? !!onClick && !menu && !remove : chevron;
  // A Play lead is a button, so it sits beside the row's button, never in it.
  const split = !!onClick && !!lead && !noLead && /** @type {any} */ (lead).type === RowPlay;
  const body = (
    <>
      {split ? null : leading}
      <span className={cx('ui-row-text', num !== undefined && 'has-num')}>
        {num !== undefined && num !== '' ? <span className="ui-row-num">{numLabel ? <span className="sr-only">{numLabel} </span> : null}{num}</span> : null}
        {over ? <span className="ui-row-over">{whole(over)}</span> : null}
        <span className="ui-row-title">{title}</span>
        {meta ? <span className="ui-row-meta">{whole(meta)}</span> : null}
        {/* a row that is no button is read as one run of text: "Entries0" (access, 12-23) */}
        {value != null && value !== '' && !onClick ? <span className="sr-only">{',\u00A0'}</span> : null}
      </span>
      {value != null && value !== '' ? <span className={cx('ui-row-value', /^\d{1,3}$/.test(String(value)) && 'is-count')}>{whole(value)}</span> : null}
      {mark ? (
        mark.tick
          ? <span className="ui-row-mark is-tick" role="img" aria-label={mark.label}><UiIcon name="check" size="sm" /></span>
          : <span className="ui-row-mark">{mark.icon ? <UiIcon name={mark.icon} size="sm" /> : null}{mark.label}</span>
      ) : null}
      {/* a row that opens a list under itself has ⌄; › goes to a page */}
      {showChev ? (expanded === undefined ? <UiIcon name="chev" className="ui-row-chev" /> : <UiIcon name="down" className={cx('ui-row-chev', 'is-expander', expanded && 'is-open')} />) : null}
    </>
  );
  const rowCls = cx('ui-row', one && 'is-one', (noLead || !leading) && 'no-lead', split && 'is-split', className);
  const aria = current ? 'true' : undefined, spot = place || undefined;
  if (menu || star || remove) {
    return (
      <div className={rowCls} data-place={spot}>
        {split ? leading : null}
        {onClick
          ? <button type="button" className="ui-row-main" onClick={onClick} aria-label={ariaLabel} aria-current={aria} aria-expanded={expanded}>{body}</button>
          : <span className="ui-row-main" aria-current={aria}>{body}</span>}
        {star ? (
          <button type="button" className={cx('ui-row-star', star.on && 'is-on')} onClick={star.onClick} aria-label={star.label}
            title={star.label}><UiIcon name="star" filled={!!star.on} /></button>
        ) : null}
        {menu ? (
          <button type="button" className="ui-row-menu" onClick={menu.onClick} aria-label={menu.label} title={menu.label} aria-haspopup="dialog">
            <UiIcon name="more" />
          </button>
        ) : null}
        {remove ? (
          <button type="button" className="ui-row-menu" onClick={remove.onClick} aria-label={remove.label} title={remove.label}>
            <UiIcon name="x" />
          </button>
        ) : null}
      </div>
    );
  }
  if (onClick && switchOn !== undefined) {
    return (
      <button type="button" role="switch" aria-checked={!!switchOn} data-place={spot} className={cx(rowCls, 'ui-row-press', 'is-switch')} onClick={onClick} aria-label={ariaLabel}>
        {leading}
        <span className="ui-row-text"><span className="ui-row-title">{title}</span>{meta ? <span className="ui-row-meta">{whole(meta)}</span> : null}</span>
        <span className={cx('ui-switch', switchOn && 'is-on')} aria-hidden="true" />
      </button>
    );
  }
  if (split) {
    return (
      <div className={rowCls} data-place={spot}>
        {leading}
        <button type="button" className="ui-row-main" onClick={onClick} aria-label={ariaLabel} aria-current={aria} aria-expanded={expanded}>{body}</button>
      </div>
    );
  }
  if (onClick) {
    return <button type="button" data-place={spot} className={cx(rowCls, 'ui-row-press')} onClick={onClick} aria-label={ariaLabel} aria-current={aria} aria-expanded={expanded}>{body}</button>;
  }
  return <div className={rowCls} data-place={spot} aria-current={aria}>{body}</div>;
}

/**
 * A row that goes somewhere, its name wrapping rather than cut: in the app (`onClick`, a chevron) or to a web page
 * (`href`, the out arrow).
 * @param {{ title: any, href?: string, onClick?: () => void, className?: string }} props
 */
export function ListLink({ title, href, onClick, className = '' }) {
  const out = !onClick;
  const cls = cx('ui-row', 'ui-row-press', 'is-link no-lead', className);
  const body = (
    <>
      <span className="ui-row-text">
        <span className="ui-row-title">{title}</span>
      </span>
      <UiIcon name={out ? 'out' : 'chev'} className="ui-row-chev" />
    </>
  );
  if (out) return <a className={cls} href={href} target="_blank" rel="noopener noreferrer">{body}</a>;
  return <button type="button" className={cls} onClick={onClick}>{body}</button>;
}

/**
 * A row's round play button, for `lead`.
 * @param {{ label: string, onClick: () => void, playing?: boolean }} props
 */
export function RowPlay({ label, onClick, playing = false }) {
  return (
    <button type="button" className={cx('ui-row-lead is-play', playing && 'is-playing')} onClick={(e) => { e.stopPropagation(); onClick(); }} aria-label={label}>
      <UiIcon name={playing ? 'pause' : 'play'} filled />
    </button>
  );
}

/**
 * kind: 'primary' (filled, ONE a screen), 'secondary' (the outline), 'text' (gold words). `small`: 40 px; `danger`:
 * only for destroying something.
 * @param {{ kind?: 'primary' | 'secondary' | 'text', small?: boolean, danger?: boolean, wide?: boolean, icon?: string,
 * children: any, onClick?: (e?: any) => void, disabled?: boolean, type?: 'button' | 'submit', ariaLabel?: string, className?: string }} props
 */
export function UiButton({ kind = 'secondary', small = false, danger = false, wide = false, icon, children, onClick, disabled = false,
  type = 'button', ariaLabel, className = '' }) {
  return (
    <button type={type} disabled={disabled} onClick={onClick} aria-label={ariaLabel}
      className={cx('ui-btn', kind === 'primary' && 'is-primary', kind === 'text' && 'is-text', small && 'is-small', danger && 'is-danger', wide && 'is-wide', className)}>
      {icon ? <UiIcon name={icon} size={small ? 'sm' : 'md'} filled={icon === 'play' || icon === 'pause'} /> : null}
      {children}
    </button>
  );
}

/**
 * `on` is the selected state, announced as a switch: TalkBack doesn't say aria-pressed.
 * @param {{ on?: boolean, label?: string, children: any, onClick: () => void }} props
 */
export function Chip({ on = false, label, children, onClick }) {
  return (
    <button type="button" className="ui-chip" role="switch" aria-checked={on} aria-label={label} onClick={onClick}>
      {children}
    </button>
  );
}

/** What a switch has to hold: how many words, and the letters of the longest (app.css, .ui-seg at large text).
 *  @param {any[]} labels @returns {any} */
export const segRoom = (labels) => ({ '--seg-n': labels.length, '--seg-letters': Math.max(...labels.map((l) => (typeof l === 'string' ? l.length : 9))), '--seg-step': labels.length % 2 ? '100%' : '50%' });
/** The same for the three ways to mark words. */
export const MARK_ROOM = segRoom(['Highlighter', 'Underline', 'Wavy']);

/**
 * One radio group of 2-4 items; arrows move and pick.
 * @param {{ label: string, options: Array<{ id: string, label: any }>, value: string, onChange: (id: string) => void, className?: string }} props
 */
export function Segmented({ label, options, value, onChange, className = '' }) {
  /** @param {any} e */
  const onKey = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[/** @type {'ArrowRight'} */ (e.key)];
    if (!step) return;
    e.preventDefault();
    const at = Math.max(0, options.findIndex((o) => o.id === value));
    const next = options[(at + step + options.length) % options.length];
    onChange(next.id);
    const btn = e.currentTarget.querySelector('[data-seg="' + next.id + '"]');
    if (btn) btn.focus();
  };
  return (
    <div className={cx('ui-seg', className)} style={segRoom(options.map((o) => o.label))} role="radiogroup" aria-label={label} onKeyDown={onKey}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" data-seg={o.id} className="ui-seg-item" aria-checked={o.id === value}
          tabIndex={o.id === value ? 0 : -1} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

/**
 * A tool that says what it is set to ("Newest first"); to a screen reader always "name: value".
 * @param {{ name: string, value: any, onClick: () => void }} props
 */
export function ValueTool({ name, value, onClick }) {
  return (
    <button type="button" className="ui-tool" onClick={onClick} aria-label={name + ': ' + value} aria-haspopup="dialog">
      <UiIcon name="down" />
      <span className="ui-tool-value">{value}</span>
    </button>
  );
}

/**
 * A title, ONE sentence on how it fills, ONE button that goes there.
 * @param {{ icon?: string, title: any, text?: any, action?: { label: string, onClick: () => void, icon?: string, kind?: 'primary' | 'secondary' } | null }} props
 */
export function EmptyState({ icon = 'info', title, text, action = null }) {
  return (
    <div className="ui-empty" role="status">
      <span className="ui-empty-icon" aria-hidden="true"><UiIcon name={icon} /></span>
      <h3 className="ui-empty-title">{title}</h3>
      {text ? <p className="ui-empty-text">{text}</p> : null}
      {action ? <UiButton kind={action.kind || 'primary'} icon={action.icon} onClick={action.onClick}>{action.label}</UiButton> : null}
    </div>
  );
}

/**
 * A card with an icon, a title, a line or two, its actions, and a cross only when it can be put away. tone 'danger'
 * (announced at once), 'warn', 'info'. `inline`: one action at the right of a one-line notice ("Retry").
 * @param {{ tone?: 'info' | 'warn' | 'danger', icon?: string, title: any, text?: any,
 * actions?: Array<{ label: string, onClick: () => void, kind?: 'primary' | 'secondary' | 'text', className?: string }>,
 * onDismiss?: () => void, inline?: boolean, className?: string }} props
 */
export function Notice({ tone = 'info', icon, title, text, actions = [], onDismiss, inline = false, className = '' }) {
  const glyph = icon || (tone === 'info' ? 'info' : 'data');
  const acts = (actions || []).filter(Boolean);
  const buttons = acts.map((a, i) => (
    <UiButton key={i} small kind={a.kind || (tone === 'danger' && i === 0 ? 'primary' : 'secondary')} onClick={a.onClick} className={a.className}>{a.label}</UiButton>
  ));
  return (
    <div className={cx('ui-notice', 'is-' + tone, inline && 'is-inline', className)} role={tone === 'danger' ? 'alert' : 'status'}>
      <span className="ui-row-lead" aria-hidden="true"><UiIcon name={glyph} /></span>
      <div className="ui-notice-text">
        <div className="ui-notice-title">{title}</div>
        {text ? <div className="ui-notice-body">{text}</div> : null}
        {!inline && buttons.length ? <div className="ui-notice-actions">{buttons}</div> : null}
      </div>
      {inline && buttons.length ? buttons : null}
      {onDismiss ? (
        <button type="button" className="ui-notice-x" onClick={onDismiss} aria-label="Dismiss" title="Dismiss">
          <UiIcon name="x" size="sm" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * The top of a contents page: the label, the name, one italic line, then what it plays or picks (`children`). It hands
 * its name to the bar (utility.heroTitle), where it shows once this has scrolled away.
 * @param {{ label: any, title: any, line?: any, children?: any }} props
 */
export function ContentsHero({ label, title, line, children }) {
  return (
    <header className="sty-hero">
      <div className="ui-eyebrow">{whole(label)}</div>
      <HeroTitle>{title}</HeroTitle>
      {line ? <p>{whole(line)}</p> : null}
      {children}
      <div className="ui-rule" aria-hidden="true"><i /></div>
    </header>
  );
}

/**
 * Under it: "Continue" or "Up next", the name and a line of facts. None where nothing has been read: the first row says
 * the same.
 * @param {{ step: string, title: any, meta?: any, onClick: () => void }} props
 */
export function NextCard({ step, title, meta, onClick }) {
  return (
    <button type="button" className="ui-card ui-row-press sty-next" onClick={onClick}>
      <span className="ui-row-text">
        <span className="ui-eyebrow">{step}</span>
        <span className="ui-row-title">{title}</span>
        {meta ? <span className="ui-row-meta">{whole(meta)}</span> : null}
      </span>
      <UiIcon name="chev" className="ui-row-chev" />
    </button>
  );
}

/**
 * The bar that stays at a page's foot (a plan's Save, what Downloads would load). It says how tall it is (--dock-foot), and a
 * toast stands on it. @param {{ className: string, children: any, [attribute: string]: any }} props
 */
export function FootBar({ className, children, ...rest }) {
  const ref = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  React.useLayoutEffect(() => {
    const el = ref.current, { style } = document.documentElement;
    if (!el || typeof ResizeObserver !== 'function') return undefined;
    const say = () => style.setProperty('--dock-foot', el.offsetHeight + 'px');
    say();
    const ro = new ResizeObserver(say);
    ro.observe(el, { box: 'border-box' });
    return () => { ro.disconnect(); style.removeProperty('--dock-foot'); };
  }, []);
  return <div ref={ref} className={className} {...rest}>{children}</div>;
}

/**
 * A heading that shrinks until its widest word fits whole, at large text. The scale is --hero-fit (app.css), 1 where it
 * fits; measured again when its box changes and once the fonts are there.
 * @param {{ children: any }} props
 */
export function HeroTitle({ children }) {
  const ref = React.useRef(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let fit = parseFloat(el.style.getPropertyValue('--hero-fit')) || 1, raf = 0, live = true;
    const run = () => {
      raf = 0;
      if (!live || !el.isConnected) return;
      const next = measureFitScale(el, fit);
      // under half a percent is rounding, and would creep
      if (next === fit || (next !== 1 && Math.abs(next - fit) < 0.005)) return;
      fit = next;
      if (next === 1) el.style.removeProperty('--hero-fit'); else el.style.setProperty('--hero-fit', String(next));
    };
    run();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (!raf) raf = requestAnimationFrame(run); }) : null;
    if (ro) ro.observe(el);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(run, () => {});
    return () => { live = false; if (ro) ro.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [children]);
  return <h1 ref={ref}>{children}</h1>;
}
