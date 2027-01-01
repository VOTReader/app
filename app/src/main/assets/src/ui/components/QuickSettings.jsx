/* Text size, Theme, then History, Reading plans and Settings: the last block of the reader's ⋯ sheet (MoreMenu.jsx) and
   all of the gear's (GearMenu.jsx), so Theme is at the same spot for the thumb in both. A row that leads where he is
   already is left out.
   WHILE THE WORDS GROW the sheet must not cover the page: the first tap on a size button marks the group (`is-sizing`),
   and app.css leaves only Text size and Theme, pinned where they stood (`--pin`, from the bottom edge), or A+ would
   move from under the thumb.
   A key press (detail 0)
   keeps the whole menu, as the arrows walk all of it.
   The size's spoken readout may not stand inside a role=menu: each host draws <QuickSettingsLive> beside its sheet. */

import { UiIcon } from './UiIcon.jsx';
import { MenuRow } from './MenuRow.jsx';
import { openWrite } from '../../utils/write-door.js';

/** The Settings slider's range and the block's step (SettingsScreen's TextSizeSliderRow: 0.8-3). */
export const MENU_SCALE_MIN = 0.8;
export const MENU_SCALE_MAX = 3;
const MENU_SCALE_STEP = 0.1;

/**
 * One step, kept in the slider's range and rounded to two places, so steps never drift.
 * @param {string | number | undefined} current
 * @param {1 | -1} dir
 * @returns {string}
 */
export function stepFontScale(current, dir) {
  const v = parseFloat(String(current));
  const base = Number.isFinite(v) ? v : 1;
  const next = Math.min(MENU_SCALE_MAX, Math.max(MENU_SCALE_MIN, base + dir * MENU_SCALE_STEP));
  return String(Math.round(next * 100) / 100);
}

/** The text scale as a whole percent (100 = Standard). @param {string | undefined} fontScale */
function scalePct(fontScale) {
  return Math.round(parseFloat(String(fontScale || '1')) * 100) || 100;
}

/** "Standard" or "120%": what the Text size row reads. @param {string | undefined} fontScale */
export function textSizeWord(fontScale) {
  const pct = scalePct(fontScale);
  return pct === 100 ? 'Standard' : pct + '%';
}

/** The screens where a door would lead back to the screen itself. */
const HERE = { history: 'history', 'reading-plans': 'plans', settings: 'settings' };

/**
 * `lookLead`: a row of the host's own first; `go(fn)`: close the sheet, then act; `onSettings`: a screen's own way
 * there.
 * @param {{ ctx: import('./MoreMenu.jsx').NavMenuValue, go: (fn: any) => () => void, lookLead?: any, onSettings?: (() => void) | null, onThemePicked?: (() => void) | null }} props
 */
export function QuickSettingsRows({ ctx, go, lookLead = null, onSettings = null, onThemePicked = null }) {
  const pct = scalePct(ctx.fontScale);
  const atMin = pct <= MENU_SCALE_MIN * 100, atMax = pct >= MENU_SCALE_MAX * 100;
  const theme = ctx.theme === 'light' ? 'light' : 'dark';
  const here = HERE[/** @type {keyof typeof HERE} */ (ctx.screen || '')] || '';
  const toSettings = onSettings || ctx.onSettings;
  const [pin, setPin] = React.useState(/** @type {number | null} */ (null));
  const step = (/** @type {1 | -1} */ dir, /** @type {boolean} */ atEnd) => (/** @type {any} */ e) => {
    if (e.detail && pin == null) setPin(window.innerHeight - e.currentTarget.closest('.rd-menu-group').getBoundingClientRect().bottom);
    if (!atEnd) ctx.onFontScale(stepFontScale(ctx.fontScale, dir));
  };
  return (
    <>
      <div className={'rd-menu-group' + (pin == null ? '' : ' is-sizing')} style={pin == null ? undefined : /** @type {any} */ ({ '--pin': pin + 'px' })} role="group" aria-label="Look">
        {lookLead}
        <div className="more-menu-row" role="group" aria-label="Text size">
          <UiIcon name="text" /><span className="more-menu-row-label">Text size</span>
          <span className="more-menu-step">
            <button type="button" role="menuitem" aria-label="Smaller text" aria-disabled={atMin} onClick={step(-1, atMin)}>A−</button>
            <span className="more-menu-step-value">{textSizeWord(ctx.fontScale)}</span>
            <button type="button" role="menuitem" aria-label="Larger text" aria-disabled={atMax} onClick={step(1, atMax)}>A+</button>
          </span>
        </div>
        <div className="more-menu-row" role="group" aria-label="Theme">
          <UiIcon name="sun" /><span className="more-menu-row-label">Theme</span>
          <span className="more-menu-seg">
            <button type="button" role="menuitemradio" aria-checked={theme === 'dark'} className={theme === 'dark' ? 'on' : ''}
              onClick={() => { if (theme !== 'dark') ctx.onThemeChange('dark'); if (onThemePicked) onThemePicked(); }}>Dark</button>
            <button type="button" role="menuitemradio" aria-checked={theme === 'light'} className={theme === 'light' ? 'on' : ''}
              onClick={() => { if (theme !== 'light') ctx.onThemeChange('light'); if (onThemePicked) onThemePicked(); }}>Light</button>
          </span>
        </div>
      </div>
      <div className="rd-menu-group" role="group" aria-label="More places">
        {ctx.historyEnabled && here !== 'history' ? <MenuRow icon="clock" label="History" door onClick={go(ctx.onHistory)} /> : null}
        {ctx.onPlans && here !== 'plans' ? <MenuRow icon="cal" label="Reading plans" door onClick={go(ctx.onPlans)} /> : null}
        {here !== 'settings' ? <MenuRow icon="gear" label="Settings" door onClick={go(toSettings)} /> : null}
        {ctx.screen !== 'write' ? <MenuRow icon="mail" label="Send feedback" door onClick={go(openWrite)} /> : null}
      </div>
    </>
  );
}

/** @param {{ fontScale: string | undefined }} props */
export function QuickSettingsLive({ fontScale }) {
  return <span className="more-menu-live sr-only" aria-live="polite">{'Text size ' + textSizeWord(fontScale)}</span>;
}
