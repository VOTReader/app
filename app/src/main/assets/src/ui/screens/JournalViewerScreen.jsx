import { useStoreVersion, useStoreVersionByName } from '../../hooks/use-store-version.js';
import { useGoToRef } from '../../hooks/use-go-to-ref.js';
import { useJournalStudies } from '../../hooks/use-journal-studies.js';
import { versePieces } from '../../utils/passage-verses.js';
import { entryHlBase, letterHlPrefix } from '../../utils/hl-keys.js';
import { VerseWithNumbers } from '../components/VerseWithNumbers.jsx';
import { quotesKept } from '../components/VerseLines.jsx';
import { ExpandableText } from '../../components/ExpandableText.jsx';
import { WrittenRefs } from '../components/WrittenRefs.jsx';
import { pressAt, isSliding } from '../../hooks/use-slider.js';
import { BarTextAction, BarMenu } from '../components/RootNav.jsx';
import { IconFrame, UiIcon } from '../components/UiIcon.jsx';
import { DeleteVoiceNote } from '../components/KeptTake.jsx';
import { WayBackTitle } from '../components/BackHintPill.jsx';
import { clearJournalDraft } from '../../utils/journal-drafts.js';
import { focusHeading, pageHeading } from '../../utils/focus-return.js';
import { JournalCardMenu } from './JournalHubScreen.jsx';
import { JRN_MARKS, blockPlainText } from '../../stores/journal-mark-rekey.js';
import { placeName, readingOrder } from '../../utils/reading-order.js';
import { normalizeExcerptDisplay } from '../../utils/excerpt-display.js';

/* Shared utility for rendering inline markup in p/h2/quote text. */
function jrnInteractiveProps(activate, role) {
  var semanticRole = role || 'button';
  return {
    role: semanticRole,
    tabIndex: 0,
    onClick: activate,
    onMouseDown: function(e) { if (/^(TEXTAREA|INPUT)$/.test(/** @type {any} */ (document.activeElement).tagName)) e.preventDefault(); },   // who is writing keeps the caret, in a caption too
    onKeyDown: function(e) {
      if (e.target !== e.currentTarget) return;
      if (e.key !== 'Enter' && !(semanticRole === 'button' && e.key === ' ')) return;
      e.preventDefault();
      activate(e);
    },
  };
}

/**
 * From a place in the drawn words to the one in the text, with the signs of the marks counted in.
 * @param {string} text @param {number} drawn @returns {number}
 */
export function jrnRawCaret(text, drawn) {
  var last = 0;
  for (var m of text.matchAll(JRN_MARKS)) {
    if (drawn <= m.index - last) break;
    drawn -= m.index - last;
    var inner = m[1] || m[2], said = inner ? blockPlainText({ text: inner }, (_kind, data) => data) : (m[3] || m[5] || m[0]).trim();
    last = m.index + m[0].length;
    if (drawn <= said.length) return m.index + (inner ? m[0].indexOf(inner) + jrnRawCaret(inner, drawn) : m[0].indexOf(said) + drawn);
    drawn -= said.length;
  }
  return Math.min(text.length, last + drawn);
}

