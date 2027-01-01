# CLAUDE.md — VOTReader-studio briefing

What every agent needs before touching code; the rest is in the files named at the end. Source paths such as `src/…`, `dist/` and `index.html` sit under `app/src/main/assets/`.

**Working dir:** `D:\VOTReader-studio` is the owner's own checkout; lanes and new contributors work in their own worktree under `.claude\worktrees\` (CONTRIBUTING.md §1).

## Current state

One JS codebase ships as the Android APK and a PWA (live, installable, full-offline at https://votreader.github.io/app/). The corpus is complete across every announced edition, with whole-Bible read-along for BRM KJV and Word of Promise NKJV. The Matthew edition is **"The Scriptures of Truth (read by Benjamin)"** (Corrected Version by Timothy, with The Lord), never "Sword of Truth". For anything newer than this file, `git log origin/main` and HISTORY.md are the truth. Work coordinates through `D:\Swarm`, and a green landing ships the moment its gates pass (Corbin, 09-21).

**Keep this file short** (it loads into every session): landed work goes to HISTORY.md's Closed-phases index (one line) and the month's file in `docs/history/`.

**Architecture quick-facts.**
- `function App()` is in `src/app.jsx` (kept under 800 lines); every screen dispatches from `buildScreenRoutes(deps)` in `src/ui/screen-routes.jsx`. Don't trust a module, line, file or byte count quoted in any doc: `ls`/`wc` the tree.
- Bundles: README.md "The bundle map". b/c/d/w and the corpora are minified; w is the search worker. `dist/app.min.css` is **render-blocking**, so it counts toward first paint with the cold-boot bundles.
- MiniSearch (bundle-d, `window.VotSearchMini`) is THE search engine.
- `.screen-scroll`'s scrollTop has exactly **five sanctioned writers**, and at most one may write at a time: read the lease block in `src/hooks/use-autoscroll.js`'s header before adding a sixth.

**Operational facts (load-bearing).**
- **The owner reads on the PWA, installed from Chrome on his Pixel 9 Pro (Corbin 2026-12-22); no APK is on his phone.** A change reaches him at the next web publish; nothing is built for, installed or run on his phone, though it is on wireless adb.
- **APKs** are written to `D:\VOTReader-build\<checkout>\app\outputs\apk\`, not `app/build/`. `daily\app-daily.apk` (`:app:assembleDaily`) is for a phone that has the APK: it upgrades in place and keeps its data. `debug\app-debug.apk` is for test devices. Never put a release-signed build over either (it needs an uninstall, which wipes the journal), and install only from the path your own build just wrote. Steps: CONTRIBUTING.md "Getting it onto the phone".
- **CORPUS_VERSION** goes up with any `books.js` / `matthew.js` / VOT-corpus edit, or web PWAs keep the old text. `npm run built` bumps it once per update; `tools/check-corpus-version.js` enforces it.
- **CSP script-src is sha256-hash-locked:** `npm run build` re-hashes the inline `<script>`s of index.html. NEVER hand-edit the `'sha256-…'` tokens (drift = black screen on the live PWA and in the WebView).
- **Devices:** adb is at `%LOCALAPPDATA%/Android/Sdk/platform-tools/`. The test S22 takes the debug build (`D:\Swarm\tools\s22-keep-current.py` keeps it current). Serials are in `D:\AgentMemory\Machine\Test Phones.md`, never in this public repo; `adb devices -l` names the model beside each, so name the device with `-s`. Emulators: `vot_api34` (WebView 113) is the verification floor; `vot_api28` (WebView 69) black-screens by design. **gh** is at `C:\Program Files\GitHub CLI\gh.exe` (authed as VOTReader).
- **Preview clean-slate** (load fresh bundles past the SW cache): `(async()=>{for(const r of await navigator.serviceWorker.getRegistrations())await r.unregister();for(const k of await caches.keys())await caches.delete(k);location.reload();})()`
- The code and the Pages deploy are `VOTReader/app`. **`VOTReader/VOTReader-studio` only redirects** the old Pages URL there.

## Settled calls

Not to be reopened without new evidence (the index of landed phases heads HISTORY.md):

- When the corpus lock's coverage grows but no corpus byte changed, `--rebaseline` it; never bump `CORPUS_VERSION` for coverage (a bump costs every client ~11 MB).
- The restored-name NT overlays (NKJV-R, KJV-R) come from `tools/gen-restored-nt.mjs`; never hand-edit its outputs.
- Peeks into a mixed-format collection (Holy Days) gate on SHAPE, not just resolution.
- The service worker refusing an install whose bytes disagree with `ASSET_INTEGRITY` is the feature.
- Content-hashed filenames were deliberately not done. The brace-expansion "high" advisory is a false positive.
- The skim indicator ([21]) is held for Corbin (08-03: "hold it for me and don't let me forget it in the future"): remind him of it, don't wait silently.

## User policies (durable directives, override defaults)

- **App name is "VOTReader"** (personal app; multi-user-shaped but no auth, no organization).
- **AI features are ALLOWED** (Corbin 2026-09-22) within limits: personal data stays on the device, no credentials, login or auth anywhere, and **no API key ever ships inside the PWA or the APK** (the PWA is public). The retired LiteLLM nim-proxy stays retired.
- **No usage statistics in the app (Corbin 2026-09-25):** no counters, events or telemetry notice unless he asks. The one exception (Corbin 2026-09-26) is Cloudflare Web Analytics' standard beacon in `index.html`: one page view per app open, no cookies, numbers only in his Cloudflare dashboard, nothing about it shown in the app.
- **NO security risks:** anything that could leak personal data or expose a service on the LAN is a defect, not a polish item.
- **Android Google backup is on (Corbin 2026-10-23),** to his own Google account: the cloud gets one copy of the newest local snapshot and the plan-reminder prefs, no audio, kept songs, journal photos or memos; the new-phone transfer also carries the WebView storage. Android 12+ sends to the cloud only from a phone with a screen lock, end-to-end encrypted; Android 8-11 with or without a lock, and 8.x never end-to-end encrypted. A restore needs the same signing key (debug: `~/.android/debug.keystore` on this laptop). What goes and why, and why 8-11 has no `requireFlags`: `data_extraction_rules.xml` and `full_backup_content.xml` in `res/xml/`. Export/Import in Settings → "Your Data" stays the full, user-owned backup, media included.
- GitHub identity **VOTReader** (the repo is public, for GitHub Pages) and Garden images on `VOTReader/votreader-assets` releases are fine for now.
- **Offline audio on the web goes through the relay (Corbin 2026-09-26):** `relay/` passes on ONLY the votreader-assets `audio-*` mp3s, for the PWA's offline saves, and logs nothing. Streaming stays direct from GitHub. Details: `relay/README.md`.
- No Play Store thinking until everything else is done; it would also need Timothy's permission first.

## Permanent rules (never violate)

1. **Verse ranges always use ASCII hyphen `-`**, never en dash `–` or em dash `—`: keys, refs, labels, cites, anywhere the renderer parses a range. The em dash is fine **only** as separator in compound nkjv values: `"Exodus 12:6 — verse text | Exodus 12:18-20 — verse text"`.
2. **All JSON-style delimiters are ASCII `"`** (or `'` if you must). Smart quotes go INSIDE string values only. A literal ASCII `"` inside a value is escaped: `\"`.
3. **Run `check_balance.py` after every batch edit**, above all on agent-generated or transcribed text. `npm run check` does it too when a file in `src/data/` changed.
4. **Footnote NKJV text uses decimal verse markers** (`"19. text 20. text"`) for multi-verse refs, never Unicode superscripts (`¹⁹text ²⁰text`): mixed formats fall through to white text instead of the gold `verse-sup`.
5. **Blobs: never `FileReader.readAsArrayBuffer()` or `readAsDataURL()` on anything over 1 MB.** It loads the whole blob into heap and runs out of memory on budget devices (2-3 GB RAM). `URL.createObjectURL(blob)` for playback and images, `blob.stream()` for streaming, `blob.slice()` for parts. The only exception is the export path (W2.6), which takes blobs one at a time with size guards.
6. **esbuild targets `--target=chrome108`** on build:b/c/d/w/css and the corpus/data minify (`tools/minify-bundle.mjs`), and the floor is a HARD contract for **runtime APIs**: esbuild lowers syntax but cannot polyfill. Guard an API newer than Chromium 108 with feature detection, or raise the floor deliberately; an unguarded one is a silent black screen. Verify boots with `npm run walks -- start pages` (pages takes away what is newer than the floor) or a modern-WebView emulator. **Safari's floor is 16.4** (iOS/iPadOS 16.4): bundle-d holds regex lookbehinds older Safari cannot parse, and such a browser gets index.html's "too old" message. build:css also targets `safari16.4,ios16.4`, so esbuild writes the `-webkit-` prefixes; `app.css` does not.

## Editing principles

1. **No regex at file scope** (`sed`, scripted replaces to "patch" footnotes). User has been burned by this. Local string replacements only.
2. **Preserve other letters.** When editing letter N in a multi-letter file, only touch letter N.
3. **No new content.** Holy Days is a ghost album, curated cross-references from the other volumes (each entry carries a `sourceLabel`): author no originals there, no letter that isn't on the live website, and no `metaAddendum` on a letter without an "Also read" there.
4. **No Hidden Manna letter** comes in (`HIDDEN_MANNA_TITLES` in `index.html`; Corbin 2026-12-25: "not to be in our app").
5. **Format-preserving.** Match the file's existing format: Volume Two uses unquoted JS keys (`id: "..."`) and is the gold standard, so never change it; old volumes use quoted ones (`"id": "..."`).
6. **No bandaid renderers.** If text is broken, fix the source data, not the renderer. White verse numbers are never a CSS patch: fix the data or the renderer's own fault.
7. **Footnote audience**, never both kinds in one letter:
   - Volumes (Format A) → raised gold numbers → tap → the note card (`NoteCard.jsx`) w/ NKJV verse
   - WTLB / Blessed (Format B) → inline `(Book X:Y)` cite → tap → bottom sheet w/ NKJV verse
   - Holy Days entries inherit Format A or B based on `entry.type`

**CRITICAL:** Only edit files in `app/src/main/`. Never touch `app/build/`. Never edit an `app.OLD-*` backup.

## Tests and landing

The full flow is CONTRIBUTING.md §5; `npm run check -- list` names every check and walk there is.

- **Done means live.** `npm run ship live` takes this branch's commits onto `main` and to the readers in a few minutes: built once, tested once by what they touch, published at once. `npm run ship` leaves them for the next of the five publishes a day. Corbin 2026-12-31: "I want to be able to tell claude 'hey, fix xyz' and as soon as it's done, the update appears live". Ship each change when it is done, without testing it beforehand.
- **Commit only what you wrote.** `dist/`, the names lists and the hashes come once per update, in `chore(build): the built files`. Never `git stash` (one stack for every worktree). One logical change per commit; conventional subjects (`feat(scope): …`, `fix(scope): …`, `docs: …`); linear, never a merge commit.
- **A test earns its place** by standing between a reader and something he would really meet. No test that only reads the source for words, repeats the code, or has to change with every update (Corbin: "I'm tired of a labyrinth of maybe or maybe-not-helpful tests"); what the app looks like is proved by a browser walk.
- **Live:** `npm run ship live` comes back when readers have it. Otherwise 06:00, 10:48, 15:36, 20:24 and 01:12 in Denver; `npm run check:live` tells. Then post one DONE line with the hash (`D:/Swarm/post.sh`, CONTRIBUTING.md §7).

## App failed to load?

`py -3.13 check_balance.py --strict` from the checkout root (once: `py -3.13 -m pip install -r requirements-dev.txt`) parses every data file and flags what breaks Permanent Rules 1-3.

| Symptom | Root cause | How to detect |
|---|---|---|
| Black screen at app start | Unescaped `"` inside a string value (`""Hear, O My people..."" `) | esprima parse error |
| Black screen at app start | Smart quotes used as delimiters (`“t”: “text”`) | `check_balance.py` |
| Verse numbers render as **white inline text** | En dash in a verse range (`Exodus 12:18–20`) | `check_balance.py` dash check |
| The note card has no words for a cite | Translation tag mismatch in the `nkjv` dict key (`"John 14:6 (CJB)"`) | by hand |
| Tap-through to the wrong letter | Letter-link `letterTitle` misattributed | by hand, against the page |

## Working-directory health check

Setup, build and preview: CONTRIBUTING.md §2. Preview only via `tools/preview-server.py` (`.claude/launch.json` points the preview tool at it): plain `python -m http.server` serves stale bundles after a rebuild, and the preview server binds **127.0.0.1 only**, so don't add a host flag. Does it boot and draw: `npm run walks -- start pages`. npm runs in Git Bash (PowerShell's execution policy blocks `npm.ps1`).

