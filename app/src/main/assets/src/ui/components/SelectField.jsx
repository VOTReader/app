import { ListRow, UiButton, whole } from './UiParts.jsx';
import { useSettingsFind } from './settings-find.jsx';
import { SetRowText } from './SettingsRow.jsx';
import { UiIcon } from './UiIcon.jsx';
import { useAtPress } from './near.js';

/* A row that opens its choices. An option: { id, label, desc?, labelStyle? (a font's name in that font), meta? (small,
   at the right), group? (a heading above the first of its run) }. `valueStyle`: for the value in the closed row;
   `heard`: the row's name for a screen reader where its label stands twice on the page; `sheetNote`: one muted line
   under the options. */
export function SelectField({ title = '', label, desc, value, options, onChange, valueStyle = null, valueLabel = null,
  find = '', about = null, aboutTitle = '', aboutSub = null, sheetSub = null, sheetFoot = null, sheetTop = null, heard = null, sheetAs = null, sheetNote = '' }) {
  const [open, setOpen] = React.useState(false);
  // `about`, a page on the choice itself, opens from the sheet's foot, so the row is one thing to press.
  const [more, setMore] = React.useState(false);
  const fieldId = React.useId();
  const sheetId = `select-sheet-${fieldId}`;
  const descId = `select-desc-${fieldId}`;
  const selected = options.find((o) => o.id === value) || options[0];
  // valueLabel: the closed row may say more than the option's own label (U09.2: "WEB · NKJV until it downloads").
  const shown = valueLabel || selected.label;
  // WS2 settings (st-find): the row is found by its name, its line, its options' names and its synonyms.
  const f = useSettingsFind([label, desc || '', find, ...options.map((o) => (o.code || '') + ' ' + o.label)].join(' '));
  if (!f.show) return null;
  // `sheetAs`: a sheet built on SelectSheet that takes its props (Letter voice opens VoicePicker's one voice sheet).
  const Sheet = sheetAs || SelectSheet;

  // WS1 settings (U 8.7): name, its plain line always shown (no "i" to open), then the value and a chevron.
  return (
    <div className="settings-row" data-found={f.place ? '' : undefined}>
      <div className="settings-row-head">
        <SetRowText place={f.place} label={label} desc={desc} descId={descId} told />
        <button type="button" className={'settings-select-trigger' + (valueStyle && valueStyle.display === 'none' ? ' is-bare' : '')} aria-label={(heard || label) + ': ' + shown} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? sheetId : undefined}
          aria-describedby={desc ? descId : undefined} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
          <span className="settings-row-value" style={valueStyle}>{shown}</span>
          <UiIcon name="chev" className="ui-row-chev" />
        </button>
      </div>
      {about ? (
        <ActionSheet open={more} onClose={() => setMore(false)} title={aboutTitle} sub={aboutSub} className="ws2-more-sheet" cancelLabel="Close">
          <div className="ws2-more-page">{about}</div>
        </ActionSheet>
      ) : null}
      <Sheet id={sheetId} open={open} onClose={() => setOpen(false)} title={title || label}
        value={value} options={options} onChange={onChange} sub={sheetSub} top={sheetTop} note={sheetNote}>
        {about ? <button type="button" className="ui-link" aria-haspopup="dialog" onClick={() => { setOpen(false); setMore(true); }}>{'About ' + aboutTitle.replace(/^The /, 'the ')}</button> : sheetFoot}
      </Sheet>
    </div>
  );
}

/* SelectField's sheet by itself, for a picker opened from somewhere else. Picking calls onChange, then onClose.
   `portal`: into <body>, for callers inside the bar. `near`: on a computer it drops from what was pressed; false: in the middle. */
/** @param {{ id?: string, open: boolean, onClose: () => void, title: string, value: string, many?: string[], stays?: string[], back?: () => void,
     options: any[], onChange: (v: string) => void, portal?: boolean, near?: boolean, note?: string, sub?: any, top?: any, children?: any, className?: string }} props
   `many`: the options are checks, these are on, and a tap leaves the sheet open (TranslationSheet). `stays`: those of them that no tap takes out.
   `back`: what Back and Escape do instead of closing.
   `note`: one muted line under the options (listen.html au-voicepref: "Your pick is used wherever that reading exists.").
   `className`: added to the sheet (VoicePicker's voice-pick-sheet). */