/** @param {string} text @param {any} [callbacks]  `still`: only drawn, nothing in it can be tapped (the editor) */
export function jrnRenderInline(text, callbacks) {
  if (!text) return null;
  callbacks = callbacks || {};
  var tapped = callbacks.still ? function() { return null; } : jrnInteractiveProps;
  var nodes = [];
  var keyCounter = 0;
  /** @param {string} t the plain words: a place written in them opens too */
  var words = function(t) { return callbacks.onWrittenRef ? <WrittenRefs key={'i' + (keyCounter++)} text={t} onRef={callbacks.onWrittenRef} /> : t; };
  var re = new RegExp(JRN_MARKS);
  var last = 0;
  var m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) nodes.push(words(text.substring(last, m.index)));
    if (m[1] != null) {
      nodes.push(<strong key={'i' + (keyCounter++)}>{jrnRenderInline(m[1], callbacks)}</strong>);
    } else if (m[2] != null) {
      nodes.push(<em key={'i' + (keyCounter++)}>{jrnRenderInline(m[2], callbacks)}</em>);
    } else if (m[3] != null) {
      var ref = m[3].trim();
      // Each part of a compound chip ("Isaiah 40:13; Romans 11:34") is a tap of its own. What stands between stays
      // plain text, so the block's textContent is the same: the marks count in it.
      var refParts = (typeof splitCompoundRef === 'function') ? splitCompoundRef(ref) : [];
      // Only for a real list: in "John 3:16 (NIV, 1984)" the comma is inside the one reference.
      var refChunks = (refParts.length && /[;,]/.test(ref)) ? ref.split(/([;,])/) : null;
      if (refChunks) {
        refChunks.forEach(function(chunk, ci) {
          if (ci % 2) { nodes.push(chunk); return; }             // the ';' / ',' itself
          var part = refParts.find(function(p) { return p.index === ci / 2; });
          var lead = /^\s*/.exec(chunk)[0];
          var body = chunk.trim();
          if (!part || !body) { nodes.push(chunk); return; }     // unparseable chunk
          if (lead) nodes.push(lead);
          nodes.push(
            <span
              key={'i' + (keyCounter++)}
              className="jrn-inline-ref"
              {...tapped((function(rr) { return function() { callbacks.onScriptureRef && callbacks.onScriptureRef(rr); }; })(part.ref), 'link')}
            >
              {body}
            </span>
          );
          var trail = chunk.slice(lead.length + body.length);
          if (trail) nodes.push(trail);
        });
      } else {
        // The label stays as written, the tap takes the resolved reference: "Revelation 21:1-22:5" opens at its first
        // verse.
        var soleRef = refParts.length === 1 ? refParts[0].ref : ref;
        nodes.push(
          <span
            key={'i' + (keyCounter++)}
            className="jrn-inline-ref"
            {...tapped((function(rr) { return function() { callbacks.onScriptureRef && callbacks.onScriptureRef(rr); }; })(soleRef), 'link')}
          >
            {ref}
          </span>
        );
      }
    } else if (m[4] != null) {
      var kind = m[4]; var data = m[5].trim();
      var label = data;
      if (kind === 'letter') {
        var parts = data.split('/');
        var ctx = findEntryContext(parts[1], 'letter');
        if (ctx && ctx.title) label = ctx.title;
      } else if (kind === 'bookmark') {
        // the words the link had when written (journal-mark-rekey.js counts on them), a new name once he gives one
        var b = BookmarkStore.records().find(function(r) { return !!r && r.id === data; });
        if (b) label = b.label || 'Bookmark';
      } else if (kind === 'journal') {
        var je = JournalStore.get(data);
        if (je) label = JournalHelpers.entryDisplayTitle(je) || 'Journal entry';
      }
      nodes.push(
        <span
          key={'i' + (keyCounter++)}
          className={'jrn-inline-' + kind}
          {...tapped((function(k, d) { return function() { callbacks.onInlineLink && callbacks.onInlineLink(k, d); }; })(kind, data), 'link')}
        >
          {label}
        </span>
      );
    } else nodes.push(words(m[0]));
    last = m.index + m[0].length;
  }
  if (last < text.length) nodes.push(words(text.substring(last)));
  return nodes;
}

/**
 * @param {{ key?: any, block: any, callbacks: any, entryId: any, blockIndex: any }} props
 */
/** A longer passage folds behind Show more. */
var LONG_PASSAGE = 1400;

/**
 * Where words or a picture come from; opens the place when there is one.
 * @param {{ name: string, onOpen?: (() => void) | null | false }} props
 */
function Source({ name, onOpen }) {
  if (!name) return null;
  if (!onOpen) return <div className="jrn-source">{name}</div>;
  return <button type="button" className="jrn-source" onClick={onOpen}>{name}<UiIcon name="chev" size="sm" className="jrn-emb-arrow" /></button>;
}

/**
 * Words as they stand in their own place, with the place under them.
 * @param {{ text: string, draw?: (text: string) => any, name: string, onOpen?: (() => void) | null | false }} props
 */
function Passage({ text, draw, name, onOpen }) {
  return (
    <div className="jrn-passage">
      <ExpandableText text={text} threshold={LONG_PASSAGE} className="jrn-passage-text" renderText={draw || function(t) { return t; }} />
      <Source name={name} onOpen={onOpen} />
    </div>
  );
}

/**
 * The verses of the chapter a card or passage names; its Bible is fetched when needed. `waits`: what to say until then.
 * @param {any} b @param {boolean} need @returns {{ verses: any[], waits: string }}
 */
export function useVerses(b, need) {
  var study = !!b.isStudy;
  useStoreVersionByName(study ? '__matthewCorpus' : '__bibleCorpus');
  const [failed, setFailed] = React.useState(false);
  var book = study ? _matthew() : _allBooks()[b.bookId];
  var chapter = book && (book.chapters || []).find(function(c) { return c.num === b.chapter; });
  var wanted = !book && need;
  React.useEffect(function() {
    var load = wanted ? /** @type {any} */ (window)[study ? '__loadMatthewCorpus' : '__loadBibleCorpus'] : null;
    if (load) Promise.resolve(load()).catch(function() { setFailed(true); });
  }, [wanted, study, setFailed]);
  return { verses: chapter ? (chapter.verses || (chapter.sections || []).flatMap(function(s) { return s.verses || []; })) : [],
    waits: !wanted ? '' : failed ? 'These verses open once you are online.' : 'Loading\u2026' };
}

/** What the key of every paragraph of a letter begins with. @param {string} volKey @param {string} letterId */
export function letterKeys(volKey, letterId) {
  var ep = JournalHelpers.refKeyToEndpoint('letter:' + volKey + '/' + letterId);
  return !ep || /letter/.test(ep.type) ? letterHlPrefix(letterId) : entryHlBase(ep.type, letterId, volKey) + ':';
}

