/* The strip under the bar for trouble with storage; only about REAL danger to data, never what might happen (the
   owner's choice). In this order:
   versionTooNew a newer version has saved here
   libraryElsewhere another tab changed the library (web only)
   dataMissing the library is much smaller than its last snapshot
   READONLY and a failed write this session
   privateModeLikely
   CRITICAL, WARNING running full
   storesDegraded a store refused to open (phone app on a full disk), or is slow
   none of them the offline library's own notice, or nothing */

import { OfflineLibraryBanner, useTopStrip } from './OfflineLibraryBanner.jsx';
import { showToast } from '../../utils/toast.js';
import { openYourData } from '../../utils/your-data-link.js';
import { Notice } from './UiParts.jsx';
import { storeNames } from '../../utils/store-labels.js';
import { deviceCopy } from '../../utils/device-word.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { OfflineAudio } from '../../utils/offline-audio.js';
import { SongKeep } from '../../utils/song-keep.js';

/** ds5 s16.1: a banner action that failed says so; the banner itself stays. Runs fn now (a throw is a rejection). */
function _attempt(/** @type {() => any} */ fn) {
  try { return Promise.resolve(fn()); } catch (e) { return Promise.reject(e); }
}

/** @param {string} text */
function _say(text) {
  try { showToast({ id: 'vot-toast-restore', className: 'vot-toast', text, durationMs: 6000 }); } catch (_e) { /* no document */ }
}

/**
 * @returns {import('../../utils/storage-health.js').StorageHealthReport}
 */
export function useStorageHealth() {
  useStoreVersion(StorageHealth);
  return StorageHealth.getReport();
}