## Where everything else lives

| File | What it holds |
|---|---|
| `docs/APP-MAP.md` | **the app at one look**: every place, its address, its screen id, its file; where a new one is wired in |
| `docs/FEATURE-MAP.md` | everything a reader can do, where he does it, the file behind it; every row of Settings |
| `CONTRIBUTING.md` | worktrees, build, tests, the gate order, landing, the APK path, coordinating through `D:\Swarm` |
| `README.md` | the front door: quick start, repository layout, bundle map, doc map |
| `ARCHITECTURE.md` | deep reference: annotations, COLLECTIONS, navigation, read-along, audio, lazy corpora |
| `HISTORY.md` | the Closed-phases index and the CORPUS_VERSION changelog; the detailed log is in `docs/history/YYYY-MM.md` |
| `BRIDGES.md` | every `window.__*` bridge; change it in the same commit as the bridge |
| `docs/DATA-FORMATS.md` | data formats A-D, collection by collection, and the letter counts vs. the live website |
| `docs/WORDS.md` | the app's own words: one name for one thing, and how a label, an error or an empty page is written |
| `docs/SEARCH-MAINTENANCE.md` | keeping search good: the five benches, how to judge a change, rebuilding the meaning pack, what was tried and failed |
| `D:\Swarm\PROTOCOL.md`, `D:\Swarm\BOARD.md` | the agent network's rules and its board |
