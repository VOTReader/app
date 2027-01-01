/* The one sheet for "which voice?": the Letter voice, the player's Voice for this letter, the voice to download. The
   same names in the same order (utils/audio-track.js AUDIO_READERS); each door keeps its own title, its own setting and
   its own first row. */

import { AUDIO_READERS } from '../../utils/audio-track.js';
import { SelectSheet } from './SelectField.jsx';

/** The Letter voice doors' first row: no preference, each recording's own reader. */
export const AUTOMATIC_VOICE = Object.freeze({ id: 'auto', label: 'Automatic', desc: 'The voice each recording comes with' });

/** The Letter voice doors' one line under the rows (listen.html au-voicepref). */
export const LETTER_VOICE_NOTE = 'You hear this voice wherever it has a recording.';

/** The line under a reader's name, only where the voice is no person's. @param {string} code */
export function voiceKind(code) {
  return code === 'V' ? 'A computer voice' : undefined;
}

/** A reader's place in the registry's order (unknown codes last), so no door lists them another way. @param {string} code */
export function voiceRank(code) {
  const at = Object.keys(AUDIO_READERS).indexOf(code);
  return at < 0 ? Object.keys(AUDIO_READERS).length : at;
}

/**
 * The door's own first row, then every reader (or the door's `readers`).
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

/** What a closed voice row says: who reads. @param {{ id: string, label: string, desc?: string }[]} options @param {string} value */
export function voiceSaid(options, value) {
  const o = options.find((x) => x.id === value) || options[0];
  return !o ? '' : o.id ? o.label : o.desc || o.label;
}

/**
 * Rows from voiceOptions, or the door's own (`options`); the rest is SelectSheet's.
 * @param {{ open: boolean, onClose: () => void, title: string, value: string, onChange: (id: string) => void,
 * first?: { id: string, label: string, desc?: string } | null, options?: any[] | null,
 * id?: string, eyebrow?: string, note?: string, portal?: boolean, near?: boolean, sub?: any, top?: any, children?: any, className?: string }} props
 */
export function VoicePickSheet({ first = null, options = null, className = '', ...rest }) {
  return (
    <SelectSheet {...rest} options={options || voiceOptions({ first })}
      className={'voice-pick-sheet' + (className ? ' ' + className : '')} />
  );
}