export function StorageHealthBanner() {
  const report = useStorageHealth();
  const held = useHeldDownloadBytes();

  const scenario = _pickScenario(report);
  // cz3: under the nav and taking room there, like the offline strip (it hid Back, Home and Search when fixed over the nav).
  const ref = useTopStrip(!!scenario);
  // Free for the offline library's notice, which draws nothing unless files are missing.
  if (!scenario) return <OfflineLibraryBanner />;

  // Red only when a change is being lost; a private window is plain information.
  const tone = /** @type {'info' | 'warn' | 'danger'} */ (scenario.tone || (scenario.style === 'danger' ? 'danger' : scenario.style === 'amber' ? 'warn' : 'info'));
  const split = scenario.title ? [scenario.title, scenario.text] : _split(scenario.text);
  return (
    <div ref={ref} className={`sh-banner sh-banner-${scenario.style}`}>
      <Notice tone={tone} icon={scenario.icon} title={split[0]} text={split[1]}
        actions={scenario.buttons.map((btn) => ({ label: btn.label, onClick: btn.onClick, kind: btn.kind || (btn.primary ? 'primary' : 'secondary') }))}
        onDismiss={scenario.dismissable ? () => StorageHealth.dismissScenario(scenario.id) : undefined} />
    </div>
  );

  /** "Title. The rest." -> [title, rest]: a notice's one-line title is its first sentence. @param {string} t */
  function _split(t) {
    const m = /^(.+?[.!?])\s+([\s\S]*)$/.exec(t);
    return m ? [m[1].replace(/\.$/, ''), m[2]] : [t.replace(/\.$/, ''), ''];
  }

  /**
   * @param {import('../../utils/storage-health.js').StorageHealthReport} r
   */
  function _pickScenario(r) {
    const { tier, remaining, privateModeLikely, writeFailedThisSession, writeFailKind, storesDegraded, versionTooNew, dataMissing, libraryElsewhere } = r;

    // A NEWER VOTReader saved this data and this build can't open it. First, as it explains all the rest. The data is
    // untouched; the newest build opens it.
    if (versionTooNew) {
      // n6-14: the phone app is installed; on the web a reload fetches the latest.
      const android = typeof PlatformBridge !== 'undefined' && !!PlatformBridge.isAndroid;
      return {
        id: 'newer-version',
        style: 'danger',
        text: android
          ? "A newer version of VOTReader saved your data, so this one can’t open it. Nothing is lost: install the latest version. Until then, changes you make here aren’t saved."
          : "A newer version of VOTReader saved your data, so this one can’t open it. Nothing is lost: reload to get the latest version. Until then, changes you make here aren’t saved.",
        dismissable: false,
        buttons: android ? [] : [{ label: 'Reload', primary: true, onClick: () => { try { window.location.reload(); } catch (_e) { /* nothing more to do */ } } }],
      };
    }

    // Another tab cleared, imported or restored the library. This one's copy is the old one, so its saves are held
    // (utils/other-tabs.js); a reload shows the library as it is now.
    if (libraryElsewhere) {
      return {
        id: 'library-elsewhere',
        style: 'danger',
        text: libraryElsewhere === 'changing'
          ? "Your data is being changed in another tab. Changes you make here aren’t saved. Reload this tab when that is done."
          : "Your data was changed in another tab. Reload to see it. Until then, changes you make here aren’t saved.",
        dismissable: false,
        buttons: [{ label: 'Reload', primary: true, onClick: () => { try { window.location.reload(); } catch (_e) { /* nothing more to do */ } } }],
      };
    }

    if (tier === StorageHealth.TIER.READONLY && writeFailedThisSession) {
      // The cause in plain words: for a closed database, freeing space does nothing.
      if (writeFailKind === 'closed') {
        return {
          id: 'write-failed',
          style: 'danger',
          title: 'Your last change wasn’t saved',
          // lw-engine-17: Back up now keeps what is on screen (the backup no longer needs the closed database).
          text: 'The browser closed this app’s storage. Tap Back up now to keep what is here, then close the app and open it again.',
          dismissable: false,
          buttons: [{ label: 'Back up now', primary: true, onClick: _goExport }],
        };
      }
      return {
        id: 'write-failed',
        style: 'danger',
        title: 'Your last change wasn’t saved',
        text: (writeFailKind === 'other' ? deviceCopy('This phone couldn’t write it.') : 'Storage is full.') + ' Your work is still on the screen, but it is lost if you close the app. Back it up now.',
        dismissable: false,
        buttons: [{ label: 'Back up now', primary: true, onClick: _goExport }, ...(writeFailKind === 'other' ? [] : _makeRoom())],
      };
    }

    // Much smaller than its newest snapshot (utils/data-safety.js). Restore MERGES that back, so nothing made since is
    // lost, and reloads.
    if (dataMissing && !dataMissing.coming && !StorageHealth.isDismissed('data-missing')) {
      return {
        id: 'data-missing',
        style: 'danger',
        text: `Some of your data looks missing. On ${_snapDate(dataMissing.at)} you had ${_what(dataMissing.then)}; now ${_what(dataMissing.now)}. Restore adds back what is missing and keeps everything you have made since.`,
        dismissable: true,
        buttons: [
          // restoreMissing answers its own false paths (ds5 s16.1); a throw is answered here.
          { label: 'Restore', primary: true, onClick: () => { if (typeof DataSafety !== 'undefined') _attempt(() => DataSafety.restoreMissing()).catch(() => _say('Couldn’t restore. Nothing was changed.')); } },
          // The drop was the reader's own (a big delete): stop offering, snapshot what is here now.
          { label: 'Keep it as it is', onClick: () => {
            if (typeof DataSafety === 'undefined') return;
            const failed = () => _say('Kept as it is, but a new copy couldn’t be saved just now. The app will try again.');
            _attempt(() => DataSafety.acceptCurrent()).then((r) => {
              if (r === 'failed') failed();
              else if (r === 'not-loaded') _say('Your data is still loading. Tap Keep it as it is again in a moment.');
            }, failed);
          } },
        ],
      };
    }

    if (privateModeLikely) {
      return {
        id: 'private-mode',
        style: 'danger',
        tone: 'info', icon: 'info',
        title: 'You are in a private window',
        text: 'What you save here is gone when you close it.',
        dismissable: false,
        buttons: [],
      };
    }

    if (tier === StorageHealth.TIER.CRITICAL) {
      var remainText = remaining != null ? formatBytes(remaining) : 'Very little space';
      return {
        id: 'critical',
        style: 'danger',
        tone: 'warn',
        title: 'Storage is almost full',
        text: `${remainText} left. New changes may not be saved. Back up now so nothing is lost.`,
        dismissable: false,
        buttons: [{ label: 'Back up now', primary: true, onClick: _goExport }, ..._makeRoom()],
      };
    }

    if (tier === StorageHealth.TIER.WARNING && !StorageHealth.isDismissed('warning')) {
      var warnRemain = remaining != null ? formatBytes(remaining) : 'Little space';
      return {
        id: 'warning',
        style: 'amber',
        title: 'Storage is running low',
        text: `${warnRemain} left. New notes and voice notes may not be saved.`,
        dismissable: false,
        buttons: [
          { label: 'Back up now', onClick: _goExport },
          { label: 'Not now', kind: 'text', onClick: () => StorageHealth.dismissScenario('warning') },
        ],
      };
    }

    // Last, so it never hides the others; it goes by itself once the store is there. A store whose record is broken
    // won't catch up: it is named, with what happens to new changes, and a backup of the rest is offered.
    const unreadable = storesDegraded && typeof StorageHealth.getStoresUnreadable === 'function' ? StorageHealth.getStoresUnreadable() : [];
    if (unreadable.length) {
      return {
        id: 'storage-unreadable',
        style: 'amber',
        text: deviceCopy('This phone couldn’t read your ' + storeNames(unreadable) + '. New changes to them aren’t kept. The automatic copies still hold the last good version. Back up everything else now.'),
        dismissable: false,
        buttons: [{ label: 'Back up now', onClick: _goExport }],
      };
    }
    // The phone app on a full disk: the database can't open, and waiting won't help. Only once a read was refused; a
    // slow start catches up.
    if (storesDegraded && typeof StorageHealth.storeOpenRefused === 'function' && StorageHealth.storeOpenRefused()
      && typeof StorageHealth.diskNearlyFull === 'function' && StorageHealth.diskNearlyFull()) {
      return {
        id: 'storage-full-open',
        style: 'danger',
        text: deviceCopy('This phone’s storage is full, so your data can’t open. It is still on the phone. Free some space, then close the app and open it again. Changes you make before then aren’t kept.'),
        dismissable: false,
        buttons: [],
      };
    }
    // Refused, not slow (Chrome on a full phone). What he adds is only in the open app. Android Chrome opens it again
    // only after a restart, so back up first, then open it again.
    if (storesDegraded && typeof StorageHealth.storeOpenRefused === 'function' && StorageHealth.storeOpenRefused()) {
      return {
        id: 'storage-cannot-open',
        style: 'danger',
        text: deviceCopy('Your data couldn’t open: this phone’s storage may be full. What you add now isn’t saved, so tap Back up now to keep it in a file. Then free some space, close the app and open it again.'),
        dismissable: false,
        buttons: [{ label: 'Back up now', onClick: _goExport }],
      };
    }
    if (storesDegraded) {
      return {
        id: 'storage-slow',
        style: 'amber',
        text: 'Your data is still opening. Wait with changes until it is here.',
        dismissable: false,
        buttons: [],
      };
    }

    return null;
  }

  /** @param {number} at */
  function _snapDate(at) {
    try { return new Date(at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }); } catch (_e) { return 'an earlier day'; }
  }

  /** The counts that matter, in words: "55 highlights, 6 notes, 627 read marks". @param {any} m */
  function _what(m) {
    const parts = [];
    const add = (n, one, many) => { if (n) parts.push(n + ' ' + (n === 1 ? one : many)); };
    add(m.highlights, 'highlight', 'highlights');
    add(m.notes, 'note', 'notes');
    add(m.links, 'link', 'links');
    add(m.bookmarks, 'bookmark', 'bookmarks');
    add(m.journal, 'journal entry', 'journal entries');
    add(m.readMarks, 'read mark', 'read marks');
    return parts.length ? parts.join(', ') : 'nothing saved';
  }

  // "Back up now" goes to Your data, where that button is first.
  function _goExport() { openYourData(); }

  /**
   * Our own downloads go before his words: On this phone, where each Remove asks; only when there is something to
   * remove.
   */
  function _makeRoom() {
    const open = /** @type {any} */ (window).__openDownloads;
    if (!(held > 0) || typeof open !== 'function') return [];
    return [{ label: 'Make room', onClick: () => open({ tab: 'phone' }, '') }];
  }
}

/** Bytes of recordings and kept songs on this phone, kept current; 0 where this app keeps no downloads. */
function useHeldDownloadBytes() {
  const off = OfflineAudio;
  useStoreVersion(off);
  useStoreVersion(SongKeep);
  if (!off.available()) return 0;
  return (off.totalBytes() || 0) + SongKeep.bytesOf(SongKeep.keptIds());
}
