/* The bar of every screen drawn through ScreenLayout: back and Home, the optional reading arrows, the icons at the
   right (NavButtons). Called as a plain FUNCTION, `LibraryNav({…})`, so it must never hold hooks. ScreenLayout adds
   ResumeReadingNavBtn and TabsNavBtn itself.
   Don't "clean up":
   - the back button's two classes: `nav-home` (its margin-right:auto keeps the icons at the right) and `nav-back-icon`
   (its 44 px);
   - HomeBtn's title="Home", and NavButtons' "Settings" / "History" / "Search": app.css selects on them.
   Options:
   onBack, backLabel the destination's NAME: title "← X", read as "Back to X"
   backTitle an old raw string for both (backLabel wins)
   hideBack no back button (the home screen)
   showHome false leaves HomeBtn out
   onHomeBefore before going Home (an overlay closes itself first)
   leftExtras / rightExtras anything at either side of the icons
   arrows { onPrev, onNext, prevDisabled, nextDisabled, prevTitle, nextTitle, prevLabel, nextLabel }
   reading NavButtons' reading flag
   chapterBookmark { hlKey, label } → ChapterBookmarkBtn
   hide ['settings'|'history'|'search'|'theme']
   onSettings / onHistory / onSearch / theme / onThemeChange */

import { UiIcon } from './UiIcon.jsx';

export function LibraryNav(opts) {
  opts = opts || {};
  // backLabel names the destination, backTitle is the old raw string; backLabel wins.
  const raw = opts.backTitle || "Back";
  const backTitle = opts.backLabel ? "← " + opts.backLabel : raw;
  const backAria = opts.backLabel ? "Back to " + opts.backLabel : raw;
  const arrows = opts.arrows;
  return (
    <>
      {opts.hideBack ? null : (
        <button
          className="nav-home nav-back-icon bar-back"
          onClick={opts.onBack}
          title={backTitle}
          aria-label={backAria}
        >
          <UiIcon name="back" />
        </button>
      )}
      {opts.showHome === false ? null : <HomeBtn beforeGo={opts.onHomeBefore || null} />}
      {opts.leftExtras || null}
      {arrows ? (
        <div className="nav-arrows">
          <button
            className="nav-arrow-btn"
            disabled={!!arrows.prevDisabled}
            onClick={arrows.onPrev}
            title={arrows.prevTitle || "Previous"}
            aria-label={arrows.prevLabel || arrows.prevTitle || "Previous"}
          ><UiIcon name="back" size="sm" /></button>
          <button
            className="nav-arrow-btn"
            disabled={!!arrows.nextDisabled}
            onClick={arrows.onNext}
            title={arrows.nextTitle || "Next"}
            aria-label={arrows.nextLabel || arrows.nextTitle || "Next"}
          ><UiIcon name="chev" size="sm" /></button>
        </div>
      ) : null}
      <NavButtons
        onSettings={opts.onSettings}
        onHistory={opts.onHistory}
        onSearch={opts.onSearch}
        theme={opts.theme}
        onThemeChange={opts.onThemeChange}
        reading={opts.reading}
        chapterBookmark={opts.chapterBookmark}
        hide={opts.hide}
      />
      {opts.rightExtras || null}
    </>
  );
}
