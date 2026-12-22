/* ═══════════════════════════════════════════════════════════════════════
   UiParts — the app's shared parts. Cluster D (bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   THE LOOK (12-22; the kept Home mockup): black and gold, or parchment, slate
   and bronze; Source Serif for everything around the text; thin line icons;
   cards in a gold hairline; ONE filled button on a screen. Every screen is
   built from these, so it inherits the look; the CSS is the "SHARED PARTS"
   block in app.css, on the tokens under THE LOOK. No raw color, no new radius,
   no box inside a card.

     the page   DoorCard in a .ui-doors column (opens a place) · LeadCard (a door
                that plays: Continue listening) · SectionLabel · ListGroup + ListRow
     to press   UiButton (primary = the filled one; secondary = outline;
                text) · Chip · Segmented · Switch · Stepper · ValueTool
     a contents page (Volumes, a volume, the Bible, a book, Studies, a study): ContentsHero, then NextCard (where the
                reader is in it), then its lists
     to say     EmptyState · Notice
     elsewhere  the bars: RootNav.jsx (a root's, utilityNav for an inner page,
                BarAction, BarTextAction) · sheets: SelectField.jsx (SelectSheet,
                ActionSheet) · icons: UiIcon.jsx · toasts: utils/toast.js

   A prop enforces a rule where it can: a row takes ONE mark and ONE menu, an
   empty state ONE action, a tool always says its value. The words are the
   caller's: these parts add none of their own.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from './UiIcon.jsx';
import { measureFitScale } from '../../utils/fit-words.js';

const cx = (...parts) => parts.filter(Boolean).join(' ');

/** A range ("Genesis 17-20") never breaks at its hyphen: "17-" at a line's end reads as unfinished. @param {any} text */
export const whole = (text) => (typeof text !== 'string' || !/\d-\d/.test(text) ? text
  : text.split(/(\S*\d-\d\S*)/).map((s, i) => (i % 2 ? <span key={i} className="ui-nowrap">{s}</span> : s)));

/**
 * The lead card: the screen's one warm card and its one filled button ("Continue reading"). `facts` is one line under
 * the name, `aside` its right end ("4 min left"); `pct` 0-100 draws how far (`progress`, a node, draws it instead: Listen's
 * moves by the second). `action.icon` leads the words (Play) where the arrow would end them. `open`: the words above the
 * button open something of their own (the player), with a chevron. `second`: one outlined button beside the filled one.
 * @param {{ label: any, name: any, facts?: any, aside?: any, pct?: number | null, progress?: any,
 *   action: { label: any, onClick: () => void, ariaLabel?: string, busy?: boolean, icon?: string },
 *   second?: { label: any, icon: string, onClick: () => void, ariaLabel?: string } | null, open?: { onClick: () => void, ariaLabel: string } | null,
 *   className?: string, id?: string, told?: boolean }} props  `told`: a screen reader hears the card as the eye takes it,
 *   the label as its heading and one button that says the rest ("Continue: Grafted In, Volume Three, Letter 27, 4 min
 *   left"), not each line on its own and then all of them again. Its words are strings, then.
 */
export function LeadCard({ label, name, facts, aside, pct = null, progress = null, action, second = null, open = null, className = '', id, told = false }) {
  const uid = React.useId();
  const nameId = (id || uid) + '-name';
  const Label = told ? 'h2' : 'span', Name = told ? 'p' : 'h2';
  const words = (
    <>
      <Label className="ui-eyebrow">{label}</Label>
      <Name className="ui-lead-name" id={nameId} aria-hidden={told || undefined}>{whole(name)}</Name>
      {facts || aside ? <p className="ui-lead-facts" aria-hidden={told || undefined}>{facts ? <span>{whole(facts)}</span> : null}{aside ? <span>{aside}</span> : null}</p> : null}
    </>
  );
  const says = told ? action.label + ': ' + [name, facts, aside || (pct != null ? Math.round(pct) + '% read' : '')].filter(Boolean).join(', ').split(' · ').join(', ') : action.ariaLabel;
  return (
    <section className={cx('ui-card', 'is-lead', 'ui-lead', open && 'is-open', className)} aria-labelledby={told ? undefined : nameId}>
      {words}
      {open ? <button type="button" className="ui-lead-open" onClick={open.onClick} aria-label={open.ariaLabel}><UiIcon name="chev" /></button> : null}
      {progress}
      {pct != null ? <span className="ui-progress" role="img" aria-label={Math.round(pct) + '% read'} aria-hidden={told || undefined}><span style={{ width: Math.max(0, Math.min(100, pct)) + '%' }} /></span> : null}
      <div className="ui-lead-acts">
        <button type="button" className={cx('ui-btn', 'is-primary', !action.icon && 'is-go')} onClick={action.onClick} aria-label={says} aria-busy={action.busy || undefined}>
          {action.icon ? <UiIcon name={action.icon} filled /> : null}{action.label}{action.icon ? null : <UiIcon name="go" />}
        </button>
        {second ? <button type="button" className="ui-btn" onClick={second.onClick} aria-label={second.ariaLabel}><UiIcon name={second.icon} />{second.label}</button> : null}
      </div>
      <button type="button" className="ui-lead-open" onClick={open.onClick} aria-label={open.label} />
      {[second, action].map((b) => (b ? (
        <button key={b.icon === 'shuffle' ? 's' : 'p'} type="button" className="ui-row-lead is-play ui-lead-act" onClick={b.onClick} aria-label={b.label} aria-busy={/** @type {any} */ (b).busy || undefined}>
          <UiIcon name={b.icon} filled={b.icon !== 'shuffle'} />
        </button>
      ) : null))}
    </section>
  );
}

