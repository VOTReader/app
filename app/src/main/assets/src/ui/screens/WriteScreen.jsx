/* ═══════════════════════════════════════════════════════════════════════
   WriteScreen — the page of Send feedback
   ═══════════════════════════════════════════════════════════════════════
   "Send feedback" (Corbin 2026-12-23): one box, a screenshot or four, Send.
   It goes to him, not to Timothy and not to the ministry, and the first line
   says so, in his words. Under "Want to add…" stands what can go beside the
   words, as he will read it, each line with a switch; the problem log goes by
   itself. Keeping, drawing pictures again and sending are utils/mailbox.js's.
   His rule for the page: no explaining beyond a line.
   ═══════════════════════════════════════════════════════════════════════ */

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { deviceCopy } from '../../utils/device-word.js';
import { Mailbox, MAIL_WORDS_MAX } from '../../utils/mailbox.js';
import { ListRow, SectionLabel, UiButton } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { continueLabel } from './HomeScreen.jsx';

const NOT_ADDED = { full: 'Four pictures is the most.', unread: 'Couldn’t open that picture.' };

/** @param {{ blob: Blob, n: number }} props */
function Picture({ blob, n }) {
  const url = React.useMemo(() => URL.createObjectURL(blob), [blob]);
  React.useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <span className="wm-pic">
      <img src={url} alt={'Picture ' + n} />
      <button type="button" onClick={() => Mailbox.removePicture(n - 1)} aria-label={'Remove picture ' + n}><UiIcon name="x" size="sm" /></button>
    </span>
  );
}

/** The text opened last, by name ("Leviticus 1"); '' with History off. @param {any} settings */
function lastOpened(settings) {
  const name = continueLabel(settings.historyEnabled === false ? null : HistoryStore.list()[0]);
  return name ? [name.title, name.place].filter(Boolean).join(' · ') : '';
}

/** @param {{ onBack: () => void, backLabel: string, origin: any, settings: any }} props */
export function WriteScreen({ onBack, backLabel, origin, settings }) {
  useStoreVersion(Mailbox);
  useStoreVersion(NetStatus);
  const online = !NetStatus.isOffline();
  const [facts, setFacts] = React.useState(/** @type {any[]} */ ([]));
  const [sent, setSent] = React.useState(/** @type {any} */ (null));
  const [note, setNote] = React.useState('');
  const file = React.useRef(/** @type {any} */ (null));
  React.useEffect(() => {
    void Mailbox.load().then(() => Mailbox.facts(origin, settings, lastOpened(settings))).then(setFacts);
  // Once, as the page opens: where the reader came from does not change while he writes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { words, answer, off } = Mailbox.draft();
  const pics = Mailbox.pictures();
  const later = Mailbox.goesClosed() ? 'It goes when you’re online, even with the app closed.' : 'It goes when you’re online and the app is open.';
  const how = (/** @type {string} */ state) => state === 'closed' ? deviceCopy('Feedback is closed for now. Your message is kept on this phone.')
    : state === 'refused' ? 'It couldn’t be sent.' : online ? 'It hasn’t gone yet. The app tries again by itself.' : later;
  const add = (/** @type {any} */ files) => { setNote(''); void Mailbox.addPictures(files).then((/** @type {'' | 'full' | 'unread'} */ why) => setNote(why && NOT_ADDED[why])); };
  const send = () => { void Mailbox.send(facts.filter((f) => !off.includes(f.key)).map((f) => [f.label, f.value])); setSent(Mailbox.out().slice(-1)[0]); };
  const waiting = Mailbox.out().filter((/** @type {any} */ m) => m.state !== 'sent' && m !== sent);

  return (
    <ScreenLayout hideTabsBtn utility={{ title: 'Send feedback', onBack, backLabel }}>
      <div className="ws3-about wm">
        {sent ? (
          <div className="ui-empty" role="status">
            <span className="ui-empty-icon" aria-hidden="true"><UiIcon name={sent.state === 'sent' ? 'check' : 'mail'} /></span>
            <h2 className="ui-empty-title">{sent.state === 'sent' ? 'Sent' : sent.trying ? 'Sending…' : 'Kept'}</h2>
            <p className="ui-empty-text">{sent.state !== 'sent' ? (sent.trying ? 'You can leave this page. It still goes.' : how(sent.state))
              : sent.answer ? 'An answer can come to ' + sent.answer + '.' : 'No one can see who wrote it, so no answer comes.'}</p>
            <div className="wm-acts">
              <UiButton onClick={() => setSent(null)}>Write another</UiButton>
              <UiButton kind="primary" onClick={onBack}>Done</UiButton>
            </div>
          </div>
        ) : (
          <>
            <p className="ws3-about-line">Want to send an anonymous message to the dev? (It&nbsp;doesn’t go to Timothy or the ministry.)</p>
            <textarea className="note-sheet-textarea wm-words" rows={6} maxLength={MAIL_WORDS_MAX} value={words} aria-label="Your message"
              placeholder="What’s wrong, or what would be better?" onChange={(e) => Mailbox.edit({ words: e.target.value })}
              onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); add(e.clipboardData.files); } }} />
            {pics.length ? <div className="wm-pics">{pics.map((/** @type {Blob} */ b, /** @type {number} */ i) => <Picture key={i + '-' + b.size} blob={b} n={i + 1} />)}</div> : null}
            <div className="wm-acts">
              <UiButton icon="img" onClick={() => file.current.click()}>Attach a screenshot (optional)</UiButton>
              <UiButton kind="primary" disabled={!words.trim() && !pics.length} onClick={send}>Send</UiButton>
              <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
            </div>
            <p className="ws3-about-line" role="status">{note || (!Mailbox.keeps() ? 'This browser can’t keep what you write. Send it before you leave.' : online ? '' : 'You’re offline. ' + later)}</p>
            {waiting.length ? <SectionLabel>Not sent yet</SectionLabel> : null}
            {waiting.map((/** @type {any} */ m) => (
              <div className="ui-group" key={m.id}>
                <div className="ui-row no-lead ws3-version">
                  <span className="ui-row-text"><span className="ui-row-title">{m.words.slice(0, 80) || 'Pictures'}</span><span className="ui-row-meta">{how(m.state)}</span></span>
                  <UiButton small onClick={() => Mailbox.takeBack(m.id)}>Take back</UiButton>
                </div>
              </div>
            ))}
            <SectionLabel>Want to add…</SectionLabel>
            <div className="ui-group">
              {facts.map((f) => <ListRow key={f.key} noLead title={f.label} meta={f.value} switchOn={!off.includes(f.key)}
                onClick={() => Mailbox.edit({ off: off.includes(f.key) ? off.filter((/** @type {string} */ k) => k !== f.key) : off.concat(f.key) })} />)}
            </div>
            <SectionLabel>If you want an answer</SectionLabel>
            <label className="ui-field"><input value={answer} maxLength={200} aria-label="Where to answer you" placeholder="Email or phone"
              onChange={(e) => Mailbox.edit({ answer: e.target.value })} /></label>
          </>
        )}
      </div>
    </ScreenLayout>
  );
}
