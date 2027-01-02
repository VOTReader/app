/* Safari7DayModal: in a Safari tab, at the first thing made there, until he answers: Safari clears a site's data after
   30 days without a visit (storage-health.js).
   IosPwaWelcomeCard: the Home Screen app with an empty library: how to bring it over from Safari. */

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { phoneIsEmpty } from '../../utils/phone-empty.js';
import { note } from '../../utils/unasked.js';
import { InstallSteps, installFlowNow } from './InstallCard.jsx';

export function Safari7DayModal() {
  useStoreVersion(StorageHealth);
  var report = StorageHealth.getReport();

  var visible = report.safariGateBlocked && !StorageHealth.isDismissed('safari-7day');
  // The install steps with their pictures stand in for this card while they are open.
  var [steps, setSteps] = React.useState(false);
  var trapRef = useFocusTrap(visible && !steps);

  useModalRegistry({ id: 'safari-7day-modal', dismiss: _dismiss, active: visible && !steps });

  /* Back or Escape: this session only. The buttons last: "Don’t ask again" for good, "Not now" for SAFARI_REST_DAYS. */
  function _dismiss() {
    StorageHealth.dismissScenario('safari-7day');
  }
  /** @param {'understood' | 'later'} how */
  function _answer(how) {
    StorageHealth.dismissScenario('safari-7day', how);
  }
  // It answers the reader's own first save, so it is never held back; nothing else unasked follows it this session.
  React.useEffect(() => { if (visible) note('safari-save'); }, [visible]);

  if (!visible) return null;
  var flow = installFlowNow();
  // Done with the steps is an answer too: he was shown, and what he was saving is saved. Closed halfway, the card is there again.
  if (steps && flow) return <InstallSteps flow={/** @type {any} */ (flow)} onDone={() => { setSteps(false); _answer('understood'); }} onClose={() => setSteps(false)} />;

  return (
    <div className="sh-modal-backdrop">
      <div className="sh-modal" ref={trapRef} role="dialog" aria-modal="true" aria-label="Keep what you save here">
        <h3 className="ui-sheet-title sh-modal-title">Keep what you save here</h3>
        <p className="ui-sheet-body sh-modal-text">
          {"Safari keeps it for up to 30 days after your last visit. On your " + (flow === 'mac-safari' ? 'Dock' : 'Home Screen') + " it stays."}
        </p>
        <div className="sh-modal-actions">
          {flow ? (
            <button className="ui-btn is-primary sh-modal-btn sh-modal-btn-primary" onClick={() => setSteps(true)}>
              Show me how
            </button>
          ) : null}
          <button className="ui-btn sh-modal-btn sh-modal-btn-secondary" onClick={() => _answer('understood')}>
            Don’t ask again
          </button>
          <button className="ui-btn sh-modal-btn sh-modal-btn-secondary sh-modal-btn-later" onClick={() => _answer('later')}>
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}

/** Its own localStorage key (a vot-* key, so Clear All wipes it and no backup carries it). */
var WELCOMED_KEY = 'vot-ios-pwa-welcomed';

/** True when the card was answered before - or when storage throws, since then a skip could
 *  never be remembered and the card would come back on every launch. */
function _alreadyWelcomed() {
  try { return !!localStorage.getItem(WELCOMED_KEY); } catch (_e) { return true; }
}

function _rememberWelcomed() {
  try { localStorage.setItem(WELCOMED_KEY, '1'); } catch (_e) { /* no storage: the session state hides it */ }
}

/**
 * Shown once, by a localStorage key of its own (WELCOMED_KEY). Not StateStore: it takes no key, and set() would replace
 * the whole vot-state.
 * @param {{ onBringOver: () => void }} props  opens Settings, Your data, where Restore from a backup is
 */
export function IosPwaWelcomeCard({ onBringOver }) {
  var platform = (typeof StorageHealth !== 'undefined') ? StorageHealth.getPlatform() : 'unknown';
  var [dismissed, setDismissed] = React.useState(false);

  var isIosPwa = platform === 'safari-pwa';
  var visible = isIosPwa && !dismissed && !_alreadyWelcomed() && phoneIsEmpty();
  var trapRef = useFocusTrap(visible);

  useModalRegistry({ id: 'ios-pwa-welcome', dismiss: _skip, active: visible });

  function _skip() {
    _rememberWelcomed();
    setDismissed(true);
  }

  function _goImport() {
    _skip();
    onBringOver();
  }

  if (!visible) return null;

  return (
    <div className="sh-modal-backdrop sh-welcome-card">
      <div className="sh-modal" ref={trapRef} role="dialog" aria-modal="true" aria-label="Welcome to VOTReader" data-focus-self="">
        <h3 className="ui-sheet-title sh-modal-title">Welcome to VOTReader</h3>
        <p className="ui-sheet-body sh-modal-text">
          {"If you used VOTReader in Safari before, what you made there "}
          {"is not here yet. To bring it over:"}
        </p>
        <ol className="sh-modal-steps">
          <li>Open VOTReader in Safari, not in this app.</li>
          <li>In Settings, under Your data, tap Back up now.</li>
          <li>Come back here. In Settings, under Your data, tap Restore from a backup.</li>
        </ol>
        <div className="sh-modal-actions">
          <button className="ui-btn is-primary sh-modal-btn sh-modal-btn-primary" onClick={_goImport}>
            {"Bring my data over"}
          </button>
          <button className="ui-btn sh-modal-btn sh-modal-btn-secondary" onClick={_skip}>
            {"I’m new here"}
          </button>
        </div>
      </div>
    </div>
  );
}