/**
 * A passage of Scripture, numbered when there is more than one verse. The words are the block's own; an old block that
 * kept only its place gets them from the Bible.
 * @param {{ block: any, onOpen?: (() => void) | null | false }} props
 */
function VersePassage({ block, onOpen }) {
  var b = block;
  var vb = JournalHelpers.resolveVerseBlock(b.ref, b.text);
  var { verses, waits } = useVerses(b, !vb.text || b.verseEnd > b.verse);
  if (!vb.text) {
    return (
      <div className="jrn-passage">
        {waits ? <div className="jrn-source">{waits}</div> : null}
        <Source name={vb.cite} onOpen={onOpen} />
      </div>
    );
  }
  var at = 'bible:' + b.bookId + ':' + b.chapter + ':', place = b.bookId && at + b.verse + ' ' + at + (b.verseEnd || b.verse);
  var draw = function(/** @type {string} */ t) {
    if (!vb.isExcerpt) return <VerseWithNumbers text={t} refStr={b.ref} place={place} />;
    return versePieces(t, verses.filter(function(v) { return v.n >= (b.verse || 1); }), b.begins).map(function(p, i) {
      return <React.Fragment key={i}>{i ? ' ' : null}{p.n != null ? <sup className="verse-sup">{p.n}</sup> : null}{quotesKept(p.text, place)}</React.Fragment>;
    });
  };
  return <Passage text={vb.text} draw={draw} name={vb.cite} onOpen={onOpen} />;
}

/**
 * What the entry links to: its name, what it is, and the words that go with it.
 * @param {{ title: string, meta?: string, onOpen?: (() => void) | null | false, gone?: boolean, children?: any }} props
 */
function LinkCard({ title, meta, onOpen, gone = false, children }) {
  return (
    <div className={'jrn-embed' + (gone ? ' is-deleted' : '')} aria-disabled={gone || undefined} {...(onOpen && !gone ? jrnInteractiveProps(onOpen) : {})}>
      <div className="jrn-embed-words">
        <h4 className="jrn-emb-title">{title}</h4>
        {meta ? <div className="jrn-emb-meta">{meta}</div> : null}
        {children}
      </div>
      {onOpen && !gone ? <UiIcon name="chev" size="sm" className="jrn-emb-arrow" /> : null}
    </div>
  );
}

/**
 * A letter's card before the letters' file is here: its name from the list of pages, the words from the entry. @param
 * {any} b
 */
function cardWithoutItsFile(b) {
  var place = b.volKey === 'study' ? readingOrder().find(function(p) { return p.kind === 'study' && p.chapterId === b.letterId; }) : { kind: /** @type {const} */ ('letter'), col: b.volKey, id: b.letterId };
  var name = placeName(place || null), words = normalizeExcerptDisplay(b.excerpt || '');
  return { title: name.title || b.letterId, eyebrow: name.collection || 'Letter', body: words, date: '', isExcerpt: !!words.trim() };
}

/**
 * The entry a part was taken from, by its name now, or as it was if it is gone. @param {any} b @param {any} callbacks
 */
function entrySource(b, callbacks) {
  var from = b.sourceJournalId ? JournalStore.get(b.sourceJournalId) : null;
  var name = from ? JournalHelpers.entryDisplayTitle(from) || 'Untitled' : b.sourceJournalTitle;
  return { name: name ? 'From ' + name : '', onOpen: from && callbacks.onJournalCard && function() { callbacks.onJournalCard(b.sourceJournalId); } };
}

