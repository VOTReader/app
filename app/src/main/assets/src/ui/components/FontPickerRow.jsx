/* ═══════════════════════════════════════════════════════════════════════
   FontPickerRow — Settings → Appearance → Reading Font (Cluster D)
   ═══════════════════════════════════════════════════════════════════════
   A standard SelectField dropdown (the Bible-Translation/Image-Quality
   sheet pattern — owner call) over the READING_FONTS registry: the app's
   own face first (12-22, the default, so the way back is the top row), then
   registry order (scripture-and-classic faces first). Every option's
   NAME renders in that font — all fonts are vendored locally and
   @font-face'd in app.css (2026-07-31 owner call: predownloaded, no
   download step), so selection applies instantly and works offline.

   Free-var globals (classic-script seam, same as SettingsScreen):
   React, READING_FONTS, readingFontById, SelectField.
   ═══════════════════════════════════════════════════════════════════════ */

import { deviceCopy } from '../../utils/device-word.js';

/* A09.4 (mockup B-fontsheet A, 2026-10-23): the two faces built for easy reading open the sheet under their own
   heading (they were cards 24 and 25, about 9,500 px down), the serifs follow in registry order, and every card
   carries a sample line set in its own face. */
const FONT_SAMPLE = 'In the beginning was the Word';
/** The default, the interface's face (utils/reading-fonts.js DEFAULT_READING_FONT). */
const OWN_FACE = 'source-serif-4';

export function FontPickerRow({ value, onSelect }) {
  const current = readingFontById(value) || readingFontById(OWN_FACE);
  /** @param {any} def @param {string} group */
  const toOption = (def, group) => ({
    id: def.id,
    label: def.label,
    desc: def.sub && deviceCopy(def.sub),   // only what the face itself cannot show
    group,
    // 'classic' has no family — the system serif IS its own preview.
    labelStyle: { fontFamily: def.css || 'serif', fontSize: 'var(--fs-18)', letterSpacing: 0 },
  });
  const options = [
    ...READING_FONTS.filter((def) => def.id === OWN_FACE).map((def) => toOption(def, 'The app’s own')),
    ...READING_FONTS.filter((def) => def.easy).map((def) => toOption(def, 'Easy to read')),
    ...READING_FONTS.filter((def) => !def.easy && def.id !== OWN_FACE).map((def) => toOption(def, 'Serif faces')),
  ];
  return (
    <SelectField
      title="Reading font"
      label="Reading font"
      find="built works offline typeface font letters serif sans"
      /* WS2 settings (st-font): one preview on top, in the face now chosen, instead of the same line under every name. */
      sheetTop={(
        <div className="ws2-font-preview">
          <p className="ws2-font-sample" style={{ fontFamily: current.css || 'serif' }}>{FONT_SAMPLE}</p>
          <p className="ws2-font-name">{[current.label, deviceCopy(current.sub || '')].filter(Boolean).join(' · ')}</p>
        </div>
      )}
      value={current.id}
      options={options}
      onChange={(id) => { if (id !== value && readingFontById(id)) onSelect(id); }}
      valueStyle={{ fontFamily: current.css || 'serif', fontSize: 'var(--fs-16)', fontStyle: 'normal' }}
    />
  );
}
