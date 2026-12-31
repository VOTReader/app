/* ═══════════════════════════════════════════════════════════════════════
   AboutScreen — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Eager on purpose, and it must stay that way: use-tabs.js opens a fresh
   install ON this screen (screen = !AboutSeenFlagStore.is() ? 'about' :
   'home'), so a lazy About would put a bundle fetch in front of the very
   first paint a new reader ever sees. Landing 23 tried it and the browser
   look caught it.
   ═══════════════════════════════════════════════════════════════════════ */

/** The credited song makers in the loaded catalog, most songs first; [] before it loads. @returns {string[]} */
export function songMakers() {
  const cat = typeof SongCatalog !== 'undefined' && SongCatalog.loaded ? SongCatalog : null;
  if (!cat) return [];
  /** @type {Map<string, number>} */
  const count = new Map();
  for (const s of cat.songs()) if (s.cr && !s.hid) count.set(s.cr, (count.get(s.cr) || 0) + 1);
  return Array.from(count.keys()).sort((a, b) => count.get(b) - count.get(a));
}

/** Re-render About when the song catalog lands, and ask for it once About has painted (s18.4): a fresh install opens
    here, before Home asks for it (the same once-per-launch fetch, HomeScreen's useSongCatalogCount). */
function useSongCatalog() {
  const cat = typeof SongCatalog !== 'undefined' ? SongCatalog : null;
  useStoreVersion(cat);
  React.useEffect(() => {
    if (!cat || cat.loaded) return undefined;
    const t = setTimeout(() => { if (!cat.loaded) void cat.load(); }, 1500);
    return () => clearTimeout(t);
  }, [cat]);
}

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { ListGroup, ListRow, SectionLabel, UiButton } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { useBuildInfo, versionWords, LinkRow, SourceRow } from '../components/about-parts.jsx';
import { InstallRow } from '../components/InstallCard.jsx';
import { TOUR_LENGTH, TOUR_TASKS } from '../../utils/tour-steps.js';
import { openWhatsNew } from '../../utils/whats-new.js';
import { markFirstRunSession } from '../../utils/unasked.js';
import { useInnerBack } from '../../hooks/use-inner-back.js';
import { useInnerPlace } from '../../hooks/use-inner-place.js';
import { keepView, useTabView } from '../../utils/tab-view.js';
import { deviceCopy } from '../../utils/device-word.js';
import { openWrite } from '../../utils/write-door.js';
import { translationOptions } from '../../data/translations.js';

/** The install, named by what it does as the tasks are; a tap opens the steps for this browser. @param {any} props */
const InstallTask = ({ icon: _icon, title, meta, ...row }) => (/^Put /.test(meta) ? <ListRow {...row} noLead title={meta} /> : <ListRow {...row} noLead title={title} meta={meta} />);

/** What you can do (Corbin 12-25: "concise but informative and optional"): each row a thing to do, and a tap shows
    where it is done, on the page itself (utils/tour-steps.js). @param {{ able: { search?: boolean, continue?: boolean, bookmark?: boolean } }} props */
function Tasks({ able }) {
  const tasks = TOUR_TASKS.filter((t) => !t.needs || able[t.needs] !== false);
  return (
    <>
      <ListGroup ariaLabel="The app">
        <ListRow noLead title="Show me around" meta={TOUR_LENGTH} onClick={() => TourController.start()} />
        <InstallRow Row={InstallTask} />
      </ListGroup>
      {[...new Set(tasks.map((t) => t.group))].map((g) => (
        <ListGroup key={g} label={g}>
          {tasks.filter((t) => t.group === g).map((t) => <ListRow key={t.id} noLead title={t.title} meta={t.meta && deviceCopy(t.meta)} onClick={() => TourController.show(t.id)} />)}
        </ListGroup>
      ))}
    </>
  );
}

/** A link out of the app, in a credit's words. @param {{ href: string, children: any }} props */
const Out = ({ href, children }) => <a className="ws3-credit-link" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

/* Timothy's own words for these pages (his list to Corbin, 2026-12-30), each as he typed it. */
const WHAT_THEY_ARE = <>The Volumes of Truth are the Word of The{'\u00a0'}Lord, which HE has spoken for/to us since <span className="about-year">2004—</span><span className="about-whole">“One on-going testament to God’s glory.”</span></>;
const MADE_FOR = ['Made for personal study', 'by a believer'];
/** The Volumes' own line. He wrote 2004-2026; it goes on with the year. */
const copyrightLine = () => 'Copyright © 2004-' + Math.max(2026, new Date().getFullYear()) + ' ~ All Rights Reserved.';

