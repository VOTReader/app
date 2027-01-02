/* ═══════════════════════════════════════════════════════════════════════
   MovePhoneSheet — Settings, Your data: "Move to a new phone"
   ═══════════════════════════════════════════════════════════════════════
   2026-12-22: the backup and the restore were both there, on two phones, and nothing said that together they are how
   a reader moves: "new phone", "move" and "transfer" found nothing in Settings. Two or three steps, each naming the phone it
   is done on. The one button is this phone's own step: the backup here, or the restore where nothing is yet. */

import { ActionSheet } from './SelectField.jsx';
import { UiButton } from './UiParts.jsx';
import { UiIcon } from './UiIcon.jsx';
import { deviceWord } from '../../utils/device-word.js';
import { PUBLIC_APP_URL } from '../../utils/passage-link.js';

/** The app's address; at large text it takes two lines at a dot, not in the middle of a word. */
const [NAME, HOST] = PUBLIC_APP_URL.replace(/^https:\/\//, '').replace(/\/$/, '').split(/(?=\.github)/);
const ADDRESS = <>({NAME}<wbr />{HOST})</>;

/** What is moved to: a phone, or on a tablet or a computer the word that fits any of them. */
export const moveTitle = () => 'Move to a new ' + (deviceWord() === 'phone' ? 'phone' : 'device');

/** @param {{ open: boolean, onClose: () => void, empty: boolean, backedUp?: boolean, busy?: boolean, onBackUp: () => void, onSend?: () => void, onRestore: () => void }} props
    `empty`: this phone holds nothing the reader made, so it is the new one. `backedUp`: a backup was made today; the
    sheet stays open through it, so the next step is in sight. `onSend`: this browser can hand the file to his email or
    Drive itself, so the old phone's two steps are one. */
export function MovePhoneSheet({ open, onClose, empty, backedUp = false, busy = false, onBackUp, onSend, onRestore }) {
  const it = deviceWord() === 'phone' ? 'phone' : 'device';
  const done = backedUp ? <p className="move-step-done"><UiIcon name="check" size="sm" />Backed up today</p> : null;
  const platform = typeof StorageHealth !== 'undefined' ? StorageHealth.getPlatform() : '';
  const steps = empty ? [
    // Opened from its icon, Safari's app sees nothing of what was made in the tab: that is brought over the same way.
    platform === 'safari-pwa' ? ['In Safari, or on the old ' + it, 'In Settings, under Your data, tap Back up now.', null]
      // The old one's own row: it opens this sheet there, with the button that phone has.
      : ['On the old ' + it, <>In Settings, under Your data, tap “{moveTitle()}”.</>, null],
    ['On this ' + it, platform === 'safari-pwa' ? 'Save the file here, then pick it.' : 'Save the file you sent, then pick it.',
      <UiButton key="restore" kind="primary" icon="reset" disabled={busy} onClick={onRestore}>Restore from a backup</UiButton>],
  ] : onSend ? [
    ['On this ' + it, 'Send yourself one file of everything you made and set, by email or Google Drive.',
      <UiButton key="send" kind="primary" icon="share" disabled={busy} onClick={onSend}>Send a copy</UiButton>],
    ['On the new ' + it, <>Save the file. Open VOTReader {ADDRESS}, tap “I have used VOTReader before” and pick it.</>, null],
  ] : [
    ['On the old ' + it, 'Make one file of everything you made and set.',
      <React.Fragment key="back-up">
        {done}
        <UiButton kind={backedUp ? 'secondary' : 'primary'} icon="dl" disabled={busy} onClick={onBackUp}>Back up now</UiButton>
      </React.Fragment>],
    ['Send the file across', 'It is where you saved it, or in Downloads. Email it to yourself, or put it in Google Drive or iCloud.', null],
    ['On the new ' + it, <>Open VOTReader {ADDRESS} and tap “I have used VOTReader before”.</>, null],
  ];
  return (
    <ActionSheet id="settings-move-phone" open={open} onClose={onClose} className="move-phone" title={moveTitle()}>
      <ol className="move-steps">
        {steps.map(([head, text, button], i) => (
          <li key={i} className="move-step">
            <span className="move-step-n" aria-hidden="true">{i + 1}</span>
            <div className="move-step-text"><b>{head}</b><p>{text}</p>{button}</div>
          </li>
        ))}
      </ol>
      {empty && platform === 'safari-tab' && deviceWord() !== 'computer' ? <p className="move-note">Is VOTReader on your Home Screen? Open it there.</p> : null}
      <p className="move-note">Downloads are not in the file. Download them again {empty ? 'here' : 'there'}.</p>
    </ActionSheet>
  );
}