export function SelectSheet({ id, open, onClose, title, value, options, onChange, many, stays, back, portal = false, near = true, note = '', sub = null, top = null, children = null, className = '' }) {
  const ownId = React.useId();
  const sheetId = id || `select-sheet-${ownId}`;
  const titleId = `select-sheet-title-${ownId}`;
  useModalRegistry({ id: sheetId, dismiss: back || onClose, active: open });
  const trapRef = useFocusTrap(open), role = many ? 'checkbox' : 'radio', hasTop = !!top;
  const by = useAtPress(trapRef, open && near) ? ' is-near' : '';
  // A long list opens at what is picked, unless that takes the buttons over the rows out of sight (large text: app.css
  // .trans-lists).
  React.useEffect(() => {
    const sheetEl = open ? /** @type {HTMLElement | null} */ (trapRef.current) : null, on = sheetEl && sheetEl.querySelector('[role="radio"][aria-checked="true"]');
    if (hasTop && document.documentElement.classList.contains('vot-large-text')) return;
    if (sheetEl && on && on.getBoundingClientRect().bottom > sheetEl.getBoundingClientRect().bottom) on.scrollIntoView({ block: 'center' });
  }, [open, trapRef, hasTop]);

  if (!open) return null;
  // One radio group: arrows, Home and End move, Enter or Space picks. Every option stays in the Tab order, as the focus
  // trap counts them all.
  /** @param {any} e */
  const moveFocus = (e) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[/** @type {'ArrowDown'} */ (e.key)];
    if (!step && e.key !== 'Home' && e.key !== 'End') return;
    const radios = Array.from(/** @type {HTMLElement} */ (e.currentTarget).querySelectorAll('[role]'));
    if (!radios.length) return;
    const at = radios.indexOf(/** @type {any} */ (document.activeElement));
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? radios.length - 1 : (Math.max(0, at) + step + radios.length) % radios.length;
    e.preventDefault();
    /** @type {HTMLElement} */ (radios[to]).focus();
  };
  const sheet = (
    <>
      <div className={'select-sheet-backdrop open' + by} aria-hidden="true" onClick={onClose} />
      <div id={sheetId} className={'select-sheet' + by + (className ? ' ' + className : '')} ref={trapRef} role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}>
        <SheetHandle onClose={onClose} />
        <div className="select-sheet-title" id={titleId}>{title}</div>
        {/* WS2 settings (st-quality, st-font): a plain line under the title, and one preview above the options. */}
        {sub ? <div className="ui-sheet-sub ws2-sheet-sub">{whole(sub)}</div> : null}
        {top}
        <div key={role} className="select-sheet-options" role={many ? 'group' : 'radiogroup'} aria-labelledby={titleId} onKeyDown={moveFocus}>
          {options.map((opt, i) => {
            const isSelected = !many && opt.id === value, on = many ? many.includes(opt.id) : isSelected;
            // A run of options may sit under a heading of its own (`group`, the Reading Font's "Easy to read").
            const heading = opt.group && (i === 0 || options[i - 1].group !== opt.group)
              ? <div className="select-sheet-group">{opt.group}</div> : null;
            return (
              <React.Fragment key={opt.id}>
              {heading}
              <button
                type="button"
                className={`select-sheet-option${isSelected ? " selected" : ""}${opt.code ? " has-code" : ""}${opt.lead ? " has-lead" : ""}`}
                role={role}
                aria-checked={on}
                aria-disabled={(many && stays && stays.includes(opt.id)) || undefined}
                onClick={() => { onChange(opt.id); if (!many) onClose(); }}
              >
                {/* r-trans (W2h): an option may lead with a short code ("NKJV") in its own column */}
                {opt.code ? <span className="select-sheet-option-code">{opt.code}</span> : null}
                <div className="select-sheet-option-main">
                  {opt.lead ? <span className="ws2-opt-lead" aria-hidden="true">{opt.lead}</span> : null}
                  <span className="select-sheet-option-label" style={opt.labelStyle}>{opt.label}</span>
                  {opt.meta ? <span className="select-sheet-option-meta">{opt.meta}</span> : null}
                  {many ? <span className={'ui-row-mark is-tick' + (on ? '' : ' is-off')} aria-hidden="true">{on ? <UiIcon name="check" /> : null}</span>
                    : isSelected ? <span className="select-sheet-option-check" aria-hidden="true" /> : null}
                </div>
                {opt.desc ? <div className="select-sheet-option-desc">{opt.desc}</div> : null}
              </button>
              </React.Fragment>
            );
          })}
        </div>
        {note ? <p className="select-sheet-note">{note}</p> : null}
        {children ? <div className="ws2-sheet-foot">{children}</div> : null}
      </div>
    </>
  );
  return portal ? ReactDOM.createPortal(sheet, document.body) : sheet;
}

/* A title, worded actions, and Cancel. An action with a second step closes this sheet and opens its own.
   a menu `actions`: rows of icon and words, a value at the right, `danger` for destroying. Picking calls onSelect, then
   onClose (unless keepOpen).
   a question `confirm: { label, onConfirm, danger, disabled }` draws [Cancel] [label], `children` is the body.
   onConfirm returning false keeps it open. `alt: { label, onClick }` in Cancel's place; `only` drops Cancel.
   `sub`: one muted line under the title; `lead`: a small picture beside them. Nothing stands over a title.
   `near`, as SelectSheet's: a menu, unless it says no. */
