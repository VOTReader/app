/* What every row of Settings is built from. */

import { useSettingsFind } from './settings-find.jsx';
import { UiIcon } from './UiIcon.jsx';

/* The name block: its place while finding ("Reading · The page"), its name, its line. children: what belongs under the
   line. told: the control says name and line itself, so a screen reader meets the row once. */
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

/* Name, line and switch; the whole row is the switch. While finding, a row whose name, line and `find` words don't
   match draws nothing. */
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

/* The switch; its row is the <label> around it, and aria-label names it, as the words are aria-hidden. The native
   checkbox stays under it: app.css draws the track and the focus ring by it. */
export function Toggle({ label, on, descId = undefined, onChange }) {
  return (
    <span className="settings-toggle">
      <input type="checkbox" role="switch" checked={on} aria-checked={!!on} aria-label={label} aria-describedby={descId} onChange={onChange} />
      <span className="settings-toggle-track" />
      <span className="settings-toggle-thumb" />
    </span>
  );
}

/* A row that opens something else: name, line, value, chevron, all one button; with an icon it leads with that. */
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
export function SettingsStepRow({ label, value, onLess, onMore, lessDisabled = false, moreDisabled = false, lessLabel, moreLabel, find = '' }) {
  const f = useSettingsFind(label + ' ' + find);
  if (!f.show) return null;
  return (
    <div className="settings-row" data-found={f.place ? '' : undefined}>
      <div className="settings-row-head">
        <SetRowText place={f.place} label={label} />
        <span className="ui-stepper">
          <button type="button" aria-label={lessLabel} disabled={lessDisabled} onClick={onLess}><UiIcon name="minus" size="sm" /></button>
          <span className="ui-stepper-value" aria-live="polite">{value}</span>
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
