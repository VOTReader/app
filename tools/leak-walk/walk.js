/* Page-side walker for tools/leak-walk.mjs (leak hunt, 2026-11-01).
   window.__walk.legs: one function per journey; each starts at Home, opens a screen
   (or a reader tab) the way a reader does, by clicking what is on screen, and goes
   back Home. cycle(name) runs one; it resolves true when every step found its target. */
(function () {
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  /** What a reader can press now: not a page kept under another one. */
  function btns() {
    return [].slice.call(document.querySelectorAll('button,[role="button"],a,[role="tab"]')).filter(function (e) { return !e.closest('[inert],[aria-hidden="true"]'); });
  }
  function click(re) {
    var el = btns().find(function (e) {
      var t = (e.textContent || '') + ' ' + (e.getAttribute('aria-label') || '') + ' ' + (e.title || '');
      return re.test(t) && (e.textContent || '').length < 120;
    });
    if (el) { el.click(); return true; } return false;
  }
  /** Home: the Read page's own cards stand on the screen. */
  function onHome() { return btns().filter(function (b) { return /^Prophetic Letters|^Holy Scripture/.test(b.textContent || ''); }).length === 2; }
  async function home() {
    for (var a = 0; a < 6; a++) {
      if (onHome()) return true;
      if (typeof window.__goHome === 'function') { window.__goHome(); await sleep(250); continue; }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(250);
    }
    return onHome();
  }
  async function seq(steps) {
    if (!(await home())) return false;
    for (var i = 0; i < steps.length; i++) {
      var s = steps[i];
      if (typeof s === 'function') { var r = await s(); if (r === false) return false; }
      else if (!click(s)) { window.__walkMiss = String(s); return false; }
      await sleep(350);
    }
    await sleep(300);
    await home();
    await sleep(200);
    return true;
  }
  var legs = {};
  window.__walk = { legs: legs, home: home, click: click, sleep: sleep, seq: seq,
    cycle: async function (name) { try { return await legs[name](); } catch (e) { window.__walkErr = String(e); return false; } },
    texts: function () { return btns().map(function (b) { return (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 60); }).filter(Boolean); } };
})();
/* The journeys, by the words on today's pages. A step that finds nothing ends its leg, and the
   walk exits 1 with the step's words: put today's words here in the commit that changes a label. */
(function () {
  var w = window.__walk, L = w.legs, S = w.seq;
  var LETTERS = /^Prophetic Letters/, BIBLE = /^Holy Scripture/, STUDIES = /^Study Editions/;
  var LISTEN = /^Listen/, YOURS = /^Yours/, QUICK = /Quick settings/, TABS = /Open tabs/;
  L.volumeLetter = function () { return S([LETTERS, /^Volume One/, /^A Word of Warning/]); };
  L.letterNext = function () { return S([LETTERS, /^Volume Two/, /The Wide Path/, /Next letter:/]); };
  L.wtlb = function () { return S([LETTERS, /^Words To Live By: Part One/, /Introduction/]); };
  L.garden = function () { return S([/^The Garden/]); };
  L.bible = function () { return S([BIBLE, /^New Testament/, /^Mark\b/, /^Chapter 3/]); };
  L.scriptureWeb = function () { return S([/^Scripture Web/]); };
  L.answers = function () { return S([/^Topics & Doctrines/, /^Start here/]); };
  L.studies = function () { return S([STUDIES, /^Purity/, /^Part One/]); };
  L.matthewStudy = function () { return S([STUDIES, /New Testament Study Bible/, /^Chapter 1/]); };
  L.search = function () { return S([/^\s*\S?\s*Search\b/, function () { w.click(/Clear search/); return true; }, function () { var q = document.querySelector('.srch-quick-chip'); if (q) q.click(); return !!q; }]); };   // the suggestions change every six hours
  L.audioLib = function () { return S([LISTEN, /^The Volumes of Truth/, /^Volume One/]); };
  L.audioBible = function () { return S([LISTEN, /^The Bible/, /^KJV/]); };
  L.songs = function () { return S([LISTEN, /^Songs of The Volumes/]); };
  L.downloads = function () { return S([LISTEN, /^Downloads/]); };
  L.notes = function () { return S([YOURS, /^Notes/]); };
  L.links = function () { return S([YOURS, /^Links/]); };
  L.journal = function () { return S([YOURS, /^Journal/]); };
  L.bookmarks = function () { return S([YOURS, /^Bookmarks/]); };
  L.highlights = function () { return S([YOURS, /^Highlights/]); };
  L.progress = function () { return S([YOURS, /^Progress/]); };
  L.plans = function () { return S([YOURS, /^Reading plans/]); };
  L.settings = function () { return S([QUICK, /^Settings/]); };
  L.history = function () { return S([QUICK, /^History/]); };
  L.about = function () { return S([QUICK, /^Settings/, /^About VOTReader/]); };

  /** The tabs page's own buttons, by what they are called aloud. */
  var named = function (re) { return [].slice.call(document.querySelectorAll('button')).filter(function (b) { return re.test(b.getAttribute('aria-label') || ''); }); };
  var CLOSE = /^Close /, CARD = /\. Tab \d+ of \d+$/;
  L.tabOpenClose = function () {
    return S([TABS, /New tab/, LETTERS, /^Volume Three/, /^Letter 1Deceptions/, TABS,
      function () { var c = named(CLOSE); if (c.length < 2) return false; c[c.length - 1].click(); return true; }]);
  };
  // to the one tab and back to the other, so a round ends where it began
  L.tabSwitch = async function () {
    if (!(await w.home())) return false;
    w.click(TABS); await w.sleep(350);
    // needs a second tab: make one once
    if (named(CARD).length < 2) {
      for (var s of [/New tab/, LETTERS, /^Volume Two/, /The Wide Path/, TABS]) { if (!w.click(s)) { window.__walkMiss = String(s); return false; } await w.sleep(400); }
    }
    for (var at of [1, 0]) {
      if (!named(CARD).length) { w.click(TABS); await w.sleep(400); }
      if (named(CARD).length < 2) return false;
      named(CARD)[at].click(); await w.sleep(500);
    }
    return true;
  };
})();
