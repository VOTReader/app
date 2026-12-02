/* ═══════════════════════════════════════════════════════════════
   JOURNAL STYLES — self-contained CSS injection
   ═══════════════════════════════════════════════════════════════
   Global-scope module. Concatenates with index.html via <script src>.
   Injects all journal-related CSS into a dedicated <style> element so
   the feature is segregated from the main CSS template literal.
   Inherits color/font tokens (--gold, --cream-dim, --bg, --font-cinzel,
   etc.) from the main stylesheet — does NOT redefine them.

   All journal classes are prefixed `jrn-` to prevent collisions with
   existing app CSS.
═══════════════════════════════════════════════════════════════ */

(function injectJournalStyles() {
  if (document.getElementById('jrn-styles')) return;

  var rules = [];
  function R(s) { rules.push(s); }

  // Library tile (Journal becomes active)
  R('.library-tile.jrn-active { cursor: pointer; }');

  // Hub screen
  // W2b (mock v2 l-jrn): the hub is a .lib-screen; Segmented, ListSearch, ListLine and EmptyState draw from app.css.
  R('.jrn-hub { padding-bottom: 96px; }');
  R('.jrn-hub .ui-seg { margin-top: var(--sp-1); }');
  R('.jrn-hub .jrn-search { margin-top: 12px; }');
  R('.jrn-list { display: flex; flex-direction: column; gap: var(--sp-2); }');
  R('.jrn-card { position: relative; background: var(--surface-1); border-radius: var(--r-card); padding: 14px 48px 14px var(--card-pad); cursor: pointer; }');
  R('.jrn-card:active { background: var(--surface-2); }');
  R('.jrn-card-open { outline-offset: 2px; }');
  R('.jrn-card-title { margin: 0; font-family: var(--font-serif); font-size: var(--ts-headline); font-weight: 600; line-height: var(--lh-headline); color: var(--text-1); overflow-wrap: anywhere; }');
  R('.jrn-card-title.untitled { font-style: italic; color: var(--text-2); }');
  R('.jrn-card-preview { margin: var(--sp-1) 0 0; font-family: var(--font-serif); font-size: var(--ts-body); line-height: 1.45; color: var(--text-2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }');
  R('.jrn-card-snippet { -webkit-line-clamp: 3; }');
  R('.jrn-card-snippet mark { background: var(--accent-soft); color: inherit; border-radius: 2px; padding: 0 1px; }');
  R('.jrn-card-hit-where { color: var(--text-2); font-style: italic; }');
  R('.jrn-card-date { display: block; margin-top: 6px; font-family: var(--font-ui); font-size: var(--ts-meta); line-height: var(--lh-meta); color: var(--text-2); }');
  R('.jrn-card-pin-inline { display: inline-block; width: 0.8rem; height: 0.8rem; vertical-align: -0.1rem; margin-right: 0.35rem; color: var(--accent); }');
  R('.jrn-card-mood { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 0.45rem; vertical-align: 0.05rem; background: var(--accent); }');
  R('.jrn-card-mood.silver { background: #b8b8b8; }');
  R('.jrn-card-mood.deep { background: #a8543f; }');
  R('.jrn-card-mood.quiet { background: #6b8593; }');
  R('.jrn-card-menu-btn { position: absolute; top: 6px; right: 4px; width: var(--tap); height: var(--tap); border: 0; border-radius: 50%; background: transparent; color: var(--text-2); display: flex; align-items: center; justify-content: center; cursor: pointer; }');
  R('.jrn-card-menu-btn:active { background: var(--surface-2); }');
  R('.jrn-card-attachments { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }');
  R('.jrn-attach { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: var(--r-pill); background: var(--surface-2); font-family: var(--font-ui); font-size: var(--ts-label); color: var(--text-2); }');
  R('.jrn-tags { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 6px; }');
  R('.jrn-tag { color: var(--accent); font-style: italic; font-family: var(--font-serif); font-size: var(--ts-value); }');
  R('.jrn-empty { padding: 60px 30px; text-align: center; }');
  R('.jrn-empty-title { font-family: var(--font-serif); color: var(--text-1); font-size: var(--ts-sheet); margin-bottom: 12px; }');
  R('.jrn-empty-hint { font-family: var(--font-ui); color: var(--text-2); font-size: var(--ts-value); line-height: 1.5; max-width: 320px; margin: 0 auto; }');
  // The delete sheet (l-jdel): a three-part step bar, the entry, the step's sentence.
  R('.jrn-del-steps { display: flex; gap: 6px; margin: 2px 0 14px; }');
  R('.jrn-del-steps i { flex: 1; height: 3px; border-radius: 2px; background: var(--surface-3); }');
  R('.jrn-del-steps i.is-on { background: var(--tone-danger); }');
  R('.jrn-del-sheet .jrn-tripledel-question { margin: 12px 2px 4px; font-family: var(--font-ui); font-size: var(--ts-meta); line-height: var(--lh-meta); color: var(--text-2); }');
  R('.jrn-rename-input { width: 100%; background: var(--bg3); border: 1px solid var(--gold); color: var(--cream); font-family: var(--font-cinzel); font-size: var(--fs-16); padding: 8px 14px; border-radius: 6px; outline: none; text-transform: uppercase; letter-spacing: 0.04em; }');
  R('body.light .jrn-rename-input { background: white; color: #2a2520; }');

  // Editor screen — single body surface, title-only header, no inline + icons
  R('.jrn-editor { display: flex; flex-direction: column; flex: 1; padding-bottom: calc(96px + env(safe-area-inset-bottom)); }');
  R('.jrn-editor-meta { padding: 18px 22px 4px 44px; }');
  // Entry date under the editor title — same quiet eyebrow the viewer shows,
  // so the editor reads as the same document, not a different place.
  R('.jrn-blocks { padding: 6px 18px 24px; display: flex; flex-direction: column; gap: 0; }');
  R('.jrn-body-surface { min-height: 65vh; cursor: text; }');
  R('.jrn-block { position: relative; padding: 0; }');
  // Auto-growing textareas — CSS grid replica, NO JS measuring. The wrapper
  // renders the live value invisibly in ::after; replica + textarea share one
  // grid cell, so the cell (and the textarea stretched into it) is exactly as
  // tall as the text at all times. The old per-render height:auto→scrollHeight
  // JS resize forced a layout at the COLLAPSED height on every render, which
  // clamped the scroller's scrollTop on long entries — the Android "scroll
  // keeps jerking while editing" glitch. Layout-affecting typography lives on
  // the WRAPPER (both children inherit it) so the two can never drift.
  R('.jrn-grow { display: grid; width: 100%; }');
  R('.jrn-grow::after { content: attr(data-rep) " "; visibility: hidden; pointer-events: none; }');
  R('.jrn-grow::after, .jrn-grow > textarea { grid-area: 1 / 1 / 2 / 2; font: inherit; letter-spacing: inherit; text-transform: inherit; white-space: pre-wrap; overflow-wrap: break-word; box-sizing: border-box; width: 100%; min-width: 0; border: none; margin: 0; padding: 4px; overflow: hidden; }');
  R('.jrn-grow > textarea { resize: none; }');
  R('.jrn-grow-p { font-family: var(--font-garamond); font-size: var(--fs-16); line-height: 1.65; }');
  R('.jrn-grow-h2 { font-family: var(--font-cinzel); font-size: var(--fs-18); font-weight: 600; line-height: 1.65; text-transform: uppercase; letter-spacing: 0.05em; }');
  R('.jrn-grow-quote { font-family: var(--font-garamond); font-style: italic; font-size: var(--fs-16); line-height: 1.6; }');
  R('.jrn-grow-quote::after, .jrn-grow-quote > textarea { padding: 2px 0; }');
  R('.jrn-block-textarea { background: none; color: var(--cream-dim); outline: none; border-radius: 4px; transition: background 0.15s; min-height: 28px; }');
  R('body.light .jrn-block-textarea { color: #3a3528; }');
  R('.jrn-block-textarea.h2 { color: var(--gold); }');
  R('.jrn-block-quote { border-left: 3px solid var(--gold); padding: 10px 0 10px 18px; margin: 4px 0; }');
  R('.jrn-block-quote textarea { background: none; color: var(--cream); outline: none; }');
  R('body.light .jrn-block-quote textarea { color: #2a2520; }');
  R('.jrn-block-quote-cite { width: 100%; background: none; border: none; outline: none; font-family: var(--font-cinzel); font-size: var(--fs-10); text-transform: uppercase; letter-spacing: 0.08em; color: var(--gold-dim); margin-top: 8px; }');
  // id-datasafe2 161: the B / I / Scripture row under a block holding a selection.
  R('.jrn-fmt-row { display: flex; gap: 6px; margin-top: 6px; }');
  R('.jrn-fmt-btn { min-width: 44px; min-height: 44px; padding: 0 12px; border-radius: 8px; background: var(--bg3); border: 1px solid var(--gold-border); color: var(--gold); font-family: var(--font-body); font-size: var(--fs-14); cursor: pointer; }');
  R('.jrn-fmt-bold { font-weight: 700; }');
  R('.jrn-fmt-italic { font-style: italic; }');
  R('.jrn-fmt-btn:active { background: var(--gold-faint); }');
  R('.jrn-fmt-btn:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }');
  R('.jrn-divider { text-align: center; padding: 16px 0; color: var(--gold); letter-spacing: 1em; font-size: var(--fs-14); user-select: none; }');
  // Media blocks get visual breathing room so they read as inline interrupts
  R('.jrn-block:has(.jrn-embed-image), .jrn-block:has(.jrn-embed-audio), .jrn-block:has(.jrn-embed-letter), .jrn-block:has(.jrn-embed-chapter), .jrn-block:has(.jrn-embed-bookmark), .jrn-block:has(.jrn-embed-note), .jrn-block:has(.jrn-embed-journal), .jrn-block:has(.jrn-embed-verse) { margin: 8px 0; }');

  // Embed cards
  R('.jrn-embed-letter, .jrn-embed-chapter, .jrn-embed-bookmark, .jrn-embed-note, .jrn-embed-journal { background: var(--bg3); border: 1px solid var(--gold-border); border-radius: 8px; padding: 14px 38px 14px 16px; cursor: pointer; position: relative; transition: background 0.15s, border-color 0.15s; }');
  R('body.light .jrn-embed-letter, body.light .jrn-embed-chapter, body.light .jrn-embed-bookmark, body.light .jrn-embed-note, body.light .jrn-embed-journal { background: #f3ecdc; }');
  R('.jrn-embed-letter:hover, .jrn-embed-chapter:hover, .jrn-embed-bookmark:hover, .jrn-embed-note:hover, .jrn-embed-journal:hover { border-color: var(--gold); }');
  // id-datasafe 127: a deleted entry's card is no link: plain cursor, dim title, no hover.
  R('.jrn-embed-journal.is-deleted, .jrn-embed-journal.is-deleted:hover { cursor: default; border-color: var(--gold-border); }');
  R('.jrn-embed-journal.is-deleted .jrn-emb-title { color: var(--cream-dim); font-style: italic; }');
  // Notebook embed — compact row: icon, name, chevron. Tapping opens the
  // notebook's screen in the Notes hub.
  R('.jrn-embed-notebook { display: flex; align-items: center; gap: 12px; background: var(--bg3); border: 1px solid var(--gold-border); border-radius: 8px; padding: 12px 14px; cursor: pointer; transition: background 0.15s, border-color 0.15s; }');
  R('body.light .jrn-embed-notebook { background: #f3ecdc; }');
  R('.jrn-embed-notebook:hover { border-color: var(--gold); background: var(--bg2); }');
  R('.jrn-emb-notebook-icon { width: 34px; height: 34px; border-radius: 8px; background: var(--gold-faint); display: flex; align-items: center; justify-content: center; color: var(--gold); flex-shrink: 0; }');
  R('.jrn-emb-notebook-icon svg { width: 18px; height: 18px; }');
  R('.jrn-emb-notebook-text { flex: 1; min-width: 0; }');
  R('.jrn-emb-notebook-text .jrn-emb-eyebrow { margin-bottom: 2px; }');
  R('.jrn-emb-notebook-text .jrn-emb-title { margin: 0; }');
  R('.jrn-emb-notebook-arrow { color: var(--gold-dim); font-size: var(--fs-20); flex-shrink: 0; }');
  // Shared "this links out" chevron for the stacked cards (letter/chapter/
  // verse/bookmark/note/journal). Vertically centred at the right edge; the
  // cards reserve 38px of right padding so title/body never run under it.
  R('.jrn-emb-arrow { position: absolute; right: 14px; top: 50%; transform: translateY(-50%); color: var(--gold-dim); font-size: var(--fs-20); line-height: 1; pointer-events: none; }');
  R('.jrn-embed-letter:hover .jrn-emb-arrow, .jrn-embed-chapter:hover .jrn-emb-arrow, .jrn-embed-bookmark:hover .jrn-emb-arrow, .jrn-embed-note:hover .jrn-emb-arrow, .jrn-embed-journal:hover .jrn-emb-arrow, .jrn-embed-verse:hover .jrn-emb-arrow { color: var(--gold); }');
  R('.jrn-emb-eyebrow { font-family: var(--font-cinzel); font-size: var(--fs-10); text-transform: uppercase; letter-spacing: 0.08em; color: var(--gold); margin-bottom: 4px; }');
  R('.jrn-emb-title { font-family: var(--font-cinzel); color: var(--cream); font-size: var(--fs-16); font-weight: 500; margin: 0 0 6px; text-transform: uppercase; letter-spacing: 0.04em; }');
  R('body.light .jrn-emb-title { color: #2a2520; }');
  R('.jrn-emb-body { font-family: var(--font-garamond); color: var(--cream-dim); font-size: var(--fs-14); line-height: 1.5; font-style: italic; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }');
  // When .jrn-emb-body is a JrnExpandable container (it adds is-collapsed/
  // is-expanded), JS owns truncation (head + … + Show more). The 2-line
  // clamp + overflow:hidden above would otherwise clip the text AND the
  // "Show more" button — so reset wrapping for the expandable case.
  R('.jrn-emb-body.is-collapsed, .jrn-emb-body.is-expanded { display: block; -webkit-line-clamp: unset; overflow: visible; }');
  R('.jrn-emb-date { position: absolute; top: 12px; right: 14px; font-family: var(--font-cinzel); font-size: var(--fs-10); text-transform: uppercase; letter-spacing: 0.08em; color: var(--gold-dim); }');
  R('.jrn-embed-verse { background: var(--bg3); border: 1px solid var(--gold-border); border-radius: 8px; padding: 14px 38px 14px 16px; position: relative; transition: border-color 0.15s; }');
  R('body.light .jrn-embed-verse { background: #f3ecdc; }');
  R('.jrn-embed-verse[role="button"]:hover { border-color: var(--gold); }');
  R('.jrn-embed-verse .jrn-emb-cite { font-family: var(--font-cinzel); font-size: var(--fs-10); text-transform: uppercase; letter-spacing: 0.1em; color: var(--gold); margin-bottom: 6px; }');
  R('.jrn-embed-verse .jrn-emb-text { font-family: var(--font-garamond); color: var(--cream); font-size: var(--fs-16); line-height: 1.6; }');
  R('body.light .jrn-embed-verse .jrn-emb-text { color: #2a2520; }');
  R('.jrn-embed-verse .vsup { color: var(--gold); font-size: 0.65em; font-family: var(--font-cinzel); vertical-align: super; margin-right: 3px; }');
  // Excerpt-styled body — italicized + opening-quote ornament so picked
  // text reads visually distinct from the title/eyebrow.
  R('.jrn-emb-excerpt { font-style: italic; color: var(--cream); position: relative; padding-left: 12px; }');
  R('body.light .jrn-emb-excerpt { color: #2a2520; }');
  R('.jrn-emb-excerpt::before { content: "\\201C"; position: absolute; left: 0; top: -2px; color: var(--gold); font-family: var(--font-cinzel); font-size: var(--fs-20); line-height: 1; }');

  // Quote body in the viewer — italic + matching size, used both for short
  // quotes and the JrnExpandable wrapper of long ones.
  R('.jrn-block-quote-body { font-style: italic; color: var(--cream); font-family: var(--font-garamond); font-size: var(--fs-16); line-height: 1.6; }');
  R('body.light .jrn-block-quote-body { color: #2a2520; }');

  // Collapse/expand toggle — appears at the end of long quote bodies +
  // card excerpts. Tap toggles between truncated and full text. Stops
  // propagation so it doesn't trigger the parent card's nav click.
  R('.jrn-expand-toggle { background: none; border: none; padding: 0 0 0 6px; color: var(--gold); font-family: var(--font-cinzel); font-size: var(--fs-10); text-transform: uppercase; letter-spacing: 0.08em; cursor: pointer; -webkit-tap-highlight-color: transparent; white-space: nowrap; }');
  R('.jrn-expand-toggle:hover { color: var(--gold-bright); }');
  // n183: a 44 px touch target without moving the text: a transparent hit area around the small label.
  R('.jrn-expand-toggle { position: relative; }');
  R('.jrn-expand-toggle::after { content: ""; position: absolute; left: -6px; right: -8px; top: 50%; height: 44px; transform: translateY(-50%); }');
  R('.jrn-expand-toggle:active { color: var(--gold-dim); }');
  // When expanded, give the body a little breathing room from the toggle
  R('.is-expanded .jrn-expand-toggle { margin-top: 4px; }');
  // ExpandableText's whole-text mode (long journal quotes, v047): the body keeps
  // the whole text, so the collapse is a line clamp; five lines is about the old
  // 240-character preview on a phone. The toggle sits under the body.
  R('.jrn-expand-body.is-clamped { display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; }');
  R('.jrn-expand-body + .jrn-expand-toggle { padding: 4px 0 0; }');

  // Image embed
  R('.jrn-embed-image { border-radius: 10px; overflow: hidden; border: 1px solid var(--gold-border); position: relative; }');
  R('.jrn-embed-image img { width: 100%; display: block; max-height: 420px; object-fit: cover; }');
  R('.jrn-embed-image .jrn-img-caption { padding: 8px 14px; background: var(--bg2); font-family: var(--font-garamond); font-style: italic; font-size: var(--fs-13); color: var(--cream-dim); border: none; width: 100%; outline: none; }');
  R('body.light .jrn-embed-image .jrn-img-caption { background: #f3ecdc; color: #5a4f3d; }');
  // id-datasafe 126: the voice memo's caption field, under its player.
  R('.jrn-aud-caption-input { display: block; box-sizing: border-box; margin-top: 6px; padding: 8px 14px; background: var(--bg2); font-family: var(--font-garamond); font-style: italic; font-size: var(--fs-13); color: var(--cream-dim); border: 1px solid var(--gold-border); border-radius: 8px; width: 100%; outline: none; }');
  R('body.light .jrn-aud-caption-input { background: #f3ecdc; color: #5a4f3d; }');
  R('.jrn-img-delete { position: absolute; top: 8px; right: 8px; background: rgba(0,0,0,0.55); color: var(--cream); width: 28px; height: 28px; border-radius: 50%; border: none; cursor: pointer; z-index: 2; display: flex; align-items: center; justify-content: center; }');
  R('.jrn-img-delete:hover { background: rgba(199, 92, 74, 0.7); }');

  // Audio embed — play left, scrub-waveform middle, optional delete right
  R('.jrn-embed-audio { background: var(--bg3); border: 1px solid var(--gold-border); border-radius: 10px; padding: 12px 14px; display: flex; align-items: center; gap: 12px; position: relative; }');
  R('body.light .jrn-embed-audio { background: #f3ecdc; }');
  R('.jrn-aud-play { width: 38px; height: 38px; border-radius: 50%; background: var(--gold); border: none; color: var(--bg); cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; padding: 0; }');
  R('.jrn-aud-play svg { width: 14px; height: 14px; fill: currentColor; }');
  R('.jrn-aud-body { flex: 1; display: flex; flex-direction: column; gap: 4px; min-width: 0; }');
  R('.jrn-aud-waveform { height: 28px; display: flex; align-items: center; gap: 2px; overflow: hidden; }');
  R('.jrn-aud-waveform .bar { width: 2px; background: var(--gold-dim); border-radius: 1px; flex-shrink: 0; transition: background 0.1s; }');
  R('.jrn-aud-waveform .bar.is-played { background: var(--gold); }');
  R('.jrn-aud-meta { font-family: var(--font-cinzel); font-size: var(--fs-10); text-transform: uppercase; letter-spacing: 0.08em; color: var(--gold-dim); display: flex; justify-content: space-between; gap: 8px; }');
  R('.jrn-aud-delete { position: relative; background: none; border: none; color: var(--gold-dim); width: 32px; height: 32px; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: background 0.12s, color 0.12s; }');
  // 44px effective tap target (WL4 pattern) without growing the 32px visual.
  R('.jrn-aud-delete::after { content: ""; position: absolute; inset: -6px; border-radius: 50%; }');
  R('.jrn-aud-delete svg { width: 16px; height: 16px; }');
  R('.jrn-aud-delete:hover { background: rgba(199, 92, 74, 0.15); color: #c75c4a; }');
  // When the user taps × on an audio block, the standardized ConfirmStrip
  // (.ui-confirm base) replaces the play+body+× row. The parent
  // .jrn-embed-audio already supplies padding + border + bg, so the
  // strip's own padding + min-width are zeroed here and the question
  // text takes the warm-red contextual tint matching .jrn-block-confirm.
  R('.jrn-aud-confirm { padding: 0; min-width: 0; flex: 1; }');
  R('.jrn-aud-confirm .ui-confirm-q { color: var(--tone-danger); }');

  // Viewer
  R('.jrn-viewer { display: flex; flex-direction: column; flex: 1; padding-bottom: 60px; }');
  R('.jrn-viewer-meta { padding: 22px 22px 12px; }');
  R('.jrn-viewer-blocks { padding: 8px 22px 100px; display: flex; flex-direction: column; gap: 12px; }');
  // POL5: the mock's reading text (base.css .read: serif 19/29, --t1), not a 16 px dim line.
  R('.jrn-viewer-blocks .jrn-p { font-family: var(--font-garamond); font-size: calc(var(--fs-16) * 1.1875); line-height: 1.53; color: var(--text-1); margin: 4px 0; }');
  R('.jrn-viewer-blocks .jrn-h2 { font-family: var(--font-cinzel); color: var(--gold); font-size: var(--fs-18); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; margin: 18px 0 4px; }');
  R('.jrn-inline-letter, .jrn-inline-bookmark, .jrn-inline-journal { color: var(--gold); border-bottom: 1px dotted var(--gold-border); cursor: pointer; padding-bottom: 1px; }');
  R('.jrn-inline-letter:hover, .jrn-inline-bookmark:hover, .jrn-inline-journal:hover { color: var(--gold); border-bottom-color: var(--gold); }');
  R('.jrn-inline-ref { color: var(--gold); font-family: var(--font-cinzel); font-size: 0.92em; text-transform: uppercase; letter-spacing: 0.04em; cursor: pointer; padding: 1px 4px; background: var(--gold-faint); border-radius: 3px; margin: 0 1px; }');

  // Inbound chip + sheet
  R('.jrn-inbound-chip { position: relative; }');
  R('.jrn-inbound-chip-badge { position: absolute; top: 2px; right: 2px; min-width: 14px; height: 14px; border-radius: 7px; background: var(--gold); color: var(--bg); font-family: var(--font-cinzel); font-size: var(--fs-10); font-weight: 700; display: flex; align-items: center; justify-content: center; padding: 0 3px; border: 1.5px solid var(--bg); pointer-events: none; }');
  R('.jrn-inbound-list { padding: 6px 14px 20px; display: flex; flex-direction: column; gap: 8px; }');
  R('.jrn-inbound-item { padding: 12px 14px; background: var(--bg3); border-radius: 8px; border: 1px solid var(--border); cursor: pointer; }');
  R('body.light .jrn-inbound-item { background: #f3ecdc; }');
  R('.jrn-inbound-item:hover { border-color: var(--gold-border); }');
  R('.jrn-inbound-title { font-family: var(--font-garamond); font-size: var(--fs-15); color: var(--cream); font-weight: 500; }');
  R('body.light .jrn-inbound-title { color: #2a2520; }');
  R('.jrn-inbound-date { font-family: var(--font-cinzel); font-size: var(--fs-10); text-transform: uppercase; letter-spacing: 0.08em; color: var(--gold-dim); margin-top: 2px; }');
  R('.jrn-inbound-preview { font-family: var(--font-garamond); font-style: italic; color: var(--cream-dim); font-size: var(--fs-13); margin-top: 4px; display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }');

  // Viewer nav buttons — pin icon flips from outlined to filled when pinned.
  R('.jrn-pin-btn { color: var(--gold-dim); transition: color 0.15s; }');
  R('.jrn-pin-btn:hover { color: var(--gold); }');
  R('.jrn-pin-btn.is-pinned { color: var(--gold); }');
  R('.jrn-pin-btn.is-pinned svg { filter: drop-shadow(0 0 4px var(--gold-glow)); }');
  // Gap before the destructive trash button so it can't be fat-fingered
  // from the adjacent pin (both are 44px nav targets, previously flush).
  R('.jrn-del-btn { color: var(--gold-dim); transition: color 0.15s; margin-left: 0.5rem; }');
  R('.jrn-del-btn:hover { color: #c75c4a; }');

  // (Insert-sheet cosmetic grabber ::before RETIRED 2026-08-02 — a pill bar
  // that LOOKS tappable but does nothing is the exact confusion the shared
  // SheetHandle module was built to kill; this sheet's real header already
  // carries ‹ back and × close buttons, so the fake bar just went away.)
  R('.jrn-insert-list { display: flex; flex-direction: column; gap: 1px; }');

  // Library / Note / Journal pickers (sheet shell + LinkPicker-style search)
  R('.jrn-picker-search-row { padding: 8px 14px 6px; }');
  R('.jrn-picker-search { width: 100%; background: var(--bg2); border: 1px solid var(--border); border-radius: 999px; padding: 8px 14px; color: var(--cream); font-family: var(--font-garamond); font-size: var(--fs-14); outline: none; transition: border-color 0.15s; box-sizing: border-box; }');
  R('body.light .jrn-picker-search { background: #f7f2e8; color: #2a2520; border-color: var(--gold-border); }');
  R('.jrn-picker-search:focus { border-color: var(--gold); }');
  R('.jrn-picker-search::placeholder { color: var(--gold-dim); font-style: italic; }');
  R('.jrn-picker-results { padding: 6px 14px 24px; display: flex; flex-direction: column; gap: 4px; max-height: 50vh; overflow-y: auto; }');
  R('.jrn-picker-item { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 8px; cursor: pointer; background: none; border: none; width: 100%; text-align: left; transition: background 0.12s; }');
  R('.jrn-picker-item:hover { background: var(--bg3); }');
  R('body.light .jrn-picker-item:hover { background: #f3ecdc; }');
  R('.jrn-picker-spine { width: 32px; height: 42px; border-radius: 3px; background: var(--gold-faint); border: 1px solid var(--gold-border); display: flex; align-items: center; justify-content: center; font-family: var(--font-cinzel); font-size: var(--fs-10); font-weight: 600; color: var(--gold); text-transform: uppercase; flex-shrink: 0; }');
  R('.jrn-picker-text { flex: 1; min-width: 0; }');
  R('.jrn-picker-label { font-family: var(--font-cinzel); font-size: var(--fs-14); color: var(--gold); text-transform: uppercase; letter-spacing: 0.04em; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }');
  R('.jrn-picker-cat { font-family: var(--font-garamond); font-style: italic; font-size: var(--fs-12); color: var(--cream-dim); margin-top: 2px; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }');
  R('.jrn-picker-empty { padding: 28px 16px; text-align: center; font-family: var(--font-garamond); font-style: italic; color: var(--gold-dim); font-size: var(--fs-14); }');

  // Insert sheet shell — tall enough that pickers do not overflow on phones.
  R('.jrn-insert-sheet { max-height: 80vh; display: flex; flex-direction: column; }');

  // Journal block-picker (drilled into a specific entry)
  R('.jrn-blockpick-header { padding: 8px 18px 4px; display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }');
  R('.jrn-blockpick-title { font-family: var(--font-cinzel); font-size: var(--fs-14); font-weight: 600; color: var(--gold); text-transform: uppercase; letter-spacing: 0.04em; flex: 1; }');
  R('.jrn-blockpick-date { font-family: var(--font-cinzel); font-size: var(--fs-10); text-transform: uppercase; letter-spacing: 0.08em; color: var(--gold-dim); }');
  R('.jrn-blockpick-divider { padding: 14px 18px 6px; font-family: var(--font-cinzel); font-size: var(--fs-10); text-transform: uppercase; letter-spacing: 0.1em; color: var(--gold-dim); border-top: 1px solid var(--gold-border); margin-top: 8px; font-style: italic; }');
  R('.jrn-blockpick-whole .jrn-picker-spine { background: var(--gold); color: var(--bg); border-color: var(--gold); }');

  // Linked-from-journal badge — shown on image/audio blocks that were
  // embedded from another entry, both in editor + viewer surface.
  R('.jrn-linked-badge { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; background: var(--gold-faint); border: 1px solid var(--gold-border); border-radius: 999px; font-family: var(--font-cinzel); font-size: var(--fs-10); text-transform: uppercase; letter-spacing: 0.06em; color: var(--gold); white-space: nowrap; margin-bottom: 8px; }');
  R('.jrn-linked-wrap.is-linked { padding-top: 4px; }');
  R('.jrn-linked-wrap.is-linked > .jrn-excerpt-source { margin-bottom: 6px; padding: 4px 10px; background: var(--gold-faint); border: 1px solid var(--gold-border); border-radius: 999px; display: inline-block; cursor: pointer; font-size: var(--fs-10); }');
  R('.jrn-linked-wrap.is-linked > .jrn-excerpt-source:hover { background: var(--gold-border); }');

  // Journal-excerpt block — text from another entry, rendered as a card
  R('.jrn-embed-journal-excerpt { background: var(--bg3); border: 1px solid var(--gold-border); border-radius: 8px; padding: 12px 16px; position: relative; }');
  R('body.light .jrn-embed-journal-excerpt { background: #f3ecdc; }');
  R('.jrn-embed-journal-excerpt .jrn-excerpt-source { display: inline-block; cursor: pointer; padding: 2px 0 4px; font-size: var(--fs-10); color: var(--gold); }');
  R('.jrn-embed-journal-excerpt .jrn-excerpt-source:hover { color: var(--gold-bright); text-decoration: underline; }');
  R('.jrn-emb-excerpt-body { font-family: var(--font-garamond); color: var(--cream); font-size: var(--fs-16); line-height: 1.6; font-style: italic; }');
  R('body.light .jrn-emb-excerpt-body { color: #2a2520; }');
  R('.jrn-emb-excerpt-body.is-quote::before { content: "\\201C"; color: var(--gold); font-family: var(--font-cinzel); font-size: var(--fs-20); line-height: 1; margin-right: 4px; vertical-align: -4px; }');
  R('.jrn-embed-journal-excerpt.is-heading .jrn-emb-excerpt-body { font-family: var(--font-cinzel); font-style: normal; text-transform: uppercase; letter-spacing: 0.05em; color: var(--gold); font-size: var(--fs-16); }');

  // Unified block delete (×) + inline confirm in the editor
  R('.jrn-block-edit { position: relative; padding-right: 36px; display: flex; flex-direction: column; }');
  R('.jrn-block-del-btn { position: absolute; top: 8px; right: 4px; width: 26px; height: 26px; border-radius: 50%; background: transparent; border: 1px solid transparent; color: var(--gold-dim); cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; opacity: 0.62; transition: opacity 0.12s, color 0.12s, background 0.12s, border-color 0.12s; z-index: 2; }');
  R('.jrn-block-del-btn:hover { opacity: 1; color: #c75c4a; background: rgba(199, 92, 74, 0.12); border-color: rgba(199, 92, 74, 0.45); }');
  R('.jrn-block-del-btn:active { transform: scale(0.92); }');
  R('.jrn-block-del-btn svg { width: 14px; height: 14px; }');
  // 44px effective tap target (WL4 pattern): the visual stays a subtle 26px
  // circle but the hit area meets the touch-target floor.
  R('.jrn-block-del-btn::after { content: ""; position: absolute; inset: -9px; border-radius: 50%; }');
  // Plainness (session 3): TEXT blocks show their delete × as a whisper until
  // the block is engaged — one always-on control per paragraph read as
  // clutter. Media/card blocks (no focus state) keep the default visibility.
  // Sweep item 8 (11-16): a text block's × shows only on the block being written (one x on the page, not one per
  // paragraph); a tap on an unfocused block's corner lands in its text, never on a hidden delete.
  R('.jrn-block-edit.is-text .jrn-block-del-btn { opacity: 0; pointer-events: none; }');
  R('.jrn-block-edit.is-text:focus-within .jrn-block-del-btn { opacity: 0.8; pointer-events: auto; }');
  R('.jrn-block-edit.is-text .jrn-block-del-btn:hover { opacity: 1; }');
  // Every editor block reads as a discrete gold-outlined card. Text, quote and
  // divider blocks (which have no inner embed border of their own) get the same
  // outline the card / image / audio blocks already carry, so the editor is
  // visually uniform — one gold-bordered box per block.
  R('.jrn-block-edit .jrn-block-quote { border: 1px solid var(--gold-border); border-left: 3px solid var(--gold); border-radius: 8px; background: var(--bg3); padding: 10px 14px 10px 15px; }');
  R('body.light .jrn-block-edit .jrn-block-quote { background: #f3ecdc; }');
  // Drag-to-reorder grip — lives in a left gutter (the editor's .jrn-blocks
  // gets padding-left:44px below), the opposite corner from the delete x —
  // the same grab-left / destroy-right separation the tab cards use.
  // touch-action:none = grabbing it never scrolls; the drag starts instantly.
  R('.jrn-editor .jrn-blocks { padding-left: 44px; }');
  R('.jrn-block-drag-btn { position: absolute; top: 6px; left: -38px; width: 26px; height: 26px; border-radius: 50%; background: transparent; border: 1px solid transparent; color: var(--gold-dim); cursor: grab; display: flex; align-items: center; justify-content: center; padding: 0; opacity: 0.62; transition: opacity 0.12s, color 0.12s; z-index: 2; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }');
  R('.jrn-block-drag-btn:hover { opacity: 1; color: var(--gold); }');
  R('body.light :is(.jrn-block-del-btn, .jrn-block-drag-btn) { opacity: 0.8; }');   // LIGHT2: the light gold-dim at .62 read 2.65:1
  R('.jrn-block-drag-btn:active { cursor: grabbing; }');
  R('.jrn-block-drag-btn svg { width: 15px; height: 15px; pointer-events: none; }');
  R('.jrn-block-drag-btn::after { content: ""; position: absolute; inset: -8px; border-radius: 50%; }');
  // Dragged original stays as a dimmed ghost holding its slot; the flying
  // clone follows the finger as a framed card (mirrors the tab-card drag).
  R('.jrn-block.dragging { opacity: 0.25; }');
  R('.jrn-block.drag-flying { position: fixed; z-index: 9999; pointer-events: none; margin: 0; box-sizing: border-box; background: var(--bg2); border: 1px solid var(--gold); border-radius: 10px; box-shadow: 0 18px 40px rgba(0,0,0,0.6), 0 0 26px rgba(200,164,86,0.28); overflow: hidden; }');
  R('body.light .jrn-block.drag-flying { background: white; box-shadow: 0 18px 40px rgba(0,0,0,0.16), 0 0 22px rgba(122,92,16,0.22); }');
  // The standardized ConfirmStrip (.ui-confirm base) is rendered
  // with className="jrn-block-confirm" so it flips to the TOP of the
  // block (order:-1) as a warm-red banner and pushes the block's own
  // content down rather than overlaying it. .ui-confirm already
  // supplies display/align/gap; this rule adds positioning + the
  // contextual red theme; the .ui-confirm-q tint matches the
  // banner color so the question reads as "this will delete content."
  R('.jrn-block-confirm { order: -1; align-self: stretch; padding: 8px 12px; margin: 0 0 10px; background: rgba(199, 92, 74, 0.14); border: 1px solid rgba(199, 92, 74, 0.45); border-radius: 8px; }');
  R('.jrn-block-confirm .ui-confirm-q { color: var(--tone-danger); }');

  // Triple-confirmation banner — entry deletion in the viewer
  R('.jrn-tripledel { margin: 0 18px 12px; padding: 14px 18px; background: rgba(199, 92, 74, 0.08); border: 1px solid rgba(199, 92, 74, 0.45); border-radius: 10px; }');
  R('.jrn-tripledel-step-label { font-family: var(--font-cinzel); font-size: var(--fs-10); text-transform: uppercase; letter-spacing: 0.12em; color: #c75c4a; margin-bottom: 6px; }');
  R('.jrn-tripledel-question { font-family: var(--font-garamond); font-size: var(--fs-15); line-height: 1.4; color: var(--cream); margin-bottom: 12px; }');
  R('body.light .jrn-tripledel-question { color: #2a2520; }');
  R('.jrn-tripledel-cascade { font-family: var(--font-garamond); font-size: var(--fs-13); line-height: 1.45; color: #d98a6a; background: rgba(199, 92, 74, 0.10); border-left: 2px solid rgba(199, 92, 74, 0.55); padding: 8px 12px; margin: -4px 0 12px; border-radius: 0 6px 6px 0; }');
  R('body.light .jrn-tripledel-cascade { color: #a8442f; }');
  R('.jrn-tripledel-input { width: 100%; box-sizing: border-box; background: var(--bg2); border: 1px solid rgba(199, 92, 74, 0.55); color: var(--cream); font-family: var(--font-cinzel); font-size: var(--fs-14); padding: 8px 12px; border-radius: 6px; margin-bottom: 10px; outline: none; text-transform: uppercase; letter-spacing: 0.06em; }');
  R('.jrn-tripledel-input:focus { border-color: #c75c4a; }');
  R('body.light .jrn-tripledel-input { background: #fff; color: #2a2520; }');
  R('.jrn-tripledel-actions { display: flex; gap: 10px; justify-content: flex-end; }');
  R('.jrn-tripledel-cancel { background: none; border: 1px solid var(--gold-border); color: var(--gold); padding: 6px 14px; border-radius: 999px; font-family: var(--font-cinzel); font-size: var(--fs-11); text-transform: uppercase; letter-spacing: 0.08em; cursor: pointer; }');
  R('.jrn-tripledel-cancel:hover { background: var(--gold-faint); }');
  R('.jrn-tripledel-next { background: rgba(199, 92, 74, 0.15); border: 1px solid #c75c4a; color: #c75c4a; padding: 6px 14px; border-radius: 999px; font-family: var(--font-cinzel); font-size: var(--fs-11); text-transform: uppercase; letter-spacing: 0.08em; cursor: pointer; }');
  R('.jrn-tripledel-next:hover { background: rgba(199, 92, 74, 0.25); }');
  R('.jrn-tripledel-final { background: #c75c4a; border: none; color: white; padding: 6px 16px; border-radius: 999px; font-family: var(--font-cinzel); font-size: var(--fs-11); text-transform: uppercase; letter-spacing: 0.08em; cursor: pointer; font-weight: 600; }');
  R('.jrn-tripledel-final:disabled { background: rgba(199, 92, 74, 0.25); color: rgba(255,255,255,0.6); cursor: not-allowed; }');
  R('.jrn-tripledel-final:hover:not(:disabled) { background: #b04d3d; }');

  // Recording sheet
  R('.jrn-rec-content { padding: 0 0 4px; text-align: center; }');
  R('.jrn-rec-requesting { font-family: var(--font-garamond); font-style: italic; color: var(--cream-dim); font-size: var(--fs-14); padding: 20px 0; }');
  R('.jrn-rec-status.is-paused { color: var(--gold-dim); }');
  R('.jrn-rec-status.is-paused::before { background: var(--gold-dim); animation: none; }');
  R('@keyframes jrnPulseRec { 0%,100% { opacity: 1; } 50% { opacity: 0.4; } }');
  R('.jrn-rec-time-total { display: inline-block; color: var(--gold-dim); font-size: var(--fs-20); font-weight: 400; }');   // lw-ui-8: drops under the time as one piece
  R('.jrn-rec-waveform .bar.is-played { background: var(--gold); }');
  R('.jrn-rec-waveform.is-scrubbable { cursor: pointer; padding: 0 6px; }');
  R('.jrn-rec-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 16px; align-items: center; }');   // lw-ui-8: wraps at 180 % (nothing moves while the three fit)
  // Discard confirm — warm-red banner in place of the action row (same
  // ConfirmStrip skin the block-delete confirm uses).
  R('.jrn-rec-discard-confirm { margin-top: 24px; padding: 10px 12px; background: rgba(199, 92, 74, 0.14); border: 1px solid rgba(199, 92, 74, 0.45); border-radius: 8px; }');
  R('.jrn-rec-discard-confirm .ui-confirm-q { color: var(--tone-danger); }');
  // Preview play / pause (round, gold-outlined)
  R('.jrn-rec-preview-actions { display: flex; justify-content: center; margin: 4px 0 6px; }');
  R('.jrn-rec-pp { width: 64px; height: 64px; border-radius: 50%; background: var(--gold); border: none; color: var(--bg); cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; box-shadow: 0 6px 18px rgba(212, 183, 114, 0.35); }');
  R('.jrn-rec-pp svg { width: 26px; height: 26px; fill: currentColor; }');
  R('.jrn-rec-pp:hover { transform: scale(1.04); }');
  // Discard (red ×) + Confirm (green ✓) in preview
  R('.jrn-rec-preview .jrn-rec-status { color: var(--gold); }');
  R('.jrn-rec-preview .jrn-rec-status::before { background: var(--gold); animation: none; }');

  // Floating Action Buttons
  //   .jrn-fab            — base FAB (gold filled, bottom-right by default)
  R('.jrn-fab { position: fixed; bottom: calc(16px + max(var(--dock-tabbar, 0px), var(--dock-sys, env(safe-area-inset-bottom, 0px))) + var(--dock-player, 0px)); right: calc(22px + env(safe-area-inset-right)); width: 56px; height: 56px; border-radius: 50%; background: var(--gold); color: var(--bg); border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: 0 6px 20px rgba(212, 183, 114, 0.4); z-index: 35; transition: transform 0.15s, background 0.15s, box-shadow 0.15s; padding: 0; }');
  R('.jrn-fab:hover { transform: scale(1.05); }');
  R('.jrn-fab:active { transform: scale(0.96); }');
  R('.jrn-fab svg { width: 24px; height: 24px; display: block; }');
  // W3-01 (songs walk, 2026-09-25): the mini-player (z 150, ~70 px) covered the FAB. It rides the bottom dock
  // (app.css, cz1): --dock-player is the bar plus its pull tab while one is open, --dock-sys the gesture bar.
  // "New Entry" pill — the hub's primary create action. Wider than a round
  // FAB so the label reads clearly; the "+" insert FAB lives only in the
  // editor now.
  // "New entry" (mock v2 l-jrn): a gold pill at the right, above the tab bar (it sat under it: the bug U 8.4 names).
  R('.jrn-fab-newentry { width: auto; min-width: 56px; height: var(--btn-h); border-radius: var(--r-pill); padding: 0 20px 0 16px; gap: 8px; font-family: var(--font-ui); font-size: var(--ts-control); font-weight: 600; color: var(--accent-ink); }');
  R('.jrn-fab-newentry svg { width: 19px; height: 19px; }');
  R('.jrn-fab-newentry-label { white-space: nowrap; }');
  R('.vot-large-text .jrn-fab-newentry { width: 56px; height: 56px; padding: 0; border-radius: 50%; }');   // intuit-fix-180: at 180% the pill covered a card's words; the round pen button (aria-label New entry) takes less
  R('.vot-large-text .jrn-fab-newentry-label { display: none; }');

  // ── W2c (mock v2 l-jview, l-jedit, l-jins, l-jrec) ─────────────────────────────
  // The entry's head: the title in the reader's face, the date as a plain meta line.
  R('.jrn-viewer-title, .jrn-editor-title { font-family: var(--font-serif); font-size: var(--ts-display); line-height: 1.2; font-weight: 600; color: var(--text-1); margin: 0; }');
  R('.jrn-viewer-title.untitled { font-style: italic; color: var(--text-2); font-weight: 400; }');
  R('.jrn-editor-title { width: 100%; background: none; border: none; outline: none; padding: 0; }');
  R('.jrn-editor-title::placeholder { color: var(--text-3); font-style: italic; font-weight: 400; }');
  R('.vot-large-text .jrn-editor-title { font-size: min(var(--ts-display), 9vw); }');   // intuit-fix-180: an input cannot wrap; at 180% the placeholder read 'Title (optio...'
  R('.jrn-viewer-date, .jrn-editor-date { font-family: var(--font-ui); font-size: var(--ts-meta); line-height: var(--lh-meta); color: var(--text-2); margin-top: var(--sp-1); }');
  R('.jrn-editor-meta { padding: 14px 22px 4px; }');
  R('.jrn-saved-ind { font-family: var(--font-ui); font-size: var(--ts-meta); color: var(--text-2); padding: 0 var(--sp-1); margin-left: auto; }');
  // Writing: no boxes; the block being written sits on surface-1 (mock .blk.on).
  R('.jrn-block-edit .jrn-grow-p, .jrn-block-edit .jrn-grow-h2 { border: none; border-radius: var(--r-field); background: none; padding: 8px 10px; transition: background var(--press); }');
  // Sweep item 8: the block being written keeps the plain page (no grey box behind a paragraph); the caret marks it.
  // The bottom bar: Insert (gold) + Photo, Voice, Excerpt, above the system bar and any player.
  R('.jrn-ebar { position: fixed; left: 0; right: 0; bottom: calc(max(var(--dock-tabbar, 0px), var(--dock-sys, env(safe-area-inset-bottom, 0px))) + var(--dock-player, 0px)); z-index: 40; display: flex; gap: var(--sp-2); padding: 10px 12px 12px; background: var(--bg); border-top: 1px solid var(--hairline); overflow-x: auto; }');
  R('.jrn-ebar .ui-btn { flex: 0 0 auto; gap: 6px; }');
  // intuit-fix #68: at large text the bar still scrolls; its far edge fades so a cut button reads as more, not broken.
  R('.vot-large-text .jrn-ebar { -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent); }');
  // Insert: ten tiles in four groups, one view.
  R('.jrn-ins-groups { padding: 0 0 var(--sp-5); overflow-y: auto; }');
  // POL1: the mock's sheet: grabber on top, the gutter at the sides, tiles the sheet's full width.
  R('.note-sheet.jrn-insert-sheet { padding: 8px var(--gutter) 24px; }');
  R('.note-sheet.jrn-rec-sheet { padding: 8px var(--gutter) 24px; background: var(--surface-1); border-top: 0; border-radius: var(--r-sheet) var(--r-sheet) 0 0; }');
  R('.jrn-rec-sheet::before { content: ""; display: block; width: 36px; height: 4px; margin: 0 auto 4px; border-radius: 2px; background: var(--surface-3); }');
  R('.jrn-rec-sheet .note-sheet-header { display: flex; align-items: center; min-height: 48px; margin: 0 0 4px; padding: 0 2px; }');
  R('.jrn-rec-waveform .bar.is-rest { width: 3px; height: 3px; min-height: 3px; border-radius: 50%; background: var(--surface-3); }');
  R('.jrn-insert-sheet .sheet-handle-row { margin: 0 0 var(--sp-1); }');
  R('.jrn-ins-label { font-family: var(--font-ui); font-size: var(--ts-meta); line-height: var(--lh-meta); color: var(--text-2); margin: 14px 2px 8px; }');
  R('.jrn-ins-label:first-child { margin-top: 0; }');
  R('body.light .jrn-ins-label { color: var(--text-1); }');   // LIGHT2: --text-2 on the cream sheet read 4.49:1
  R('.jrn-ins-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: var(--sp-2); }');
  R('.vot-large-text .jrn-ins-tiles { grid-template-columns: minmax(0, 1fr); }');   // text 2.0: a tile never runs off the sheet
  R('.jrn-ins-tile { min-height: 52px; border-radius: var(--r-field); background: var(--surface-2); border: none; display: flex; align-items: center; gap: 10px; padding: 8px 12px; font-family: var(--font-ui); font-size: var(--ts-control); font-weight: 500; color: var(--text-1); text-align: left; cursor: pointer; }');
  R('.jrn-ins-tile:active { background: var(--surface-3); }');
  R('.jrn-ins-tile .ui-i { color: var(--accent); flex: 0 0 auto; }');
  R('.jrn-ins-close .ui-i { width: var(--icon); height: var(--icon); }');
  // Voice recording: the status in red, the time large, the wave, the cap, three worded buttons.
  R('.jrn-rec-status { display: block; font-family: var(--font-ui); font-size: var(--ts-meta); font-weight: 500; color: var(--tone-danger); }');
  R('.jrn-rec-time { font-family: var(--font-serif); font-size: var(--ts-display); font-weight: 600; line-height: 1.1; color: var(--text-1); margin: 8px 0 0; transform: scale(1.45); transform-origin: center top; padding-bottom: 14px; }');
  R('.jrn-rec-waveform { display: flex; align-items: center; justify-content: center; height: 64px; gap: 3px; margin: 6px 0 4px; }');
  R('.jrn-rec-waveform .bar { width: 3px; background: var(--accent); border-radius: 2px; transition: height 0.15s, background 0.1s; min-height: 6px; }');
  R('.jrn-rec-cap { font-family: var(--font-ui); font-size: var(--ts-meta); color: var(--text-2); margin-bottom: var(--sp-2); }');
  R('.jrn-rec-actions .ui-btn { flex: 1 1 0; gap: 8px; }');
  R('.jrn-rec-actions .ui-btn:not(.is-primary) { background: var(--surface-2); }');
  R('.jrn-rec-actions .ui-btn svg { width: var(--icon-sm); height: var(--icon-sm); }');
  R('.jrn-rec-actions .jrn-rec-stop-btn, .jrn-rec-actions .jrn-rec-confirm-btn { flex-grow: 1.3; }');
  R('.jrn-insert-sheet .note-sheet-title, .jrn-rec-sheet .note-sheet-title { font-family: var(--font-serif); font-size: var(--ts-sheet); font-weight: 600; text-transform: none; letter-spacing: 0; color: var(--text-1); }');
  // lw-ui-8 (text 180 %, 360 px): Cancel / Resume / Finish ran off both sides, and the review timer (scaled 1.45 on top of
  // the text size) was wider than the sheet, which then scrolled sideways and pushed the title off the left edge.
  R('.vot-large-text .jrn-rec-time { transform: none; padding-bottom: 0; }');   // the text size already makes it big
  R('.jrn-rec-error { font-family: var(--font-ui); font-size: var(--ts-value); line-height: var(--lh-meta); color: var(--tone-danger); padding: 14px 8px; }');
  // ── end W2c ──────────────────────────────────────────────────────────────────

  var styleEl = document.createElement('style');
  styleEl.id = 'jrn-styles';
  styleEl.textContent = rules.join('\n');
  document.head.appendChild(styleEl);
})();