/** What the translations owe their makers, from their own lines (index.html, `credit`): a card for each thing said, under
    the names it is said of. Its [words](address) are links. */
function TranslationCredits() {
  /** @type {Map<string, string[]>} */ const said = new Map();
  for (const o of translationOptions()) if (o.credit) said.set(o.credit, [...(said.get(o.credit) || []), o.label]);
  return [...said].map(([credit, names]) => (
    <div key={credit} className="ui-card ws3-credit">
      <p className="ws3-credit-title">{names.join(' and ')}</p>
      <p className="ws3-credit-text">{credit.split(/\[(.+?)\]\((.+?)\)/).map((s, i, all) => (i % 3 === 1 ? <Out key={i} href={all[i + 1]}>{s}</Out> : i % 3 ? null : s))}</p>
    </div>
  ));
}

/** Credits and privacy (ab-credits): privacy first. Shared by About and the first run's Credits and privacy page.
    @param {{ makers: string[] }} props */
function CreditsBody({ makers }) {
  return (
    <>
      {/* Privacy first (ab-credits); pp1: the public privacy policy (the page Google Play links to). */}
      <SectionLabel>Privacy</SectionLabel>
      <div className="ui-card ws3-credit">
        <p className="ws3-credit-title">{deviceCopy('No account. What you write stays on this phone and in your own backups.')}</p>
        <p className="ws3-credit-text">Recordings and the Garden’s pictures come from the internet, unless you download them.</p>
        <p className="ws3-credit-text"><Out href="https://votreader.github.io/app/privacy.html">Privacy policy</Out></p>
      </div>
      <SectionLabel>The Volumes of Truth</SectionLabel>
      <div className="ui-card ws3-credit about-volumes-credit">
        <p className="ws3-credit-title"><Out href="https://www.thevolumesoftruth.com">TheVolumesof<wbr />Truth.com</Out></p>
        <p className="ws3-credit-text">{copyrightLine()}</p>
      </div>
      {/* CC-BY obligation for the Scripture Web's cross-reference dataset (AboutScreen.test.jsx pins the first-run copy). */}
      <SectionLabel>Connected verses</SectionLabel>
      <div className="ui-card ws3-credit about-credit">
        <p className="ws3-credit-title"><Out href="https://www.openbible.info/labs/cross-references/">OpenBible.info</Out></p>
        <p className="ws3-credit-text">The connections between verses, and the verses readers voted for on each topic. Used under CC-BY.</p>
      </div>
      {/* Songs of the Letters (L8): the consented credits the catalog publishes (never an email), most songs first. */}
      <SectionLabel>Songs of The Volumes of Truth</SectionLabel>
      <div className="ui-card ws3-credit about-songs-credit">
        <p className="ws3-credit-title">Made by believers</p>
        <p className="ws3-credit-text">AI songs using lyrics from and inspired by The Volumes of Truth. Most made using Suno (suno.com). Shared freely, never sold.</p>
        {makers.length ? <p className="ws3-credit-text">With songs by: {makers.join(', ')}, and others of the flock.</p> : null}
      </div>
      <SectionLabel>Bible translations</SectionLabel>
      <div className="ui-card ws3-credit about-tsot-credit">
        <p className="ws3-credit-title">TSOT</p>
        <p className="ws3-credit-text">The Volumes of Truth New Testament Study Bible (Matthew) is a revised version of the Book of Matthew (NKJV), corrected for significant translation errors such as the name of The Messiah, hell and hades, etc. However, the names of other people were not corrected. Only The Messiah’s name was restored. Also included are footnotes from the Bible and excerpts from The Volumes of Truth, which expand on, clarify, and bring greater understanding to the Book of Matthew.</p>
        <p className="ws3-credit-text"><Out href="https://trumpetcallofgod.com/pdfs/New_Testament_Study_Bible-Matthew.pdf">trumpetcallofgod.com/pdfs/<wbr />New_Testament_<wbr />Study_Bible-Matthew.pdf</Out></p>
        <p className="ws3-credit-text">Copyright © 2025. All Rights Reserved.</p>
      </div>
      <TranslationCredits />
      {/* The words under a verse (tools/gen-original-words.py): CC BY 4.0, and Strong's Hebrew dictionary CC BY-SA, as our copy of it is. */}
      <div className="ui-card ws3-credit about-words-credit">
        <p className="ws3-credit-title">Hebrew and Greek</p>
        <p className="ws3-credit-text">The words, their English and their grammar: <Out href="https://www.stepbible.org">STEPBible.org</Out>, Tyndale House Cambridge, CC BY 4.0, adapted. Strong’s dictionaries (1890): Open Scriptures, CC BY-SA.</p>
      </div>
    </>
  );
}