export function JournalBlockView({ block, callbacks, entryId, blockIndex }) {
  if (!block) return null;
  callbacks = callbacks || {};
  var b = block;
  // Marks are keyed by the block's ID, never its place, which the editor changes (stores/journal-mark-rekey.js moved
  // the old ones). A block without an id keeps its place.
  var hlKey = entryId != null && blockIndex != null
    ? ('journal:' + entryId + ':' + (b.id ? b.id : blockIndex)) : null;
  var hlProps = hlKey ? { 'data-hl-key': hlKey, 'data-hl-dom': true } : {};

  if (b.type === 'p') {
    return <p className="jrn-p" {...hlProps}>{jrnRenderInline(b.text || '', callbacks)}</p>;
  }
  if (b.type === 'h2') {
    return <h2 className="jrn-h2" {...hlProps}>{jrnRenderInline(b.text || '', callbacks)}</h2>;
  }
  if (b.type === 'quote') {
    return (
      <div className="jrn-block-quote">
        <div className="jrn-block-quote-body" {...hlProps}>{jrnRenderInline(b.text || '', callbacks)}</div>
        {b.cite && <div className="jrn-block-quote-cite">{b.cite}</div>}
      </div>
    );
  }
  if (b.type === 'divider') {
    return <div className="jrn-divider" role="separator">❖  ❖  ❖</div>;
  }
  if (b.type === 'letter-card') {
    var lc = JournalHelpers.resolveLetterCard(b.volKey, b.letterId, b.excerpt) || cardWithoutItsFile(b);
    var openLetter = callbacks.onLetterCard && function() { callbacks.onLetterCard(b.volKey, b.letterId, b); };
    if (lc.isExcerpt) return <Passage text={lc.body} name={lc.title + ' \xB7 ' + lc.eyebrow} onOpen={openLetter} />;
    return <LinkCard title={lc.title} meta={[lc.eyebrow, lc.date].filter(Boolean).join(' \xB7 ')} onOpen={openLetter} />;
  }
  if (b.type === 'chapter-card') {
    var cc = JournalHelpers.resolveChapterCard(b.bookId, b.chapter);
    return <LinkCard title={cc ? cc.title : b.bookId + ' ' + b.chapter} meta={b.isStudy && 'Study Bible'} onOpen={callbacks.onChapterCard && function() { callbacks.onChapterCard(b.bookId, b.chapter, b.isStudy); }} />;
  }
  if (b.type === 'verse-block') {
    // A block that kept only its place ("John 3:16") opens as a written reference does.
    return <VersePassage block={b} onOpen={b.bookId != null && b.chapter != null
      ? callbacks.onChapterCard && function() { callbacks.onChapterCard(b.bookId, b.chapter, b.isStudy, b.verse, b.verseEnd); }
      : callbacks.onScriptureRef && function() { callbacks.onScriptureRef(b.ref); }} />;
  }
  if (b.type === 'bookmark-card' || b.type === 'note-card') {
    var isNote = b.type === 'note-card';
    var rc = isNote ? JournalHelpers.resolveNoteCard(b.noteGroupId) : JournalHelpers.resolveBookmarkCard(b.bookmarkId);
    var openRc = isNote ? callbacks.onNoteCard && function() { callbacks.onNoteCard(b.noteGroupId); }
      : callbacks.onBookmarkCard && function() { callbacks.onBookmarkCard(b.bookmarkId); };
    if (!rc) return <LinkCard title={isNote ? 'This note was deleted' : 'This bookmark was deleted'} gone />;
    return (
      <LinkCard title={rc.title} meta={rc.eyebrow === rc.title ? '' : rc.eyebrow} onOpen={openRc}>
        {rc.body ? <ExpandableText text={rc.body} threshold={LONG_PASSAGE} className="jrn-emb-body" renderText={function(t) { return t; }} /> : null}
      </LinkCard>
    );
  }
  if (b.type === 'journal-card') {
    var je = JournalStore.get(b.entryId);
    // A deleted entry's card says so and does nothing. Not before the store has loaded: it may only be on its way.
    if (!je && !(typeof JournalStore.isReady === 'function' && !JournalStore.isReady())) return <LinkCard title="This entry was deleted" gone />;
    var teaser = je && String(je.title || '').trim() ? JournalHelpers.previewText(je, 180) : '';   // an entry without a title is named by those words already
    return (
      <LinkCard title={je ? JournalHelpers.entryDisplayTitle(je) || 'Untitled' : 'Loading\u2026'} meta={je ? 'Journal entry \xB7 ' + JournalHelpers.shortDate(je.created || je.updated).replace(/ /g, '\xA0') : ''}
        onOpen={callbacks.onJournalCard && function() { callbacks.onJournalCard(b.entryId); }}>
        {teaser ? <div className="jrn-emb-body is-teaser">{teaser}</div> : null}
      </LinkCard>
    );
  }
  if (b.type === 'notebook-card') {
    var nbc = JournalHelpers.resolveNotebookCard(b.notebookId);
    if (nbc && nbc.deleted) return <LinkCard title="This notebook was deleted" gone />;
    return <LinkCard title={nbc ? nbc.title : 'Notebook'} meta="Notebook" onOpen={callbacks.onNotebookCard && function() { callbacks.onNotebookCard(b.notebookId); }} />;
  }
  if (b.type === 'journal-excerpt') {
    var from = entrySource(b, callbacks);
    return <Passage text={b.text || ''} draw={function(t) { return jrnRenderInline(t, callbacks); }} name={[b.cite, from.name].filter(Boolean).join(' \xB7 ')} onOpen={from.onOpen} />;
  }
  if (b.type === 'image' || b.type === 'audio') {
    return (
      <div>
        {b.type === 'image' ? <JournalImageBlock mediaId={b.mediaId} caption={b.caption} />
          : <JournalAudioBlock mediaId={b.mediaId} duration={b.duration} caption={b.caption} samples={b.samples} />}
        <Source {...entrySource(b, callbacks)} />
      </div>
    );
  }
  return null;
}