/**
 * A door: a card that opens a place. `icon` a UiIcon name (a place's own: letters, bible, answers ...), `label` the small
 * letterspaced line, `name`, and `line`, one italic line. Without label and line it is the slim one (Scripture Web).
 * Anything else (data-*, pointer handlers, a ref through `btnRef`) lands on the button.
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

/** The switch, alone (ListRow's `switchOn` draws the same one in a row). @param {{ on: boolean, label: string, onChange: (on: boolean) => void, disabled?: boolean }} props */
export function Switch({ on, label, onChange, disabled = false }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} className="ui-switch-btn" onClick={() => onChange(!on)}>
      <span className={cx('ui-switch', on && 'is-on')} aria-hidden="true" />
    </button>
  );
}

/**
 * The stepper: less, the value, more. `value` is what it reads ("15 min"); a button at its end is disabled, never gone.
 * @param {{ label: string, value: any, onLess: () => void, onMore: () => void, lessDisabled?: boolean, moreDisabled?: boolean, lessLabel?: string, moreLabel?: string }} props
 */
export function Stepper({ label, value, onLess, onMore, lessDisabled = false, moreDisabled = false, lessLabel, moreLabel }) {
  return (
    <span className="ui-stepper" role="group" aria-label={label}>
      <button type="button" onClick={onLess} disabled={lessDisabled} aria-label={lessLabel || 'Less: ' + label}><UiIcon name="minus" size="sm" /></button>
      <span className="ui-stepper-value" aria-live="polite">{value}</span>
      <button type="button" onClick={onMore} disabled={moreDisabled} aria-label={moreLabel || 'More: ' + label}><UiIcon name="plus" size="sm" /></button>
    </span>
  );
}

/** The 12 px gold section label, with an optional aside: a muted count, or a gold link when `onAside` is given.
 * `asideLabel` names the link when several on a screen read the same ("See all" -> "See all liked songs");
 * `asideLive` announces a count that changes as the reader types (a Find box's results).
 * @param {{ children: any, aside?: any, onAside?: () => void, asideLabel?: string, asideLive?: boolean, id?: string }} props */
export function SectionLabel({ children, aside, onAside, asideLabel, asideLive = false, id }) {
  if (aside == null) return <h2 className="ui-label" id={id}>{children}</h2>;
  return (
    <div className="ui-label-row">
      <h2 className="ui-label" id={id}>{children}</h2>
      {onAside ? <button type="button" className="ui-link" onClick={onAside} aria-label={asideLabel}>{aside}</button> : <span className="ui-label-aside" aria-live={asideLive ? 'polite' : undefined}>{aside}</span>}
    </div>
  );
}