/** @param {{ id?: string, open: boolean, onClose: () => void, title: any, sub?: any, lead?: any,
     actions?: Array<{ id: string, label: any, sub?: any, icon?: string, lead?: any, value?: any, danger?: boolean, onSelect: () => void, keepOpen?: boolean }>,
     confirm?: { label: string, onConfirm: () => (void | boolean), danger?: boolean, disabled?: boolean,
       alt?: { label: string, onClick: () => (void | boolean) } | null, only?: boolean, stacked?: boolean } | null, cancelLabel?: string, onCancel?: () => void,
     children?: any, portal?: boolean, near?: boolean, className?: string }} props */
export function ActionSheet({ id, open, onClose, title, sub, lead = null, actions = [], confirm = null, cancelLabel = 'Cancel', onCancel, children, portal = false, near = actions.length > 0 && !confirm, className = '' }) {
  const ownId = React.useId();
  const sheetId = id || `action-sheet-${ownId}`;
  const titleId = `action-sheet-title-${ownId}`;
  const subId = `action-sheet-sub-${ownId}`;
  const bodyId = `action-sheet-body-${ownId}`;
  useModalRegistry({ id: sheetId, dismiss: onClose, active: open });
  const trapRef = useFocusTrap(open);
  const by = useAtPress(trapRef, open && near) ? ' is-near' : '';
  if (!open) return null;
  /* The title is the question, so the focus lands there (a field with autoFocus keeps it): Enter alone answers nothing. */
  const ask = confirm ? { tabIndex: -1, 'data-autofocus': '' } : {};
  const go = () => { if (confirm && confirm.onConfirm() !== false) onClose(); };
  /* Enter in a one-line name field (the phone keyboard's ✓) is the sheet's button; never a button that deletes. */
  const enterConfirms = (/** @type {any} */ e) => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.nativeEvent.isComposing || !confirm || confirm.danger || confirm.disabled) return;
    if (!(e.target instanceof HTMLInputElement) || e.target.type !== 'text') return;
    e.preventDefault();
    go();
  };
  const sheet = (
    <>
      <div className={'select-sheet-backdrop open' + by} aria-hidden="true" onClick={onClose} />
      <div id={sheetId} className={'select-sheet ui-sheet' + by + (confirm ? ' has-foot' : '') + (className ? ' ' + className : '')} ref={trapRef} role="dialog" aria-modal="true"
        aria-labelledby={titleId} aria-describedby={sub ? subId : confirm && typeof children === 'string' ? bodyId : undefined} onClick={(e) => e.stopPropagation()}>
        <SheetHandle onClose={onClose} />
        {/* `lead`: a small picture beside the title (the song menu's cover, listen.html au-songmenu) */}
        {lead ? (
          <div className="ui-sheet-head has-lead">
            {lead}
            <div className="ui-sheet-head-text">
              <h2 className="ui-sheet-title" id={titleId} {...ask}>{title}</h2>
              {sub ? <div className="ui-sheet-sub" id={subId}>{whole(sub)}</div> : null}
            </div>
          </div>
        ) : (
          <div className="ui-sheet-head">
            <h2 className="ui-sheet-title" id={titleId} {...ask}>{title}</h2>
            {sub ? <div className="ui-sheet-sub" id={subId}>{whole(sub)}</div> : null}
          </div>
        )}
        {children != null ? <div className={'ui-sheet-body' + (typeof children === 'string' ? ' is-words' : '')} id={bodyId} onKeyDown={enterConfirms}>{children}</div> : null}
        {actions.length ? (
          <div className="ui-sheet-actions" role="group" aria-labelledby={titleId}>
            {actions.map((a) => (
              <ListRow key={a.id} icon={a.icon} lead={a.lead} noLead={!a.icon && !a.lead} one={!a.sub} title={a.label} meta={a.sub} value={a.value} chevron={a.value != null ? true : false}
                className={'ui-sheet-action' + (a.danger ? ' is-danger' : '')}
                onClick={() => { a.onSelect(); if (!a.keepOpen) onClose(); }} />
            ))}
          </div>
        ) : null}
        {confirm ? (
          <div className={'ui-sheet-foot' + (confirm.stacked ? ' is-stacked' : '')}>
            {/* alt: a second choice in Cancel's place; only: the one button; stacked: one above the other, full width */}
            {confirm.alt ? <UiButton onClick={() => { if (/** @type {any} */ (confirm.alt).onClick() !== false) onClose(); }}>{confirm.alt.label}</UiButton>
              : confirm.only ? null : <UiButton onClick={() => { if (onCancel) onCancel(); onClose(); }}>{cancelLabel}</UiButton>}
            <UiButton kind="primary" danger={!!confirm.danger} disabled={!!confirm.disabled}
              onClick={go}>{confirm.label}</UiButton>
          </div>
        ) : null}
      </div>
    </>
  );
  return portal ? ReactDOM.createPortal(sheet, document.body) : sheet;
}