/**
 * The address of a photo or recording: loading, there, or missing. objectUrl gives null for several things, and only
 * two are a loss:
 * no such record, or one without a blob. When createObjectURL fails on a good blob it is NOT missing: told so, he would
 * delete the block, and the sweep then the recording. So on null the record itself is looked at; anything else stays
 * "loading", with a console.warn. No mediaId is missing; no store at all, or an error from it, is no evidence.
 * @param {string | undefined} mediaId
 * @returns {{ url: string | null, missing: boolean }}
 */
function useMediaUrl(mediaId) {
  const [state, setState] = React.useState({ url: null, missing: false });
  // Counts up when the store takes back this address (a delete, Clear All, a restore), and it is looked up again.
  const [dropped, setDropped] = React.useState(0);
  const failed = React.useRef(0);
  React.useEffect(function() {
    if (!mediaId || typeof JournalMediaStore === 'undefined' || !JournalMediaStore.subscribeUrls) return undefined;
    return JournalMediaStore.subscribeUrls(function(ids) {
      if (ids.indexOf(mediaId) >= 0) setDropped(function(n) { return n + 1; });
    });
  }, [mediaId]);
  React.useEffect(function() {
    var cancelled = false, again = 0;
    if (!mediaId) { setState({ url: null, missing: true }); return undefined; }
    if (typeof JournalMediaStore === 'undefined') { setState({ url: null, missing: false }); return undefined; }
    setState({ url: null, missing: false });   // a new id is loading again, not missing
    // Held while the block shows or plays it, so the store doesn't take it back.
    var holds = !!(JournalMediaStore.acquireUrl && JournalMediaStore.releaseUrl);
    (holds ? JournalMediaStore.acquireUrl(mediaId) : JournalMediaStore.objectUrl(mediaId)).then(function(url) {
      if (cancelled) return undefined;
      if (url) { failed.current = 0; setState({ url: url, missing: false }); return undefined; }
      return JournalMediaStore.get(mediaId).then(function(rec) {
        if (cancelled) return;
        var gone = !rec || !rec.blob;
        if (!gone) console.warn('journal media: record intact but no object URL', mediaId);
        setState({ url: null, missing: gone });
      });
    }).catch(function(e) {
      // An IDB error tells us about the database, not about the recording.
      if (cancelled) return;
      console.warn('journal media lookup failed', mediaId, e);
      setState({ url: null, missing: false });
      // Slow, or refused for a moment: asked again after 2, 4, 8 and 16 seconds.
      if (failed.current < 4) again = setTimeout(function() { setDropped(function(n) { return n + 1; }); }, 2000 << failed.current++);
    });
    return function() {
      cancelled = true;
      clearTimeout(again);
      if (holds) JournalMediaStore.releaseUrl(mediaId);
    };
  }, [mediaId, dropped]);
  return state;
}

export function JournalImageBlock({ mediaId, caption }) {
  var media = useMediaUrl(mediaId);

  // Says it is missing only when it is, and in words, for a screen reader.
  return (
    <div className="jrn-embed-image">
      {media.url
        ? <img src={media.url} alt={caption || ''} />
        : <div className={media.missing ? 'jrn-img-missing' : 'jrn-img-loading'} style={{ width: '100%', height: '180px', background: 'var(--bg3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--gold-dim)', fontStyle: 'italic', fontFamily: 'var(--font-body)' }}>{media.missing ? 'This photo is missing' : ''}</div>}
      {caption && <div className="jrn-img-caption" style={{ padding: '8px 14px' }}>{caption}</div>}
    </div>
  );
}