/** One surface card holding rows, with its section label above. `inset`: a group inside a card or sheet. `numbers`: the
 * highest `num` its rows wear, which sets how wide the number column is.
 * @param {{ label?: any, aside?: any, onAside?: () => void, asideLabel?: string, inset?: boolean, children: any, className?: string, ariaLabel?: string, numbers?: number }} props */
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
 * A list row: leading thing, title, one meta line, at most one state mark, one menu.
 *   icon     a UiIcon name, a thin gold line icon; or `lead` (any node: a cover, a play button) in its place
 *   value    a short value at the right ("2", "NKJV"); `valueNone` greys it ("None yet")
 *   mark     ONE state: { label, icon? } ("On this phone"), or { tick: true, label } (a round tick, named by label)
 *   menu     ONE menu: { label, onClick }; with a menu the row's own tap is a separate button beside it
 *   onClick  the row opens something: it is a button, with a chevron unless `chevron={false}` or it has a menu
 *   one      a one-line row (54 px); `noLead` drops the leading slot (the hairline then starts at the padding)
 *   switchOn a switch row (true / false): the row is one button, role="switch", the switch drawn where the chevron goes
 *   star     the row's one button besides its menu (rule 12): { on, label, onClick }, a Save star (listen.html au-coll)
 *   remove   a visible × in the menu's place (Recently played, au-root): { label, onClick }
 *   over     a small line above the title ("From the letter" over the letter's name, au-song)
 *   num      its place in a contents list, in gold down the left edge ('' holds the column for a row without one); numLabel
 *            says what is counted to a screen reader ("Letter"). Its ListGroup takes `numbers`, the highest one.
 * @param {{ icon?: string, lead?: any, over?: any, title: any, meta?: any, value?: any, valueNone?: boolean,
 *   mark?: { label: string, icon?: string, tick?: boolean } | null, menu?: { label: string, onClick: () => void } | null,
 *   star?: { on: boolean, label: string, onClick: () => void } | null, remove?: { label: string, onClick: () => void } | null, switchOn?: boolean,
 *   onClick?: () => void, chevron?: boolean, one?: boolean, noLead?: boolean, ariaLabel?: string, className?: string,
 *   current?: boolean, expanded?: boolean, num?: any, numLabel?: string }} props  (expanded: the row shows or hides a list under it, aria-expanded)
 */
export function ListRow({ icon, lead, over, title, meta, value, valueNone = false, mark = null, menu = null, star = null, remove = null, switchOn, onClick, chevron,
  one = false, noLead = false, ariaLabel, className = '', current = false, expanded = undefined, num, numLabel = '' }) {
  const leading = noLead ? null : (lead || (icon ? <span className="ui-row-lead" aria-hidden="true"><UiIcon name={icon} /></span> : null));
  const showChev = chevron === undefined ? !!onClick && !menu && !remove : chevron;
  // Fix list 28: a Play lead is a button of its own, so with a tappable row it sits beside the row's button, never in it.
  const split = !!onClick && !!lead && !noLead && /** @type {any} */ (lead).type === RowPlay;
  const body = (
    <>
      {split ? null : leading}
      <span className={cx('ui-row-text', num !== undefined && 'has-num')}>
        {num !== undefined && num !== '' ? <span className="ui-row-num">{numLabel ? <span className="sr-only">{numLabel} </span> : null}{num}</span> : null}
        {over ? <span className="ui-row-over">{over}</span> : null}
        <span className="ui-row-title">{title}</span>
        {meta ? <span className="ui-row-meta">{meta}</span> : null}
      </span>
      {value != null && value !== '' ? <span className={cx('ui-row-value', valueNone && 'is-none', /^\d{1,3}$/.test(String(value)) && 'is-count')}>{value}</span> : null}
      {mark ? (
        mark.tick
          ? <span className="ui-row-mark is-tick" role="img" aria-label={mark.label}><UiIcon name="check" size="sm" /></span>
          : <span className="ui-row-mark">{mark.icon ? <UiIcon name={mark.icon} size="sm" /> : null}{mark.label}</span>
      ) : null}
      {/* intuit-fix #64: a row that opens a list under itself wears ⌄ (turned up while open); › is "goes to a page" */}
      {showChev ? (expanded === undefined ? <UiIcon name="chev" className="ui-row-chev" /> : <UiIcon name="down" className={cx('ui-row-chev', 'is-expander', expanded && 'is-open')} />) : null}
    </>
  );
  const rowCls = cx('ui-row', one && 'is-one', (noLead || !leading) && 'no-lead', split && 'is-split', className);
  const aria = current ? 'true' : undefined;
  if (menu || star || remove) {
    return (
      <div className={rowCls}>
        {split ? leading : null}
        {onClick
          ? <button type="button" className="ui-row-main" onClick={onClick} aria-label={ariaLabel} aria-current={aria}>{body}</button>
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
      <button type="button" role="switch" aria-checked={!!switchOn} className={cx(rowCls, 'ui-row-press', 'is-switch')} onClick={onClick} aria-label={ariaLabel}>
        {leading}
        <span className="ui-row-text"><span className="ui-row-title">{title}</span>{meta ? <span className="ui-row-meta">{meta}</span> : null}</span>
        <span className={cx('ui-switch', switchOn && 'is-on')} aria-hidden="true" />
      </button>
    );
  }
  if (split) {
    return (
      <div className={rowCls}>
        {leading}
        <button type="button" className="ui-row-main" onClick={onClick} aria-label={ariaLabel} aria-current={aria} aria-expanded={expanded}>{body}</button>
      </div>
    );
  }
  if (onClick) {
    return <button type="button" className={cx(rowCls, 'ui-row-press')} onClick={onClick} aria-label={ariaLabel} aria-current={aria} aria-expanded={expanded}>{body}</button>;
  }
  return <div className={rowCls} aria-current={aria}>{body}</div>;
}

/**
 * A row that goes somewhere, its name wrapping rather than cut: in the app (`onClick`, a chevron) or out to a web page
 * (`href`, the out arrow, opened in the browser). Which one follows the real target, never the label.
 * @param {{ icon?: string, title: any, meta?: any, href?: string, onClick?: () => void, className?: string }} props
 */
export function ListLink({ icon, title, meta, href, onClick, className = '' }) {
  const out = !onClick;
  const cls = cx('ui-row', 'ui-row-press', 'is-link', !icon && 'no-lead', className);
  const body = (
    <>
      {icon ? <span className="ui-row-lead" aria-hidden="true"><UiIcon name={icon} /></span> : null}
      <span className="ui-row-text">
        <span className="ui-row-title">{title}</span>
        {meta ? <span className="ui-row-meta">{meta}</span> : null}
      </span>
      <UiIcon name={out ? 'out' : 'chev'} className="ui-row-chev" />
    </>
  );
  if (out) return <a className={cls} href={href} target="_blank" rel="noopener noreferrer">{body}</a>;
  return <button type="button" className={cls} onClick={onClick}>{body}</button>;
}

/** A row's round play button, for `lead` (it is the row's one button besides its menu).
 * @param {{ label: string, onClick: () => void, playing?: boolean }} props */
export function RowPlay({ label, onClick, playing = false }) {
  return (
    <button type="button" className={cx('ui-row-lead is-play', playing && 'is-playing')} onClick={(e) => { e.stopPropagation(); onClick(); }} aria-label={label}>
      <UiIcon name={playing ? 'pause' : 'play'} filled />
    </button>
  );
}

/**
 * The three buttons. kind: 'primary' (filled, ONE a screen), 'secondary' (the outline), 'text' (gold words, no box).
 * `small` is 40 px; `danger` only for destroying something; words, never a cross and a tick.
 * @param {{ kind?: 'primary' | 'secondary' | 'text', small?: boolean, danger?: boolean, wide?: boolean, icon?: string,
 *   children: any, onClick?: () => void, disabled?: boolean, type?: 'button' | 'submit', ariaLabel?: string, className?: string }} props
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

/** A chip: a 38 px outline; `on` is the selected (soft gold) state, announced as a switch's On or Off (lw-check-7: TalkBack
 *  says an aria-pressed button's state on no focus, "Green, Switch" either way).
 * @param {{ on?: boolean, icon?: string, label?: string, children: any, onClick: () => void }} props */
export function Chip({ on = false, icon, label, children, onClick }) {
  return (
    <button type="button" className="ui-chip" role="switch" aria-checked={on} aria-label={label} onClick={onClick}>
      {icon ? <UiIcon name={icon} size="sm" /> : null}{children}
    </button>
  );
}

/** The segmented control: one radio group, 2-4 items, sentence case. Arrows move and pick.
 * @param {{ label: string, options: Array<{ id: string, label: any }>, value: string, onChange: (id: string) => void, className?: string }} props */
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
    <div className={cx('ui-seg', className)} role="radiogroup" aria-label={label} onKeyDown={onKey}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" data-seg={o.id} className="ui-seg-item" aria-checked={o.id === value}
          tabIndex={o.id === value ? 0 : -1} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

/**
 * A tool that says what it is set to (rule 14): "Speed 1×", "Sleep Off", "Up next 8 left", "Newest first".
 * variant 'tile' (icon over name over value; in a .ui-tools row of up to four), 'chip' (one pill), 'link' (the value
 * alone in gold with a down chevron, for a sort above a list). It is always named "name: value" for a screen reader.
 * @param {{ icon?: string, name: string, value: any, onClick: () => void, on?: boolean, variant?: 'tile' | 'chip' | 'link' }} props
 */
export function ValueTool({ icon, name, value, onClick, on, variant = 'tile' }) {
  const cls = cx('ui-tool', variant === 'chip' && 'is-chip', variant === 'link' && 'is-link', on && 'is-on');
  return (
    <button type="button" className={cls} onClick={onClick} aria-label={name + ': ' + value} aria-haspopup="dialog">
      {variant === 'link' ? <UiIcon name="down" /> : (icon ? <UiIcon name={icon} /> : null)}
      <span className="ui-tool-name">{name}</span>
      <span className="ui-tool-value">{value}</span>
    </button>
  );
}

/** A row of up to four value tools. @param {{ children: any, label?: string }} props */
export function ToolRow({ children, label }) {
  return <div className="ui-tools" role="group" aria-label={label}>{children}</div>;
}

/**
 * The empty state (rule 15): a title, ONE sentence on how it fills, ONE button that goes there.
 * @param {{ icon?: string, title: any, text: any, action?: { label: string, onClick: () => void, icon?: string, kind?: 'primary' | 'secondary' } | null }} props
 */
export function EmptyState({ icon = 'info', title, text, action = null }) {
  return (
    <div className="ui-empty" role="status">
      <span className="ui-empty-icon" aria-hidden="true"><UiIcon name={icon} /></span>
      <h3 className="ui-empty-title">{title}</h3>
      <p className="ui-empty-text">{text}</p>
      {action ? <UiButton kind={action.kind || 'primary'} icon={action.icon} onClick={action.onClick}>{action.label}</UiButton> : null}
    </div>
  );
}

/**
 * The one notice style (mock/v2 settings.html, screen sy-notices): a surface card with an icon chip, a title and one or
 * two lines, its actions under them, and a dismiss cross only when it can be put away. tone 'danger' (a save failed:
 * a red edge, announced at once), 'warn' (running low: amber edge), 'info' (plain). `inline` puts one action at the right
 * of a one-line notice ("Retry").
 * @param {{ tone?: 'info' | 'warn' | 'danger', icon?: string, title: any, text?: any,
 *   actions?: Array<{ label: string, onClick: () => void, kind?: 'primary' | 'secondary' | 'text', className?: string }>,
 *   onDismiss?: () => void, dismissLabel?: string, inline?: boolean, className?: string }} props
 */
export function Notice({ tone = 'info', icon, title, text, actions = [], onDismiss, dismissLabel = 'Dismiss', inline = false, className = '' }) {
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
        <button type="button" className="ui-notice-x" onClick={onDismiss} aria-label={dismissLabel} title={dismissLabel}>
          <UiIcon name="x" size="sm" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * The top of a contents page, one for all of them: the small gold label, the name, one italic line, then whatever the page
 * plays or picks (`children`: Listen, Play all, the translation), closed by Home's rule. Home's light stands behind it.
 * The page hands its name to the bar too (utility.heroTitle), where it fades in once this one has scrolled away.
 * @param {{ label: any, title: any, line?: any, children?: any }} props
 */
export function ContentsHero({ label, title, line, children }) {
  return (
    <header className="sty-hero">
      <div className="ui-eyebrow">{label}</div>
      <HeroTitle>{title}</HeroTitle>
      {line ? <p>{line}</p> : null}
      {children}
      <div className="ui-rule" aria-hidden="true"><i /></div>
    </header>
  );
}

/**
 * Where the reader is in this place, under a contents page's hero: "Continue" (left open) or "Up next", the name and one
 * line of facts. A page nothing has been read in shows none: its first row says the same.
 * @param {{ step: string, title: any, meta?: any, onClick: () => void }} props
 */
export function NextCard({ step, title, meta, onClick }) {
  return (
    <button type="button" className="ui-card ui-row-press sty-next" onClick={onClick}>
      <span className="ui-row-text">
        <span className="ui-eyebrow">{step}</span>
        <span className="ui-row-title">{title}</span>
        {meta ? <span className="ui-row-meta">{meta}</span> : null}
      </span>
      <UiIcon name="chev" className="ui-row-chev" />
    </button>
  );
}

/**
 * A contents page's hero heading (.sty-hero h1) that shrinks to fit its widest word, whole (lw-ui-15): at 300 % in
 * Android's serif 'Volumes' and 'Matthew' were wider than a 411 px phone and broke mid-word. The scale lands in
 * --hero-fit (app.css multiplies --ts-display by it) and is 1 wherever the word fits, so 100 % is untouched. It is
 * measured again when the heading's box changes size (a text-size or width change) and once the fonts are ready.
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
      // a step under half a percent is glyph rounding, not a change: skipping it keeps a resize from creeping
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
