/* Installing VOTReader from the browser:
   InstallPopup the offer, on Home only, once earned (utils/install-offer.js) and when nothing else has spoken
   (utils/unasked.js)
   InstallBanner one line under the bar, in a browser that hands a page its install (Android, computers)
   InstallRow Settings > Install VOTReader, wherever this browser can
   InstallSteps the steps with pictures, for a browser that keeps its install to itself
   What was answered is kept per browser in localStorage ('vot-install-offer'), not with the reader's data. Never in the
   APK or an
   installed app. */

import { want, claim, canShow, finishedReadings, readOnEarlierDay, isFirstRunSession, subscribeUnasked, unaskedVersion } from '../../utils/unasked.js';
import { installFlow, shouldOffer, earned, noteShown, dismiss, seemsInstalled, markStandalone, hasInstallPrompt, wasInstalled, subscribeInstall, promptInstall } from '../../utils/install-offer.js';
import { ListRow } from './UiParts.jsx';
import { UiIcon } from './UiIcon.jsx';
import { deviceCopy } from '../../utils/device-word.js';
import { isIpad } from '../../utils/ipad.js';

const STATE_KEY = 'vot-install-offer';

/** Whether this session has shown "Almost done" (one sheet, whoever saw the install first). */
let _afterTold = false;
/** whether this session has written down that the browser said "installed" */
let _installNoted = false;

/** @returns {import('../../utils/install-offer.js').InstallOfferState} */
function _readState() {
  try { return JSON.parse(localStorage.getItem(STATE_KEY) || 'null') || {}; } catch (_e) { return {}; }
}
/** @param {object} s */
function _writeState(s) {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(s)); } catch (_e) { /* storage blocked: it asks again next session */ }
}

/**
 * The browser said the app was installed. On a phone that isn't yet an icon, so the offer waits 21 days and looks
 * again.
 * @returns {import('../../utils/install-offer.js').InstallOfferState}
 */
function _noteInstalled() {
  if (_installNoted) return _readState();
  _installNoted = true;
  const next = dismiss(_readState(), 'installed', Date.now());
  _writeState(next);
  return next;
}

/** Which way this browser installs, from the live environment. */
export function installFlowNow() { return _flow(); }
function _flow() {
  const g = /** @type {any} */ (globalThis);
  const nav = typeof navigator !== 'undefined' ? navigator : /** @type {any} */ ({});
  const ua = nav.userAgent || '';
  return installFlow(ua, {
    hasPrompt: hasInstallPrompt(),
    isApk: !!(g.PlatformBridge && g.PlatformBridge.isAndroid),
    standalone: !!(g.StorageHealth && typeof g.StorageHealth._isStandalone === 'function' && g.StorageHealth._isStandalone()),
    touchMac: isIpad(nav),
  });
}

const _ua = () => (typeof navigator !== 'undefined' && navigator.userAgent) || '';
const _isAndroid = () => /Android/.test(_ua());
/** Is this way in a computer's? @param {string} flow */
const _onComputer = (flow) => flow === 'desktop' || flow === 'mac-safari' || (flow === 'prompt' && !/Android|iPhone|iPad/.test(_ua()));

const IN_APP_INTRO = deviceCopy('This is the browser inside another app, such as Messenger or Facebook. It can’t add VOTReader to your phone.');

/* Safari on an iPhone or iPad. Share is in the bar until iOS 18, under ••• in 26, under the three lines at the left of
   the address in
   27; an older tab bar still has it in sight. Since 26 the list opens short: View More opens the rest. */
const SHARE_ICON = 'the square with an arrow pointing up';
const SEE_SHARE = ' If you see Share, ' + SHARE_ICON + ', tap it and go to step 3.';
const TO_HOME = [null, 'Tap Add to Home Screen', 'Scroll down the list if you do not see it.'];
const FROM_LIST = [[null, 'Tap View More', 'The arrow pointing down.'], TO_HOME, [null, 'Tap Add', 'Leave Open as Web App on.']];
/** @param {string} intro @param {any[]} steps */
const homeSheet = (intro, ...steps) => ({ title: 'Add to Home Screen', intro, steps });
/** @param {any[]} steps */
const inSafari = (...steps) => homeSheet('In Safari:', ...steps);
/** @param {string} intro @param {any[]} steps */
const computerSheet = (intro, ...steps) => ({ title: 'Install VOTReader on this computer', intro, steps });

