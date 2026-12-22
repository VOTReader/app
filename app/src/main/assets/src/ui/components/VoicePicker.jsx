/* ═══════════════════════════════════════════════════════════════════════
   VoicePicker — the one voice sheet (listen side job, 2026-12-15)
   ═══════════════════════════════════════════════════════════════════════
   Four doors ask "which voice?", and all four open this sheet: Letter voice
   on the Listen root and in Settings > Listening, the player's Voice for
   this letter, and Which voice to download (the Downloads chooser and a
   collection's Download sheet). The same reader names in the same order
   (utils/audio-track.js AUDIO_READERS), the same rows (SelectSheet's radio
   rows, a line under each saying what kind of voice it is), picked on a tap.
   Each door keeps its own title, its own saved setting and its own first
   row (Automatic; Your Letter voice). Cluster D (bundle-d.js). */

import { AUDIO_READERS } from '../../utils/audio-track.js';
import { SelectSheet } from './SelectField.jsx';

/** The Letter voice doors' first row: no preference, each recording's own reader. */
export const AUTOMATIC_VOICE = Object.freeze({ id: 'auto', label: 'Automatic', desc: 'The voice each recording comes with' });

/** The Letter voice doors' one line under the rows (listen.html au-voicepref). */
export const LETTER_VOICE_NOTE = 'You hear this voice wherever it has a recording.';

/** The line under a reader's name: what kind of voice it is. @param {string} code */
export function voiceKind(code) {
  return code === 'V' ? 'A computer voice' : 'A recorded reading';
}

/** A reader's place in the registry's order (unknown codes last), so no door lists them another way. @param {string} code */
export function voiceRank(code) {
  const at = Object.keys(AUDIO_READERS).indexOf(code);
  return at < 0 ? Object.keys(AUDIO_READERS).length : at;
}

/**
 * The rows: the door's own first row, then every reader (or the door's `readers`) in the registry order.
 * @param {{ readers?: string[] | null, first?: { id: string, label: string, desc?: string } | null }} [o]
 * @returns {{ id: string, label: string, desc?: string }[]}
 */
export function voiceOptions({ readers = null, first = null } = {}) {
  const codes = /** @type {(keyof typeof AUDIO_READERS)[]} */ (Object.keys(AUDIO_READERS)).filter((c) => !readers || readers.includes(c));
  return [
    ...(first ? [first] : []),
    ...codes.map((c) => ({ id: c, label: AUDIO_READERS[c], desc: voiceKind(c) })),
  ];
}

/**
 * The sheet. Rows come from voiceOptions unless the door hands its own (`options`: the player's rows for one
 * recording, or its Bible editions); everything else is SelectSheet's (title, value, onChange then onClose, note,
 * portal, the modal registry and the focus trap).
 * @param {{ open: boolean, onClose: () => void, title: string, value: string, onChange: (id: string) => void,
 *   readers?: string[] | null, first?: { id: string, label: string, desc?: string } | null, options?: any[] | null,
 *   id?: string, eyebrow?: string, note?: string, portal?: boolean, sub?: any, top?: any, children?: any, className?: string }} props
 */
export function VoicePickSheet({ readers = null, first = null, options = null, className = '', ...rest }) {
  return (
    <SelectSheet {...rest} options={options || voiceOptions({ readers, first })}
      className={'voice-pick-sheet' + (className ? ' ' + className : '')} />
  );
}