export function JournalAudioBlock(props) {
  var useState = React.useState;
  var useRef = React.useRef;
  var mediaId = props.mediaId;
  var duration = props.duration;
  var caption = props.caption;
  var samples = props.samples;
  var editable = !!props.editable;
  var confirming = !!props.confirming;

  var media = useMediaUrl(mediaId);
  var src = media.url;
  var audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [curTime, setCurTime] = useState(0);

  function toggle(e) {
    if (e) { e.stopPropagation(); }
    if (!audioRef.current) return;
    if (playing) { audioRef.current.pause(); return; }
    // play() is refused when this phone can't play the file: said, and the button goes back. An AbortError is only a
    // pause or a new load.
    var p = audioRef.current.play();
    if (p && typeof p.catch === 'function') {
      p.catch(function(err) {
        setPlaying(false);
        if (err && err.name === 'AbortError') return;
        console.warn('journal memo: play failed', mediaId, err);
        if (typeof showToast === 'function') {
          showToast({ id: 'vot-toast-memo-play', className: 'vot-toast', text: 'This voice note can’t be played here.', ariaLive: 'assertive' });
        }
      });
    }
  }

  function onTimeUpdate() {
    var a = audioRef.current;
    if (!a) return;
    var dur = duration || a.duration || 0;
    setCurTime(a.currentTime || 0);
    setProgress(dur > 0 ? Math.min(1, (a.currentTime || 0) / dur) : 0);
  }

  function seekFromEvent(e) {
    if (!audioRef.current) return;
    var rect = e.currentTarget.getBoundingClientRect();
    var x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
    var ratio = Math.max(0, Math.min(1, x / rect.width));
    var dur = duration || audioRef.current.duration || 0;
    if (dur > 0) {
      audioRef.current.currentTime = ratio * dur;
      setProgress(ratio);
      setCurTime(ratio * dur);
    }
  }

  // A drag along the waveform moves through the recording; the pointer is captured, so it goes on past the edges. pan-y
  // leaves an up-and-down swipe to the page.
  var scrubRef = React.useRef(/** @type {any} */ (null));
  function scrubStart(e) {
    if (e.button != null && e.button !== 0) return;
    scrubRef.current = pressAt(e);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_e) { /* jsdom, old WebView */ }
    if (scrubRef.current.on) seekFromEvent(e);
  }
  function scrubMove(e) { if (isSliding(scrubRef.current, e)) seekFromEvent(e); }
  function scrubEnd() { scrubRef.current = null; }

  function seekFromKeyboard(e) {
    if (!audioRef.current) return;
    var total = duration || audioRef.current.duration || 0;
    if (!(total > 0)) return;
    var next = audioRef.current.currentTime || 0;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next -= 5;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next += 5;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = total;
    else return;
    e.preventDefault();
    next = Math.max(0, Math.min(total, next));
    audioRef.current.currentTime = next;
    setProgress(next / total);
    setCurTime(next);
  }

  var barCount = 40;
  var bars = [];
  for (var i = 0; i < barCount; i++) {
    var h;
    if (samples && samples.length) {
      var idx = Math.min(samples.length - 1, Math.floor(i * samples.length / barCount));
      h = Math.max(4, Math.min(22, Math.round(samples[idx] * 22)));
    } else {
      h = 6 + Math.round(Math.abs(Math.sin(i * 0.6 + i * 0.13)) * 16);
    }
    bars.push(
      <div
        key={i}
        className={'bar' + (progress > 0 && (i / barCount) <= progress ? ' is-played' : '')}
        style={{ height: h + 'px' }}
      />
    );
  }

  // While editing: one ×, which puts the question in the block's place.
  var deleteUI = editable && !confirming ? (
    <button
      className="jrn-aud-delete"
      title="Delete"
      aria-label="Delete"
      onClick={function(e) { e.stopPropagation(); props.onRequestDelete && props.onRequestDelete(); }}
    >
      {/* intuit-fix #68: the same × every other block wears (it was a trash can) */}
      <IconFrame w="2" cap>
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </IconFrame>
    </button>
  ) : null;

  // an old block without a duration must not say aria-valuemax=0
  var dur = duration || (audioRef.current && audioRef.current.duration) || 0;
  var timeStr = JournalHelpers.formatDuration(curTime || 0) + ' / ' + JournalHelpers.formatDuration(dur);

  // The recording is gone: it says so, in words, and offers nothing that would do nothing: no play, no length, no
  // waveform. The caption stays, they are his words. Taking the block out (deleteUI) stays too. Getting a recording
  // back is the Journal's own banner.
  var askDelete = <DeleteVoiceNote className="jrn-aud-confirm" onCancel={props.onCancelDelete} onConfirm={props.onConfirmDelete} />;
  if (media.missing) {
    return (
      <div className={'jrn-embed-audio is-missing' + (editable ? ' is-editable' : '')}>
        {editable && confirming ? (
          askDelete
        ) : (
          <>
            <div className="jrn-aud-body">
              <div className="jrn-aud-meta">
                <span className={caption ? 'jrn-aud-caption' : undefined}>{caption || 'Voice note'}</span>
              </div>
              <div className="jrn-aud-missing">This recording is missing</div>
            </div>
            {deleteUI}
          </>
        )}
      </div>
    );
  }

  // The question stands in the block's place, but the <audio> stays mounted, so a Cancel goes on where it was.
  return (
    <div className={'jrn-embed-audio' + (editable ? ' is-editable' : '')}>
      {editable && confirming ? (
        askDelete
      ) : (
        <>
          <button className="jrn-aud-play" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
            <IconFrame solid>
              {playing
                ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
                : <path d="M6 3v18l16-9z" />}
            </IconFrame>
          </button>
          <div className="jrn-aud-body">
            <div
              className="jrn-aud-waveform"
              onClick={seekFromEvent}
              onPointerDown={scrubStart}
              onPointerMove={scrubMove}
              onPointerUp={scrubEnd}
              onPointerCancel={scrubEnd}
              onKeyDown={seekFromKeyboard}
              role="slider"
              tabIndex={0}
              aria-label="Seek"
              aria-valuemin={0}
              aria-valuemax={Math.round(dur)}
              aria-valuenow={Math.round(curTime || 0)}
              aria-valuetext={timeStr}
              style={{ cursor: 'pointer', touchAction: 'pan-y' }}
            >
              {bars}
            </div>
            <div className="jrn-aud-meta">
              <span className={caption ? 'jrn-aud-caption' : undefined}>{caption || 'Voice note'}</span>
              <span>{timeStr}</span>
            </div>
          </div>
          {deleteUI}
        </>
      )}
      {src && (
        <audio
          ref={audioRef}
          src={src}
          style={{ display: 'none' }}
          onPlay={function() { setPlaying(true); }}
          onPause={function() { setPlaying(false); }}
          onEnded={function() { setPlaying(false); setProgress(0); setCurTime(0); }}
          onTimeUpdate={onTimeUpdate}
        />
      )}
    </div>
  );
}