/** By sheet (sheetOf): [picture or null, title, note?]. The pictures are crops from real devices. */
const STEPS = {
  'ios-safari': inSafari([null, 'Tap the three lines', 'At the left of the address.' + SEE_SHARE], [null, 'Tap Share', null], ...FROM_LIST),
  'ios-26': inSafari([null, 'Tap the ••• button', 'At the bottom right.' + SEE_SHARE], [null, 'Tap Share', null], ...FROM_LIST),
  'ios-old': inSafari([null, 'Tap Share', 'At the bottom: ' + SHARE_ICON + '.'], TO_HOME, [null, 'Tap Add', null]),
  /* An iPad keeps Share in the bar at the top; it has no bar at the bottom. */
  'ipad-safari': inSafari([null, 'Tap Share', 'At the top right: ' + SHARE_ICON + '.'], ...FROM_LIST),
  'ipad-old': inSafari([null, 'Tap Share', 'At the top right: ' + SHARE_ICON + '.'], TO_HOME, [null, 'Tap Add', null]),
  /* Walked on Android 16 with Chrome 158: the menu says "Install and create shortcut" since 150 ("Add to Home screen"
     before), Chrome asks once more, and where it can't build a real app (no Google Play) the launcher asks last. Only
     that last tap makes the icon. */
  'android-chrome': homeSheet('In Chrome:',
    [null, 'Tap the menu', 'Chrome’s three dots, at the top right.'],
    ['install/android-2.jpg', 'Tap Install and create shortcut', 'Scroll down to it. It may say Add to Home screen or Install app.'],
    ['install/android-3.jpg', 'Tap Install', 'Not Create shortcut. If a box asks again, tap Install again.'],
    ['install/android-4.jpg', 'Tap Add to home screen', deviceCopy('Your phone may ask this last. Cancel leaves no icon. You can also press and hold the icon in the box and drag it to your home screen.')],
  ),
  /* After Install in Chrome's dialog. Chrome calls that installed, but where the phone asks in a second box there is
     no icon before that is answered; a real app may land only in the list of apps; and some launchers show the
     button's icon late, while one dragged out of the box is there at once. */
  'android-after': {
    title: 'Almost done',
    intro: deviceCopy('Your phone finishes the install:'),
    steps: [
      ['install/android-4.jpg', 'Tap Add to home screen', deviceCopy('If your phone shows this box. Cancel leaves no icon.')],
      [null, 'Look on your home screen', deviceCopy('Swipe sideways too: many phones put a new icon on the second page. It can take a minute.')],
      [null, 'Not there?', 'Swipe up to your list of apps and look for VOTReader. Press and hold it to drag it to the home screen.'],
      [null, 'Still not there?', 'Install again: Settings, then Install VOTReader. When the box in the picture comes up, press and hold the icon in it and drag it onto your home screen.'],
    ],
  },
  /* An in-app browser can't install: the steps say where to go. The menus differ, so each says what else it may be
     called. */
  'in-app-android': {
    title: 'Open in Chrome first',
    intro: IN_APP_INTRO,
    steps: [
      [null, 'Tap the menu', 'The three dots at the top right of this screen.'],
      [null, 'Tap Open in Chrome', 'It may say Open in browser.'],
      [null, 'Come back here in Chrome', 'Settings, then Install VOTReader.'],
    ],
  },
  'in-app-ios': {
    title: 'Open in Safari first',
    intro: IN_APP_INTRO,
    steps: [
      [null, 'Tap the menu', 'The three dots at a corner of this screen.'],
      [null, 'Tap Open in Safari', 'It may say Open in browser or Open in external browser.'],
      [null, 'Come back here in Safari', 'Settings, then Install VOTReader.'],
    ],
  },
  samsung: homeSheet('In Samsung’s browser:',
    [null, 'Tap the menu', 'The three dots or three lines at the bottom right.'],
    [null, 'Tap Add page to', null],
    [null, 'Tap Install as web app', 'If it is not there, tap Home screen.'],
    [null, 'Tap Install or Add', 'It may ask twice.'],
  ),
  'ios-other': homeSheet('In your browser:',
    [null, 'Tap Share', 'It may be inside the menu.'],
    [null, 'Tap Add to Home Screen', 'If you do not see it, tap View More or scroll down.'],
    [null, 'Tap Add', null],
  ),
  'firefox-android': homeSheet('In Firefox:',
    [null, 'Tap the menu', 'Firefox’s three dots.'],
    [null, 'Tap More', null],
    [null, 'Tap Add app to Home screen', 'It may say Install.'],
    [null, 'Tap Add to home screen', deviceCopy('Your phone may ask this last. Cancel leaves no icon.')],
  ),
  'mac-safari': {
    title: 'Add VOTReader to the Dock',
    intro: 'In Safari:',
    steps: [
      [null, 'Open the File menu', 'In the menu bar at the top of the screen.'],
      [null, 'Choose Add to Dock', null],
      [null, 'Click Add', null],
    ],
  },
  desktop: computerSheet('In Chrome:',
    [null, 'Click Install', 'At the right end of the address bar, or under Chrome’s three dots, in Cast, save, and share. If it says Open in app, you have it already.'],
    [null, 'Click Install again', 'In the box that opens. It may say Next first.'],
  ),
  edge: computerSheet('In Edge:',
    [null, 'Click the install button', 'Squares and a plus, at the right end of the address bar. Or open Edge’s three dots, then More tools, then Apps.'],
    [null, 'Click Install', null],
    [null, 'Click Allow', 'Edge may ask this last. It puts VOTReader on the taskbar.'],
  ),
};
/**
 * A short video of the same steps, by sheet: what stands after "watch?v=", with &t= where it begins. Where there is no
 * good one,
 * none.
 */