/* WS3 settings (ab-about, ab-credits): About reached from Settings is a page of rows, with Credits and privacy and
   What you can do as pages of their own. The first run is the one-page welcome below. */
function AboutHome({ onBack, onYourData, able }) {
  // straight: What you can do opened from Settings, so Back is Settings
  const [{ page, straight }, setView] = useTabView('about', { page: 'about', straight: false });
  const setPage = (/** @type {string} */ to) => setView({ page: to });
  useInnerPlace('about', page === 'about' ? '' : page);
  React.useEffect(() => { keepView('about', { page, straight }); }, [page, straight]);
  const [buildInfo, refresh, update] = useBuildInfo();
  const v = versionWords(buildInfo);
  const title = page === 'credits' ? 'Credits and privacy' : page === 'features' ? 'What you can do' : 'About VOTReader';
  const first = page === 'about' || straight, back = first ? onBack : () => setPage('about');
  useInnerBack(first ? null : back);
  const makers = songMakers();
  return (
    <ScreenLayout hideTabsBtn utility={{ title, onBack: back, backLabel: first ? 'Back' : 'Back to About VOTReader' }}>
      <div className="ws3-about" key={page}>
        {page === 'about' ? (
          <>
            <p className="ws3-about-lead">{WHAT_THEY_ARE}</p>
            <p className="ws3-about-line">{MADE_FOR.join(' ')}</p>
            <div className="ui-group">
              <SourceRow />
              <LinkRow href="https://drive.google.com/drive/folders/1AHCUx6sl5yPGGXHFE0k73JRCk7Ph3D9s" title="Pictures and films to share" meta="Google Drive" />
              {typeof onYourData === 'function' ? (
                <ListRow noLead title={deviceCopy('Your notes stay on this phone')} meta="Back them up in Your data" onClick={onYourData} />
              ) : null}
            </div>
            <SectionLabel>This app</SectionLabel>
            <div className="ui-group">
              <div className="ui-row no-lead ws3-version">
                <span className="ui-row-text">
                  <span className="ui-row-title">{v.title}</span>
                  <span className="ui-row-meta" role="status">{v.line}</span>
                </span>
                {v.update || buildInfo.updating
                  ? <UiButton small kind="primary" className="ws2-pill-btn" disabled={!!buildInfo.updating} onClick={() => { void update(); }}>Update</UiButton>
                  : <UiButton small className="ws2-pill-btn" disabled={buildInfo.state === 'loading'} onClick={() => { void refresh(true); }}>Check for updates</UiButton>}
              </div>
              <ListRow noLead title="What’s new" onClick={() => { void openWhatsNew(); }} />
              <ListRow noLead title="What you can do" onClick={() => setPage('features')} />
              <ListRow noLead title="Show me around" meta={TOUR_LENGTH} onClick={() => TourController.start()} />
              <ListRow noLead title="Credits and privacy" onClick={() => setPage('credits')} />
              <ListRow noLead title="Send feedback" meta="Something wrong, or an idea? No name needed." onClick={openWrite} />
            </div>
            {v.build ? <p className="ws3-about-build">{v.build}</p> : null}
            <p className="ws3-about-build">{copyrightLine()}</p>
          </>
        ) : page === 'credits' ? (
          <CreditsBody makers={makers} />
        ) : (
          <Tasks able={able} />
        )}
      </div>
    </ScreenLayout>
  );
}

/** A narrow phone at 180% breaks the site's address before ".com", not mid-word (hub 18:05). @param {string} t */
const breakBeforeCom = (t) => { const m = /\S+\.com\S*/.exec(t); if (!m) return t; const i = m[0].indexOf('.com');
  return <>{t.slice(0, m.index)}<span className="about-whole">{m[0].slice(0, i)}<wbr />{m[0].slice(i)}</span>{t.slice(m.index + m[0].length)}</>; };