export function JournalViewerScreen(props) {
  var useState = React.useState;

  var entryId = props.entryId;
  var onBack = props.onBack;
  var onEdit = props.onEdit;
  var onNavigateToLink = props.onNavigateToLink;
  var onOpenNotebook = props.onOpenNotebook;
  var onTurnTo = props.onTurnTo;   // the entry before or after: a page turned, so the way back stays what it was
  // The way back when he came from a note, a link or another entry.
  var backHint = props.backHint;
  var tapThroughBack = props.tapThroughBack;

  // Subscribe to JournalStore — viewer re-renders when entry mutates.
  useStoreVersion(JournalStore);
  var entry = entryId ? JournalStore.get(entryId) : null;
  useJournalStudies([entry]);

  // The ⋯ sheet: pin and delete, as the bar has room for one icon only.
  var _menuOpen = useState(false);
  var menuOpen = _menuOpen[0]; var setMenuOpen = _menuOpen[1];
  var _menuStep = useState(0);   // 1: the sheet opens on Delete's first confirm
  var menuStep = _menuStep[0]; var setMenuStep = _menuStep[1];


  // A reference tapped before the Bible is here waits for it, and goes nowhere once he has left (use-go-to-ref.js).
  // Above the early return below, as hooks must be.
  var sourceMeta = { sourceLetterTitle: 'Journal · ' + (entry && JournalHelpers.entryDisplayTitle(entry) || 'Entry') };
  // A page turned is read from its title. (No ring round it, app.css: the next Tab shows its own.)
  var turned = React.useRef(false);
  React.useLayoutEffect(function() {
    var h = turned.current ? pageHeading() : null;
    turned.current = false;
    if (h) { h.setAttribute('data-turned', ''); focusHeading(h); }
  }, [entryId]);
  var openRef = useGoToRef(onNavigateToLink && function(endpoint) { onNavigateToLink(endpoint, sourceMeta); });

  // The arrow, the pill and the phone's Back agree (use-android-back.js): where he came from, else the Journal.
  var backTo = 'Back to ' + (backHint ? (backHint.volumeLabel ? backHint.volumeLabel + ' · ' : '') + backHint.title : 'Journal');
  function jrnGoBack() {
    if (backHint && tapThroughBack) { tapThroughBack(); return; }
    onBack && onBack();
  }

  // The bar: Back, Edit, and the entry's own menu (JournalCardMenu).
  function utilityBar(withEntry) {
    return {
      title: '', onBack: jrnGoBack, backLabel: backTo,
      actions: withEntry && onEdit ? [<BarTextAction key="edit" label="Edit" onClick={function() { onEdit(); }} />] : [],
      menu: withEntry ? <BarMenu label="Entry options" expanded={menuOpen} onClick={function() { setMenuOpen(true); }} /> : null
    };
  }

  if (!entry) {
    return (
      <ScreenLayout utility={utilityBar(false)}>
        <div className="jrn-empty">
          <div className="jrn-empty-title">This entry is gone</div>
          <div className="jrn-empty-hint">It may have been deleted. Your other entries are in the Journal.</div>
        </div>
      </ScreenLayout>
    );
  }

  var callbacks = {
    onLetterCard: function(volKey, letterId, part) {
      var ep = JournalHelpers.refKeyToEndpoint('letter:' + volKey + '/' + letterId), meta = sourceMeta;
      // A part of a letter opens the letter where those words stand, and shows them as a link does.
      if (ep && part && part.excerpt && part.blockKey != null) {
        ep = Object.assign({}, ep, { key: letterKeys(volKey, letterId) + part.blockKey, text: part.excerpt, start: part.start });
        meta = Object.assign({ lit: true }, sourceMeta);
      }
      if (ep && onNavigateToLink) onNavigateToLink(ep, meta);
    },
    onChapterCard: function(bookId, chapter, isStudy, verse, verseEnd) {
      var endpoint = { type: isStudy ? 'study' : 'bible', bookId: bookId, chapter: chapter };
      if (verse != null) endpoint.verse = verse;
      if (verseEnd != null) endpoint.verseEnd = verseEnd;
      onNavigateToLink && onNavigateToLink(endpoint, sourceMeta);
    },
    onBookmarkCard: function(bid) {
      var ep = JournalHelpers.refKeyToEndpoint('bookmark:' + bid);
      if (ep && onNavigateToLink) onNavigateToLink(ep, sourceMeta);
    },
    onNoteCard: function(gid) {
      var ep = JournalHelpers.refKeyToEndpoint('note:' + gid);
      if (ep && onNavigateToLink) onNavigateToLink(ep, sourceMeta);
    },
    onJournalCard: function(eid) {
      if (eid && eid !== entry.id && onNavigateToLink) onNavigateToLink({ type: 'journal', entryId: eid }, { sourceLetterTitle: JournalHelpers.entryDisplayTitle(entry) || 'Untitled' });
    },
    onNotebookCard: function(nbId) {
      // the label names the way back to this entry
      if (onOpenNotebook) onOpenNotebook(nbId, sourceMeta.sourceLetterTitle);
    },
    onWrittenRef: function(endpoint) { onNavigateToLink && onNavigateToLink(endpoint, sourceMeta); },
    onScriptureRef: function(ref) {
      var parsed = parseRefStr(ref);
      if (parsed && parsed.chapter) openRef({ ref: ref, parsed: parsed });   // else nothing sane to open
    },
    onInlineLink: function(kind, data) {
      if (kind === 'letter') {
        var parts = data.split('/');
        callbacks.onLetterCard(parts[0], parts[1]);
      } else if (kind === 'bookmark') {
        callbacks.onBookmarkCard(data);
      } else if (kind === 'journal') {
        callbacks.onJournalCard(data);
      }
    }
  };

  function togglePin() {
    JournalStore.togglePin(entry.id);
  }
  function doDelete() {
    JournalStore.remove(entry.id);
    clearJournalDraft(entry.id);
    onBack && onBack();
  }

  // The pages before and after this one, by the day they were written, as the Journal lists them.
  var pages = JournalStore.all().sort(function(a, b) { return (a.created || a.updated || 0) - (b.created || b.updated || 0); });
  var here = pages.findIndex(function(e) { return e.id === entry.id; });
  var turnTo = function(e, word, next) {
    return e && onTurnTo ? (
      <button type="button" className={'bottom-nav-card' + (next ? ' next' : '')} onClick={function() { turned.current = true; onTurnTo(e.id); }}>
        <div className="bottom-nav-label">{word + ' \xB7 ' + JournalHelpers.shortDate(e.created || e.updated)}</div>
        <div className="bottom-nav-title">{JournalHelpers.entryDisplayTitle(e) || 'Untitled'}</div>
      </button>
    ) : null;
  };

  // Without a title of its own it goes by its date: its first words stand right below.
  var ownTitle = String(entry.title || '').trim();

  return (
    <ScreenLayout utility={utilityBar(true)}>
      <div className="jrn-viewer">
        {backHint ? (
          <div className="back-hint-row">
            <button className="back-hint-pill" onClick={jrnGoBack} aria-label={backTo}>
              <span className="back-hint-lead"><UiIcon name="back" size="sm" className="back-hint-arrow" />Back to</span>{' '}
              <WayBackTitle title={backHint.title} volumeLabel={backHint.volumeLabel} />
            </button>
          </div>
        ) : null}
        <div className="jrn-viewer-meta">
          <h1 className="jrn-viewer-title">{ownTitle || JournalHelpers.longDate(entry.created)}</h1>
          <div className="jrn-viewer-date">
            {ownTitle ? JournalHelpers.longDate(entry.created) + '\u00a0· ' : ''}
            <span className="jrn-card-time">{JournalHelpers.shortTime(entry.created)}</span>
            {/* An evening's writing is one writing; a page taken up again on a later day says which. */}
            {entry.updated > entry.created && JournalHelpers.longDate(entry.updated) !== JournalHelpers.longDate(entry.created) ? '\u00a0· Edited ' + JournalHelpers.shortDate(entry.updated) : null}
            {entry.pinned && '\u00a0· Pinned'}
          </div>
        </div>
        <div className="jrn-viewer-blocks">
          {(entry.blocks || []).map(function(b, i) {
            return (
              <JournalBlockView
                key={b.id || 'pos-' + i /* an old block without an id (pre-id data) keys by position, as its marks do */}
                block={b}
                callbacks={callbacks}
                entryId={entry.id}
                blockIndex={i}
              />
            );
          })}
        </div>
        {pages.length > 1 ? <div className="bottom-nav jrn-turn">{turnTo(pages[here - 1], 'Earlier', false)}{turnTo(pages[here + 1], 'Later', true)}</div> : null}
      </div>
      {menuOpen && (
        <JournalCardMenu
          entry={entry}
          hideOpen
          startStep={menuStep}
          onClose={function() { setMenuOpen(false); setMenuStep(0); }}
          onEdit={onEdit}
          onTogglePin={togglePin}
          onDelete={doDelete}
        />
      )}
    </ScreenLayout>
  );
}