const WATCH = {
  'ios-safari': 'aCeoaM9Kf5o',             // How To 1 Minute, 0:42
  'ipad-safari': 'phREl-GM6Lc&t=32s',      // Jacob's QuickTips for Education, 1:25
  'android-chrome': 'b-IpsR-WmnQ&t=13s',   // Foxtecc, 2:25
  desktop: 'nVpySxwapZ0',                  // Acer Support, 0:45: Chrome on Windows
};
/**
 * Which sheet fits this device. Safari's version is in Version/: its "iPhone OS" has stood still since 26.
 * @param {string} flow @returns {keyof typeof STEPS}
 */
function sheetOf(flow) {
  let k = flow;
  if (flow === 'desktop' && /Edg\//.test(_ua())) k = 'edge';
  if (flow === 'ios-safari') {
    const v = Number((/Version\/(\d+)/.exec(_ua()) || [])[1]) || 99;
    // side by side with another app an iPad's Safari is an iPhone's, the bar at the bottom
    if (isIpad() && window.innerWidth >= 600) k = v < 26 ? 'ipad-old' : 'ipad-safari';
    else if (v < 27) k = v < 26 ? 'ios-old' : 'ios-26';
  }
  return /** @type {keyof typeof STEPS} */ (k);
}
/** The browser's own dialog is used up or never came: the steps. */
const PROMPT_FALLBACK = () => (/Android/.test((typeof navigator !== 'undefined' && navigator.userAgent) || '') ? 'android-chrome' : 'desktop');

/**
 * Settings > Install VOTReader. With beforeinstallprompt in hand it opens the browser's dialog, else the steps; an
 * in-app browser is
 * told to open the page in the phone's own. On Android Chrome says "installed" before the phone's own box is answered,
 * so the reader
 * is told what comes next, and the row stays. On a computer it goes.
 * @param {{ Row?: any }} props
 */
export function InstallRow({ Row = ListRow }) {
  React.useSyncExternalStore(subscribeInstall, hasInstallPrompt);
  const installed = React.useSyncExternalStore(subscribeInstall, wasInstalled);
  const [stepsFor, setStepsFor] = React.useState(/** @type {string | null} */ (null));
  const flow = _flow();
  const asked = React.useRef(-1000);   // the browser's question takes a moment to come up: a second tap adds nothing
  const onTap = async () => {
    if (performance.now() - asked.current < 1000) return;
    if (flow !== 'prompt') { setStepsFor(flow); return; }
    asked.current = performance.now();
    const outcome = await promptInstall();
    asked.current = -1000;
    if (outcome === 'accepted') {
      if (_isAndroid()) _tellAfter(setStepsFor);
      else _noteInstalled();
    } else if (outcome !== 'dismissed') setStepsFor(PROMPT_FALLBACK());
  };
  if (!flow || (installed && !_isAndroid())) return null;
  const computer = _onComputer(flow);
  const meta = /^in-app/.test(flow) ? 'Open in your browser first' : computer ? 'Put it on this computer' : 'Put it on your home screen';
  return (
    <>
      <Row icon="phone" title="Install VOTReader" meta={meta} onClick={onTap} className="settings-help-install" />
      {stepsFor && STEPS[/** @type {keyof typeof STEPS} */ (stepsFor)] && (
        <InstallSteps flow={/** @type {keyof typeof STEPS} */ (stepsFor)} onDone={() => setStepsFor(null)} onClose={() => setStepsFor(null)} />
      )}
    </>
  );
}

/* ── The popup ──
   On Home, by itself, for later and for browsers without an install a page can start. Never in the first session;
   after that on a later day with one finished reading, or after three. Shown counts as asked, answered or not: 21
   days of rest, and after two it stops (install-offer's DECLINES_TO_STOP). A computer's Chrome or Edge is asked only
   with the button in hand: no install event means the app is there. In an in-app browser it offers the way out.
   Safari and Firefox hand a page no install, so there it says in a line where theirs is. */
const ASK_HOW = {
  'ios-other': 'In your browser, tap Share, then Add to Home Screen.',
  'android-chrome': 'Tap Chrome’s three dots at the top right, then Install and create shortcut (or Add to Home screen), then Install.',
  samsung: 'Tap the menu at the bottom right, then Add page to, then Install as web app (or Home screen).',
  'firefox-android': 'Tap Firefox’s three dots, then More, then Add app to Home screen. It may say Install.',
  'mac-safari': 'In the menu bar, choose File, then Add to Dock.',
};
/** Safari's line, by where this iPhone or iPad has its Share button. */
function howInSafari() {
  const k = sheetOf('ios-safari');
  const under = k === 'ios-safari' ? ' (it may be under the three lines by the address)' : k === 'ios-26' ? ' (it may be under \u2022\u2022\u2022)' : '';
  return 'In Safari, tap Share' + under + (/old/.test(k) ? '' : ', then View More') + ', then Add to Home Screen.';
}
/* Only Chromium tells a page that the app is installed. Elsewhere a second copy would start empty, as an installed
   one on Apple has storage of its own: so there the popup also says what to do if the app is there, and takes the
   reader's word ("I already have it",
   180 days). */
const ASK_HAVE = {
  'ios-safari': 'Already on your Home Screen? Open it there. Adding it again makes a second copy that starts empty.',
  'ios-other': 'Already on your Home Screen? Open it there. Adding it again makes a second copy that starts empty.',
  'mac-safari': 'Already in your Dock? Open it there. Adding it again makes a second copy that starts empty.',
  'android-chrome': 'Already on your Home screen? Open it there.',
  samsung: 'Already on your Home screen? Open it there.',
  'firefox-android': 'Already on your Home screen? Open it there.',
};
const POPUP_DELAY_MS = 1500;
/* Chromium hands its install event over some seconds after the page is up: it waits this long for the button. */
const POPUP_EVENT_WAIT_MS = 8000;
/* A driven browser (the walks) isn't asked: the popup would lie over what they photograph. A walk that wants it sets
   window.__votInstallPopup = true. */
const _driven = () => typeof navigator !== 'undefined' && navigator.webdriver === true
  && /** @type {any} */ (globalThis).__votInstallPopup !== true;
/* what the browser says of an installed app here; null until it answers */
let _related = /** @type {boolean | null} */ (null);
function _askRelated() {
  const nav = /** @type {any} */ (typeof navigator !== 'undefined' ? navigator : null);
  if (!nav || typeof nav.getInstalledRelatedApps !== 'function') return Promise.resolve(null);
  try {
    return Promise.resolve(nav.getInstalledRelatedApps()).then(
      (/** @type {any} */ apps) => { _related = Array.isArray(apps) ? apps.length > 0 : null; return _related; },
      () => null,
    );
  } catch (_e) { return Promise.resolve(null); }
}
const _standalone = () => {
  const g = /** @type {any} */ (globalThis);
  return !(g.PlatformBridge && g.PlatformBridge.isAndroid)
    && !!(g.StorageHealth && typeof g.StorageHealth._isStandalone === 'function' && g.StorageHealth._isStandalone());
};
const _eventMayCome = (/** @type {string | null} */ f) => f === 'android-chrome' || f === 'samsung' || f === 'desktop';
let _popupSeen = false;

/**
 * After Install on a phone, however it was started: what the phone asks next and where the icon lands, once.
 * @param {(flow: string) => void} show the caller's own setStepsFor
 */
function _tellAfter(show) {
  if (_afterTold) return;
  _afterTold = true;
  _popupSeen = true;
  _noteInstalled();
  show('android-after');
}

/** The tour or another dialog has the screen. */
function _screenTaken() {
  const g = /** @type {any} */ (globalThis);
  try { if (g.TourController && g.TourController.getState().active) return true; } catch (_e) { /* no tour on this page */ }
  try { if (g.modalRegistry && g.modalRegistry.isAnyOpen()) return true; } catch (_e) { /* no registry on this page */ }
  return typeof document !== 'undefined' && !!document.querySelector('[aria-modal="true"]');
}

/**
 * This page for the phone's own browser, from inside another app's: an intent link for Chrome, x-safari-https for
 * Safari. Where the
 * in-app browser doesn't follow them, the popup's words say what to tap.
 * @param {string} flow @param {string} here
 */
export function ownBrowserUrl(flow, here) {
  const url = String(here || '').split('#')[0];
  if (flow === 'in-app-ios') return 'x-safari-' + url;
  const scheme = /^http:/.test(url) ? 'http' : 'https';
  return 'intent://' + url.replace(/^https?:\/\//, '') + '#Intent;scheme=' + scheme + ';package=com.android.chrome;end';
}

/** @param {{ screen: string }} props */
export function InstallPopup({ screen }) {
  React.useSyncExternalStore(subscribeInstall, hasInstallPrompt);
  const [kind, setKind] = React.useState(/** @type {string | null} */ (null));
  const [stepsFor, setStepsFor] = React.useState(/** @type {string | null} */ (null));
  React.useSyncExternalStore(subscribeUnasked, unaskedVersion);
  const flow = _flow();
  const offer = flow;   // every browser with a way to install: a button where the browser gives one, a line where not
  // Due: earned and not resting. Shown on Home only; while it is due, the plan offer and the tip wait.
  const engaged = earned({ firstRun: isFirstRunSession(), finished: finishedReadings(), laterDay: readOnEarlierDay() });
  const wanted = !kind && !_popupSeen && !!offer && !_driven()
    && shouldOffer(_readState(), { flow: offer, engaged, shownThisSession: false, now: Date.now() });
  const due = wanted && screen === 'home' && canShow('install', { pause: true });
  React.useEffect(() => { want('install', wanted); }, [wanted]);
  // Asks the browser once whether the app is installed; a run from the icon is written down, for a tab of the same
  // browser.
  React.useEffect(() => {
    let live = true;
    _askRelated().then((related) => {
      if (live && _standalone()) _writeState(markStandalone(_readState(), Date.now(), related == null ? undefined : related));
    });
    return () => { live = false; };
  }, []);
  React.useEffect(() => {
    if (!due) return undefined;
    const t = setTimeout(() => {
      if (_popupSeen || _screenTaken()) return;   // the next arrival on Home asks instead
      if (seemsInstalled(_readState(), { now: Date.now(), related: _related, hasPrompt: hasInstallPrompt(), android: _isAndroid(), flow: offer })) { want('install', false); return; }
      if (!claim('install', { pause: true })) return;
      _popupSeen = true;
      _writeState(noteShown(_readState(), Date.now()));
      setKind(offer);
    }, _eventMayCome(offer) ? POPUP_EVENT_WAIT_MS : POPUP_DELAY_MS);
    return () => clearTimeout(t);
  }, [due, offer]);
  // It belongs to Home: when the screen changes it goes, and that is no answer.
  React.useEffect(() => { if (screen !== 'home') setKind(null); }, [screen]);
  /* An install from Chrome's own menu only fires appinstalled: on a phone the same "Almost done" follows. */
  const installed = React.useSyncExternalStore(subscribeInstall, wasInstalled);
  React.useEffect(() => {
    if (!installed || _standalone()) return;
    setKind(null);
    if (_isAndroid()) _tellAfter(setStepsFor);
    else _noteInstalled();
  }, [installed]);
  // The event arrived while the popup was describing the menu: it gets its button.
  const shown = kind && _eventMayCome(kind) && flow === 'prompt' ? 'prompt' : kind;

  const later = React.useCallback(() => { _writeState(dismiss(_readState(), 'later', Date.now())); setKind(null); }, []);
  const have = React.useCallback(() => { _writeState(dismiss(_readState(), 'have', Date.now())); setKind(null); }, []);
  const install = React.useCallback(async () => {
    setKind(null);
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      // A computer's yes is the install; a phone's isn't yet an icon.
      if (_isAndroid()) _tellAfter(setStepsFor);
      else _noteInstalled();
    } else if (outcome === 'dismissed') _writeState(dismiss(_readState(), 'later', Date.now()));
    else setStepsFor(PROMPT_FALLBACK());
  }, []);

  if (stepsFor && STEPS[/** @type {keyof typeof STEPS} */ (stepsFor)]) {
    return <InstallSteps flow={/** @type {keyof typeof STEPS} */ (stepsFor)} onDone={() => setStepsFor(null)} onClose={() => setStepsFor(null)} />;
  }
  return shown ? <InstallAsk kind={shown} onInstall={install} onLater={later} onHave={have} /> : null;
}

const BANNER_DELAY_MS = 800;
/** How long the banner stands unanswered; Chrome's own goes after about ten seconds. */
export const BANNER_STAYS_MS = 12000;
const DAY_MS = 86400000;

/**
 * The icon, the name, Install and a close, by itself as the app opens; at most once a day. The close counts as the
 * popup's Not now.
 */
export function InstallBanner() {
  const ready = React.useSyncExternalStore(subscribeInstall, hasInstallPrompt);
  const [up, setUp] = React.useState(false);
  const [stepsFor, setStepsFor] = React.useState(/** @type {string | null} */ (null));
  React.useEffect(() => {
    if (!ready || _popupSeen || _driven() || _flow() !== 'prompt') return undefined;
    let t = 0, live = true;
    const show = () => {
      const s = _readState(), now = Date.now();
      if (!live || _popupSeen) return;
      if (now - (s.bannerAt || 0) < DAY_MS || !shouldOffer(s, { flow: 'prompt', engaged: true, shownThisSession: false, now })) return;
      if (seemsInstalled(s, { now, related: _related, hasPrompt: true, android: _isAndroid(), flow: 'prompt' })) return;
      if (_screenTaken()) { t = window.setTimeout(show, 2000); return; }
      _popupSeen = true;
      _writeState(Object.assign({}, s, { bannerAt: now }));
      setUp(true);
    };
    _askRelated().then(() => { if (live) t = window.setTimeout(show, BANNER_DELAY_MS); });
    return () => { live = false; clearTimeout(t); };
  }, [ready]);
  React.useEffect(() => {
    if (!up) return undefined;
    const t = setTimeout(() => setUp(false), BANNER_STAYS_MS);
    return () => clearTimeout(t);
  }, [up]);
  const later = () => { _writeState(dismiss(_readState(), 'later', Date.now())); setUp(false); };
  const install = async () => {
    setUp(false);
    const outcome = await promptInstall();
    if (outcome === 'accepted') { if (_isAndroid()) _tellAfter(setStepsFor); else _noteInstalled(); }
    else if (outcome === 'dismissed') _writeState(dismiss(_readState(), 'later', Date.now()));
    else setStepsFor(PROMPT_FALLBACK());
  };
  if (stepsFor) return <InstallSteps flow={/** @type {keyof typeof STEPS} */ (stepsFor)} onDone={() => setStepsFor(null)} onClose={() => setStepsFor(null)} />;
  if (!up) return null;
  return ReactDOM.createPortal(
    <div className="install-banner" role="region" aria-label="Install VOTReader">
      <img src="icons/icon-192.png" alt="" width="40" height="40" />
      <span className="install-banner-words"><b>Install VOTReader</b><span>{typeof location !== 'undefined' ? location.host : ''}</span></span>
      <button type="button" className="install-banner-go" onClick={install}>Install</button>
      <button type="button" className="install-banner-x" onClick={later} aria-label="Not now"><UiIcon name="x" size="sm" /></button>
    </div>,
    document.body,
  );
}

/**
 * The icon, one line, and Install (or the way out of an in-app browser) with Not now; else where the browser keeps its
 * own, with Got
 * it and "I already have it".
 * @param {{ kind: string, onInstall: () => void, onLater: () => void, onHave: () => void }} props
 */
function InstallAsk({ kind, onInstall, onLater, onHave }) {
  const trapRef = useFocusTrap(true);
  const id = React.useId();
  useModalRegistry({ id: 'install-ask:' + id, dismiss: onLater, active: true });
  const inApp = /^in-app/.test(kind);
  const browser = kind === 'in-app-ios' ? 'Safari' : 'Chrome';
  const how = kind === 'ios-safari' ? howInSafari() : ASK_HOW[/** @type {keyof typeof ASK_HOW} */ (kind)] || null;
  const haveNote = how ? ASK_HAVE[/** @type {keyof typeof ASK_HAVE} */ (kind)] || null : null;
  const computer = _onComputer(kind);
  const line = inApp ? 'This is the browser inside another app, such as Messenger. It can’t install apps. Open VOTReader in ' + browser + ' and install it there.'
    : computer ? 'Put it on this computer. It opens in its own window, like any app.'
      : 'Put it on your home screen. It opens full screen, like any app.';
  return ReactDOM.createPortal(
    <div className="install-steps-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onLater(); }}>
      <div className="install-steps install-ask" ref={trapRef} role="dialog" aria-modal="true" aria-labelledby={'install-ask-title-' + id} data-focus-self="">
        <img className="install-ask-icon" src="icons/icon-192.png" alt="" width="56" height="56" />
        <h2 className="install-steps-title" id={'install-ask-title-' + id}>Install VOTReader</h2>
        <p className="install-steps-intro">{line}</p>
        {how ? <p className="install-ask-how">{how}</p> : null}
        {haveNote ? <p className="install-ask-note install-ask-have-note">{haveNote}</p> : null}
        {inApp ? <p className="install-ask-note">If the button does nothing, tap the three dots at the top of this screen, then Open in {browser}.</p> : null}
        {/* the buttons stay while the words scroll: at the largest text they are taller than a small screen */}
        <div className="install-ask-actions">
          {how ? null : inApp
            ? <a className="install-ask-go" href={ownBrowserUrl(kind, typeof location !== 'undefined' ? location.href : '')}>Open in {browser}</a>
            : <button type="button" className="install-ask-go" onClick={onInstall}>Install</button>}
          <button type="button" className="install-steps-done" onClick={onLater}>{how ? 'Got it' : 'Not now'}</button>
          {haveNote ? <button type="button" className="install-ask-have" onClick={onHave}>I already have it</button> : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Numbered steps, a picture or a video where there is a good one, Done. Nothing for a browser without steps.
 * @param {{ flow: keyof typeof STEPS, onDone: () => void, onClose: () => void }} props
 */
export function InstallSteps({ flow, onDone, onClose }) {
  const sheet = sheetOf(flow);
  const s = STEPS[sheet];
  const video = sheet !== 'desktop' || /Windows/.test(_ua()) ? WATCH[/** @type {keyof typeof WATCH} */ (sheet)] : null;
  const trapRef = useFocusTrap(!!s);
  const id = React.useId();
  /** The pictures that did not come: their steps stand without one. */
  const [lost, setLost] = React.useState(/** @type {(string | null)[]} */ ([]));
  useModalRegistry({ id: 'install-steps:' + id, dismiss: onClose, active: !!s });
  if (!s) return null;
  return ReactDOM.createPortal(
    <div className="install-steps-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {/* Focus to the sheet, not to Done at its foot: that would scroll a tall sheet to its last step. */}
      <div className="install-steps" ref={trapRef} role="dialog" aria-modal="true" aria-labelledby={'install-steps-title-' + id} data-focus-self="">
        <h2 className="install-steps-title" id={'install-steps-title-' + id}>{s.title}</h2>
        <p className="install-steps-intro">{s.intro}</p>
        <ol className="install-steps-list">
          {s.steps.map(([pic, title, note], i) => {
            const src = lost.includes(pic) ? null : pic;
            return (
              <li className={'install-step' + (src ? '' : ' install-step-plain')} key={i}>
                <span className="install-step-num" aria-hidden="true">{i + 1}</span>
                <div className="install-step-text">
                  <div className="install-step-title">{title}</div>
                  {note ? <div className="install-step-note">{note}</div> : null}
                </div>
                {src ? <img className="install-step-pic" src={src} alt="" loading="lazy" onError={() => setLost((l) => [...l, src])} /> : null}
              </li>
            );
          })}
        </ol>
        {video ? <a className="install-steps-watch" href={'https://www.youtube.com/watch?v=' + video} target="_blank" rel="noopener noreferrer">Watch how on YouTube</a> : null}
        <button type="button" className="install-steps-done" onClick={onDone}>Done</button>
      </div>
    </div>,
    document.body,
  );
}
