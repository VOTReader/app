/* useLazyBundles — subscribe App() to every lazily-loaded corpus's load signal
   so its routes re-evaluate the moment a corpus arrives. Each is a
   __makeLazyLoader corpus object on window (the three scripture corpora, plus
   Answers from utils/sync-loaders.js); every access is typeof-guarded so the
   hook is inert when a loader isn't registered (unit tests, or before
   index.html's loader IIFE has run). A hook of its own to keep App() under its
   800-line canary. use-lazy-bundles.test.jsx reads index.html's loaders, so a
   NEW lazy bundle fails until it is taught here. */
import { useStoreVersionByName } from './use-store-version.js';

export function useLazyBundles() {
  // #1: signal the native splash to release the frame the React tree first paints —
  // a DETERMINISTIC app-ready handshake (AppInterface.onAppReady), replacing the
  // hopeful post-onPageFinished delay that could dismiss to a black background on a
  // slow device. This hook is called once at App mount; the trigger lives HERE
  // rather than in a dedicated app.jsx call because app.jsx is at its 800-line
  // canary. requestAnimationFrame ensures a painted frame; onAppReady is a no-op on
  // web (no native splash) + typeof-guarded so this is inert in unit tests.
  React.useEffect(() => {
    const raf = requestAnimationFrame(() => {
      try { if (window.PlatformBridge) window.PlatformBridge.onAppReady(); } catch (_e) { /* best-effort */ }
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  useStoreVersionByName('__bibleCorpus');
  useStoreVersionByName('__matthewCorpus');
  useStoreVersionByName('__votCorpus');
  // Answers Only God Can Give (src/data/answers.js). Its loader is not in
  // index.html: utils/sync-loaders.js creates it as bundle-d evaluates and
  // publishes the corpus here, so it exists before App first subscribes.
  useStoreVersionByName('__answersCorpus');
}