/* The first run's points (fr-1). newcomer (2026-11-27, mock 3-first-run-B, cleared by the hub): the welcome is one
   page, and the two points that keep the app from passing for the official site stay on it, without that word: the app calls nothing
   official, not even to say what it is not (Corbin 11-18 02:09, DECISIONS; e2e:official). */

const WELCOME_POINTS = [
  ['pen', ...MADE_FOR],
  ['out', 'Source:', 'TheVolumesofTruth.com'],
];
/* What the app holds, in one line. */
const WELCOME_HOLDS = 'Includes: The Volumes of Truth and the Bible in their entirety, Bible/Letter Studies, and audio for every Letter of The Volumes and every chapter of the Bible.';

/**
 * The first run: one page (newcomer, Corbin 2026-11-27: "Make sure new users aren't bombarded with info, only what is
 * essential to use the app"). What the app is, what it holds, the two source points, Begin reading, and the tour as a
 * quiet link: the one place the tour is offered unasked. "What you can do" is in Settings and About.
 * @param {{ onContinue: () => void, onBack: () => void, firstRun?: boolean, onYourData?: (() => void) | null, onTour?: (() => void) | null, onMove?: (() => void) | null, able?: { search?: boolean, continue?: boolean, bookmark?: boolean } }} props
 */
export function AboutScreen({ onContinue, onBack, firstRun = true, onYourData = null, onTour = null, onMove = null, able = {} }) {
  const [page, setPage] = React.useState(/** @type {number | string} */ (1));
  useSongCatalog();
  // The welcome ran in this session: nothing unasked follows it until the next one (utils/unasked.js).
  React.useEffect(() => { if (firstRun) markFirstRunSession(); }, [firstRun]);
  // Back on Credits returns to the welcome, the phone's Back too.
  useInnerBack(firstRun && page !== 1 ? () => setPage(1) : null);
  if (!firstRun) return <AboutHome onBack={onBack} onYourData={onYourData} able={able} />;
  if (page === 'credits') {
    return (
      <ScreenLayout utility={{ title: 'Credits and privacy', onBack: () => setPage(1), backLabel: 'Back to Welcome' }} hideTabsBtn>
        <div className="ws3-about"><CreditsBody makers={songMakers()} /></div>
      </ScreenLayout>
    );
  }
  return (
    <ScreenLayout utility={null} hideTabsBtn>
      <div className="ws4-fr is-page-1">
        <div className="ws4-fr-top">
          <div className="ws4-fr-orn" aria-hidden="true">◆</div>
          <p className="ui-label ws4-fr-kicker">Welcome to</p>
          <h1 className="ws4-fr-name">VOTReader</h1>
          <p className="ws4-fr-lead">{WHAT_THEY_ARE}</p>
        </div>
        {/* Its own row of the page, so at large text it can follow the source points (app.css .vot-large-text). */}
        <p className="ws4-fr-holds">{WELCOME_HOLDS}</p>
        <div className="ws4-fr-points">
          {WELCOME_POINTS.map(([icon, head, text]) => (
            <div key={icon} className="ws4-fr-point">
              <span className="ui-row-lead" aria-hidden="true"><UiIcon name={icon} /></span>
              <p><b>{head}</b> {breakBeforeCom(text)}</p>
            </div>
          ))}
        </div>
        <div className="ws4-fr-foot">
          {/* The e2e walks and tools/first-run.mjs find this button by its name "Begin Reading" (21 tools). */}
          <UiButton kind="primary" wide ariaLabel="Begin Reading" onClick={onContinue}>Begin reading</UiButton>
          {typeof onTour === 'function' ? (
            <UiButton kind="text" wide onClick={onTour}>Show me around first · 1 min</UiButton>
          ) : null}
          {/* A reader's new phone meets this page too, and his notes are on the old one. */}
          {typeof onMove === 'function' ? <UiButton kind="text" wide onClick={onMove}>I have used VOTReader before</UiButton> : null}
          <UiButton kind="text" wide onClick={() => setPage('credits')}>Credits and privacy</UiButton>
          <p className="ws3-about-build">{copyrightLine()}</p>
        </div>
      </div>
    </ScreenLayout>
  );
}
