/* ═══════════════════════════════════════════════════════════════════════
   SettingsRow — Cluster D (esbuild bundle-d.js)
   The settings row kit: every row on the Settings screen is built from these parts (vot-ui 11-15; DataRow,
   DataNavRow and RadioRows lived in SettingsScreen.jsx and each drew the name block by hand).
   ═══════════════════════════════════════════════════════════════════════ */

import { useSettingsFind } from './settings-find.jsx';
import { UiIcon } from './UiIcon.jsx';

/* The name block every settings row shares: its place while finding ("Reading · The page"), its name, its line.
   children: anything that belongs under the line inside the block (a More button, a live status line).
   told: the row's one control says the name and the line itself, so a screen reader meets the row once, not three times. */
export function SetRowText({ place = null, label, labelId = undefined, desc = null, descId = undefined, told = undefined, children = null }) {
  return (
    <span className="settings-row-text">
      {place ? <span className="ws2-place">{place}</span> : null}
      <span className="settings-row-label" id={labelId} aria-hidden={told}>{label}</span>
      {desc ? <span className="settings-row-desc" id={descId} aria-hidden={told}>{desc}</span> : null}
      {children}
    </span>
  );
}

/* WS1 settings (U 8.7, 2026-11-11): a settings row is its name, its plain line, and the control. The line is
   always shown (no "i" button to open it) and describes the switch. The whole row is the switch: a tap on its words
   turns it, so nobody has to hit 44 px (access, 12-23).
   WS2 settings (st-find): while the Settings find holds words, a row whose name, line and `find` words do not
   match draws nothing, and one that does draws its place ("Reading · The page") above its name. */
export function SettingsRow({ label, desc = null, checked, onToggle, find = '' }) {
  const descId = `settings-desc-${React.useId()}`;
  const f = useSettingsFind(label + ' ' + (typeof desc === 'string' ? desc : '') + ' ' + find);
  if (!f.show) return null;
  return (
    <div className="settings-row" data-found={f.place ? '' : undefined}>
      <label className="settings-row-head">
        <SetRowText place={f.place} label={label} desc={desc} descId={descId} told />
        <Toggle label={label} on={checked} descId={desc ? descId : undefined} onChange={onToggle} />
      </label>
    </div>
  );
}

/* The switch itself; its row is the <label> around it. aria-label names it (its words are aria-hidden: `told`);
   role="switch" + aria-checked say on or off. The native checkbox stays underneath: app.css draws the track off
   input:checked, and the focus ring lands on the track (input:focus-visible ~ .settings-toggle-track). */
export function Toggle({ label, on, descId = undefined, onChange }) {
  return (
    <span className="settings-toggle">
      <input type="checkbox" role="switch" checked={on} aria-checked={!!on} aria-label={label} aria-describedby={descId} onChange={onChange} />
      <span className="settings-toggle-track" />
      <span className="settings-toggle-thumb" />
    </span>
  );
}

/* WS2 settings (st-read2, st-listen): a row that opens somewhere else: name, line, its value, a chevron. The whole
   row is the one button. With an icon (WS3 st-data, st-prog: Restore, Check a backup, See your progress) it leads
   with the icon chip and the button carries the row's name. */
export function SettingsNavRow({ label, desc = null, value = null, onClick, find = '', icon = null, disabled = false }) {
  const f = useSettingsFind(label + ' ' + (desc || '') + ' ' + find);
  if (!f.show) return null;
  return (
    <div className="settings-row" data-found={f.place ? '' : undefined}>
      <button type="button" className={'settings-row-head ws2-nav' + (icon ? ' ws3-nav' : '')} aria-label={icon ? label : undefined}
        disabled={icon ? disabled : undefined} onClick={onClick}>
        {icon ? <span className="ws2-opt-lead" aria-hidden="true"><UiIcon name={icon} size="sm" /></span> : null}
        <SetRowText place={f.place} label={label} desc={desc} />
        {value ? <span className="settings-row-value">{value}</span> : null}
        <UiIcon name="chev" className="ui-row-chev" />
      </button>
    </div>
  );
}

/* WS2 settings (st-listen Skip length, st-auto Wait before going on): name, line, then − value + . */
export function SettingsStepRow({ label, desc = null, value, onLess, onMore, lessDisabled = false, moreDisabled = false, lessLabel, moreLabel, find = '', children = null }) {
  const f = useSettingsFind(label + ' ' + (desc || '') + ' ' + find);
  if (!f.show) return null;
  return (
    <div className="settings-row" data-found={f.place ? '' : undefined}>
      <div className="settings-row-head">
        <SetRowText place={f.place} label={label} desc={desc} />
        <span className="ui-stepper">
          <button type="button" aria-label={lessLabel} disabled={lessDisabled} onClick={onLess}><UiIcon name="minus" size="sm" /></button>
          {children || <span className="ui-stepper-value" aria-live="polite">{value}</span>}
          <button type="button" aria-label={moreLabel} disabled={moreDisabled} onClick={onMore}><UiIcon name="plus" size="sm" /></button>
        </span>
      </div>
    </div>
  );
}

/* WS3 settings (st-data): a row that states something: name, line, and a value or a pill (Protected) at the end;
   children are its own controls. */
export function DataRow({ label, desc = null, value = null, pill = false, children = null, className = '', find = '' }) {
  const f = useSettingsFind(label + ' ' + (typeof desc === 'string' ? desc : '') + ' ' + find);
  if (!f.show) return null;
  return (
    <div className={'settings-row ws3-data-row' + (className ? ' ' + className : '')} data-found={f.place ? '' : undefined}>
      <div className="settings-row-head">
        <SetRowText place={f.place} label={label} desc={desc} />
        {value != null && value !== '' ? <span className={pill ? 'ws3-pill' : 'settings-row-value'}>{value}</span> : null}
        {children}
      </div>
    </div>
  );
}

/** WS2 settings (st-share): a short choice drawn as rows with a radio each, right on the screen (no sheet). */
export function RadioRows({ label, value, options, onChange, find = '' }) {
  const f = useSettingsFind(label + ' ' + find + ' ' + options.map((/** @type {any} */ o) => o.label + ' ' + o.desc).join(' '));
  if (!f.show) return null;
  return (
    <div role="radiogroup" aria-label={label} className="ws2-radios" data-found={f.place ? '' : undefined}>
      {f.place ? <span className="ws2-place ws2-place-pad">{f.place}</span> : null}
      {options.map((/** @type {any} */ o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className="settings-row ws2-radio" onClick={() => onChange(o.id)}>
          <SetRowText label={o.label} desc={o.desc} />
          <span className={'ws2-radio-dot' + (value === o.id ? ' is-on' : '')} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
