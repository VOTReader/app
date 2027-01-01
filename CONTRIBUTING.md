# Contributing to VOTReader

> Last updated 2026-12-27. Read README.md first; it has the quick start, the bundle map and the doc map. CLAUDE.md
> is the agent briefing (current state, product rules, permanent data rules); the data formats are in docs/DATA-FORMATS.md.

The order here is the order of a change: where you work, how you build and test, what the gates check, how a
commit lands, and how you stay out of the way of the other sessions working on the same repo.

---

## 1. Where to work

**`D:\VOTReader-studio` is the owner's own checkout.** Never edit files in it and never run a git command that
changes it (checkout, switch, stash, reset, pull, rebase). It may be dirty, and that work is the owner's.

Work in your own git worktree, on your own branch, cut from `origin/main`:

```sh
git -C D:/VOTReader-studio fetch origin
git -C D:/VOTReader-studio worktree add .claude/worktrees/<name> -b <branch> origin/main
```

- **Never check out `main` in a worktree.** Git lets one worktree hold a branch, so a worktree parked on `main`
  makes `git checkout main` fail everywhere else. You never need a local `main`: you land with
  `git push origin HEAD:main` (section 5).
- **Gradle needs `local.properties`** (gitignored, so a new worktree has none). Copy
  `D:\VOTReader-studio\local.properties`; it carries `sdk.dir` and `vot.buildDir`. The build directory is derived
  per checkout (`<vot.buildDir>/<checkout-name>/app`), so copies never share one. Typing a value by hand? Escape
  the drive colon (`vot.buildDir=D\:/VOTReader-build`), then re-run lint with `--rerun-tasks`, because
  `local.properties` is not a declared input of the lint task and a cached result will lie to you.
- **The hook path is shared by every worktree.** On this machine `core.hooksPath` is the absolute
  `D:\VOTReader-studio\.githooks`, so your commits run the hooks that are on main, on your tree. To run your own version
  of them: `git -c core.hooksPath=.githooks commit …`.

---

## 2. Build and preview

```sh
git config core.hooksPath || git config core.hooksPath .githooks   # the hooks: shows the setting, or turns them on
sh tools/install-merge-drivers.sh   # once per clone: dist/, service-worker.js and index.html stop conflicting on generated lines
npm ci                        # Node 22+ (.nvmrc pins 24), exact lockfile
npm run build
python tools/preview-server.py 8090 app/src/main/assets    # then open http://127.0.0.1:8090/
```

`npm run build` runs, in order: `tools/build.py` (bundle-a and the three corpus bundles), esbuild for bundles
b, c, d and w (the search worker; all `--bundle --target=chrome108 --minify`, b, c and d `--format=iife`,
w `--format=esm`; b, c and d also `--charset=utf8`) and the CSS (`--minify --target=chrome108,safari16.4,ios16.4`), `tools/sync-csp-hashes.js` (the CSP
`script-src` hashes of index.html's inline scripts) and `tools/sync-sw-version.js` (the service worker's
`CACHE_VERSION` and its `ASSET_INTEGRITY` hashes). The built files are in git, and `npm run check` fails when they are not what the
source builds, but your commits leave them alone: they come once per update, in one commit on top (section 5).

- Preview only with `tools/preview-server.py` (no-store caching, 127.0.0.1 only). `python -m http.server` serves
  stale bundles after a rebuild. A dev server that can expose the tree on the LAN is a defect.
- The service worker caches aggressively. For a clean slate in the preview, run the snippet under "Preview
  clean-slate" in CLAUDE.md.
- The walks (`npm run walks`) start their own servers on
  OS-assigned ports. Nothing needs to be running first. Never give an e2e harness a fixed port: a reused port once
  let a gate pass while serving another worktree's files.
- On Windows, run npm from Git Bash (PowerShell blocks `npm.ps1`).

**Rules that break the build in silence if you forget them:**

- `--target=chrome108` is the floor. esbuild lowers new syntax to it, but it cannot polyfill a runtime API newer
  than Chromium 108; such an API needs a feature-detected guard.
- Never hand-edit the `'sha256-…'` tokens in index.html. `npm run build` re-derives them; `npm run check:csp`
  verifies. A drifted hash is a black screen on the live PWA and in the WebView.
- `src/app.jsx` has an 800-line ceiling (`npm run check:app-size`). A new App()-level concern goes in a hook under
  `src/hooks/`.
- A new or renamed `window.__*` bridge goes into BRIDGES.md in the same commit.

---

## 3. The bundle map in practice

README.md has the table. What follows is what you do with it.

**Adding a screen:**

1. Write it under `src/ui/screens/`, with a colocated `*.test.jsx`.
2. Import it in `src/ui/_entry-d.js` and add it to that file's `Object.assign(window, {...})`. Every screen ships in
   bundle-d: code is not split since lz1 (2026-10-13; the measurements and the reasons are in ARCHITECTURE.md,
   "Lazy corpora").
3. Route it in `src/ui/screen-routes.jsx`. A screen that reads a corpus waits for it the way the reading screens do:
   `_corpusView(window.__votCorpus, window.__loadVotCorpus, 'Loading…')` (or `_kickVot`) until it has landed.
4. Re-measure: `npm run check:bundle-budget`. Each ceiling sits at most 3% over its measured size; growth past it is
   cut, or the row gets a decision line in Corbin's words (`decision: { by: 'Corbin', date, words, max }`, naming the ceiling it approves), and a ceiling
   left more than 8% above the real size has to come down. bundle-d and the cold-boot total may grow as they need (Corbin
   2026-12-27: "Both can grow to whatever they need, if it's a good coding move."): judge whether the bytes earn their place,
   then raise `max` and `measured` in the same commit. Squeezing raw bytes to fit buys a reader nothing: 17 KB of shortened
   names took 1 KB off an 816 KB download and nothing off the parse time (measured 2026-12-27).

**A new lazy code bundle** was the e-h design from 2026-08 to 2026-10, and it was reversed: it saved ~60 ms on Android
and cost a shipped bug, two mixed-build races and an 8 s stylesheet stall. Do not split code again without a phone A/B
that shows more than that. New DATA (a corpus, a translation, a model) stays lazy, through the loaders below.

**A module two bundles import is bundled twice**, so each bundle gets its own copy of its module-scope variables.
A module that holds state and is shared across b/c/d keeps that state in `sharedState` (`src/utils/shared-state.js`),
or the other bundle calls bundle-b's window global instead of importing it. `npm run check -- shared-state`
(`tools/check-bundle-state.js`) refuses anything else; a harmless memo goes in its `ALLOWED` list
with the reason.

**The corpora** load through `__loadBibleCorpus()`, `__loadMatthewCorpus()` and `__loadVotCorpus()`. Screens wait
on them through the same corpus objects. The contract and its one race class are in ARCHITECTURE.md, "Lazy corpora".

---

## 4. Tests

| What | Command |
|---|---|
| what your change can touch, of everything below | `npm run check` |
| some of it, by name: a check, a walk, a test file | `npm run check -- lint tabs`, `npm run check -- list` for the names |
| all of it | `npm run check -- all` (runs every night on `main`) |
| every test of before 2026-12-31 (19,800), on today's app; nothing here changes | `npm run old-tests`; the old walks: `npm run old-tests walks` |
| "bring back all the tests": they are back for good, in one commit | `npm run old-tests back`, then `npm run ship` |
| all JS tests | `npm run test` (vitest; jsdom, fake-indexeddb, Testing Library) |
| one file | `npx vitest run app/src/main/assets/src/stores/records.test.js` |
| the built app walked in a real browser | `npm run walks -- NAME` |
| Kotlin unit tests | `./gradlew :app:testDebugUnitTest` (JDK 21) |

- Tests sit next to their source as `*.test.js(x)`. Tests of gate scripts and of the built bundles live in `tools/`.
  React-as-global and the `window.__*` stubs are in `vitest.setup.js`.
- **A test earns its place.** It stands between a reader and something he would really meet: words he wrote gone, a page that
  does not open, a wrong verse. One that only repeats the code, reads the source for words, or has to be changed with every
  other update goes. What the app does is proved by a vitest that does it; what it looks like by a walk.
- A new walk is one line in `tools/walks.mjs`, a new check one line in `tools/check.mjs`, each with the files that wake it.
- A test file runs when a file it reaches changes (`tools/touched.mjs`). It runs in the vmThreads pool; the few that cannot are
  named in `vitest.isolated.txt`. What fails is run once more by itself before it counts.
- **No dates that pass.** On Mondays the whole suite runs with the clock 400 days ahead.
- **Never quote a number you did not just produce.** Test counts, bundle sizes and report totals drift with every
  landing, and a report directory another session also writes to holds whoever finished last. Run it yourself,
  then quote it.

---

## 5. From a change to the readers

```sh
npm run ship                # this branch's commits go onto main, tested once
npm run ship live           # and readers have them: published at once; it comes back when they are live
npm run ship fix-a fix-b    # the same for other branches, or single commits
npm run ship try            # everything but the push
```

(From a checkout older than this: `node D:/VOTReader-studio/tools/ship.mjs`.)

`tools/ship.mjs` takes `main` as it is, puts the commits on top in their order, builds once, tests what they can touch
(`npm run check`) and pushes. That is the only time anything is tested: GitHub only publishes. The work is done in a checkout of
its own (`.claude/worktrees/ship`); yours is not touched, and what you have not committed is not in it.

- One ship at a time. What is asked for meanwhile goes together with the next; when that fails, each by itself.
- A change that does not fit leaves `main` as it was, and the message names the commit, the files and what they clash with:
  `git fetch origin && git rebase origin/main`, settle it there, ship again.
- Red: it prints what failed and how to run only that. All of it is in `.git/vot-ship/last.log`.
- A plain push to `main` is turned away by the push hook unless ship passed that very tree.

### What a commit holds

What somebody wrote. The built files (`dist/`, the names lists, the hashes in `service-worker.js` and `index.html`, the
reading order) come once per ship, in `chore(build): the built files`. So two changes never meet in a built file.
`npm run build` to look at your work is fine at any time: leave what it writes uncommitted. `CORPUS_VERSION` likewise: it goes up
once when the texts differ from `main`'s. Subjects follow conventional commits; one logical change per commit, linear, no merges.

### The publish

`.github/workflows/deploy-web.yml` puts `main` on GitHub Pages in about a minute: five times a day, 4 h 48 min apart (06:00,
10:48, 15:36, 20:24 and 01:12 in Denver), and at once with `npm run ship live`. `tools/publish.mjs` lays out the committed app
with what only the website has:

- `first/` (`tools/first-words.mjs`): each letter, entry and chapter a shared link can name as one small page, shown while the app
  loads on a first visit. Making them opens the app and its pages in a browser: when it does not open, nothing is published.
- one small file for each page of the app and `404.html` (`tools/link-pages.mjs`): the card a messenger draws, and the way on.
- `whats-new.json`, from the `What's new:` lines of the commits.

Afterwards it compares what is online with what was sent, byte for byte. `npm run check:live` asks the same from here.

### Rolling back

`git revert` the commits that broke it, then `npm run ship live`. `main` is always what is live or about to be, so the way back
is a new commit, never an old one published again. A build whose bytes do not match its own `ASSET_INTEGRITY` never installs:
open readers keep the one they have.

### Getting it onto the phone

The owner reads on the PWA, installed from Chrome on his Pixel 9 Pro: a change reaches him with the next publish, and
nothing is installed on his phone. A phone that has the APK gets a change only through a new build. It runs the
`daily` build: debug's key and versionCode with debugging off, so it upgrades the install in place and keeps its data:

```sh
npm run build
./gradlew :app:assembleDaily
adb -s <serial> install -r "D:/VOTReader-build/<checkout-name>/app/outputs/apk/daily/app-daily.apk"
```

Test devices (the S22, emulators) take `:app:assembleDebug` and `apk/debug/app-debug.apk`, which WebView DevTools
and `run-as` can reach. Never install a release-signed build over a reader's app: that needs an uninstall, and
an uninstall wipes the journal.

The APK lands outside the repo, under `D:\VOTReader-build\<checkout-name>\` (from `vot.buildDir`). Install the
file your own build just wrote, never one from a remembered path: an APK another checkout built installs the wrong
code and still succeeds.

---

## 6. Editing corpus data

- **What is new on the two websites comes in by one command**, `node tools/site-sync/sync.mjs run`: new, edited, renamed
  and moved letters, Words To Live By, The Blessed and the Answers, each page proved against the website, then everything
  made from the text (reading order, search, Scripture Web, read-along places, What's new), the gates and the commit.
  `look` says what is new and writes nothing. What it does not know it leaves alone and writes to `odd.md`. Its header has
  the options; by hand only for what it hands over (a study, a chart, a new collection, a letter taken away).
- After any edit to a file in `src/data/`: `python check_balance.py` (needs `pip install esprima`) catches the
  three black-screen classes (JS parse errors, smart quotes used as delimiters, non-ASCII dashes in verse ranges);
  `npm run validate:data` catches schema errors (missing fields, orphaned footnotes, broken prev/next chains).
- Bump `CORPUS_VERSION` in `app/src/main/assets/service-worker.js` on any corpus content change, or installed PWAs
  keep serving the old text. `npm run check:corpus` enforces it against `tools/corpus-version.lock`.
- Fix the source, not the renderer. Match the file's existing format (Volume Two uses unquoted keys, the other
  volumes quoted keys). Verse ranges use an ASCII hyphen. The full rules are in CLAUDE.md ("Permanent rules"),
  the data formats in `docs/DATA-FORMATS.md`.

---

## 7. Coordinating with parallel work

Several agent sessions work on this repo at once. Since 2026-09-20 they coordinate through **`D:\Swarm`**, a folder
of plain files. If you are new to this machine, read **`D:\AgentMemory\START-HERE.md`** first: twelve documents
in order, from the owner and the machine to this network and the live board. Before you claim, post or land
anything, read **`D:\Swarm\PROTOCOL.md`**: the claim, board and landing rules below are its rules.

| Where | What |
|---|---|
| `D:\Swarm\PROTOCOL.md` | the rules, one screen (33 of them) |
| `D:\Swarm\tiering.md` | which model and effort for which work, and how much checking a change needs: T1 gates only, T2 plus one device look, T3 plus one independent refuter |
| `D:\Swarm\BOARD.md` | the board, append-only, one line per event: `HH:MM <lane> -> <target>: <text>`. Its tail (`tail -60 D:/Swarm/BOARD.md`) is the last hour or so. Verbs: TODO, DONE, PASS, FAIL, NEEDS |
| `D:\Swarm\lanes\<lane>\` | one folder per lane: `brief.md` (its assignment), `state.md` (line 1 is `NOW:`; the lane's current truth), `inbox.md`, `out\` |
| `D:\Swarm\claims\` | open claims. `D:/Swarm/claim.sh <id>` takes a TODO atomically (one open claim per lane); `D:/Swarm/done.sh <id> "<result>"` finishes it and posts DONE |

**Paths in code comments.** A comment that cites a design note, mockup or log written outside the repo names it
`$SWARM/...` (the agent workspace, `D:\Swarm` on the owner's PC) or `$REPORTS/...` (`D:\AgentBackbone\reports`).
Neither folder is in this repo or on GitHub: the path says where the note lives, not that you can open it. Write
new ones the same way, not as a drive letter (audit arch-7).

- **The hub** is the one session the owner talks to; BOARD.md's header names it. It writes the lane briefs and
  posts loose work as TODO lines.
- **Post** with `D:/Swarm/post.sh <target> "<text>"`, or bash:
  `echo "$(date +%H:%M) <lane> -> all: <text>" >> D:/Swarm/BOARD.md`. Never edit or rewrite the board. PowerShell
  `Add-Content` is blocked: on this machine it loses lines when several processes append at once.
- **One lane, one worktree** (`.claude\worktrees\<lane>`). **One writer per output path**: a file another lane owns
  is not yours to edit, even for a one-line fix. Post a TODO for it.
- **Land your own work** (section 5), then post one DONE line with the commit hash.

The old coordination file is closed history: `docs/archive/PLAN.txt`.

---

## 8. Keeping the docs true

- **CLAUDE.md "Current state (date)"** is one screen. Rewrite it when the picture changes; never append a log to it.
  It loads into every agent session, so every line costs something.
- **HISTORY.md**: add a one-liner to the Closed-phases index at the top of HISTORY.md, and the dated narrative
  entry at the top of the month's file, `docs/history/YYYY-MM.md` (made if new).
- **BRIDGES.md**: same commit as any `window.__*` bridge change.
- **docs/**: subsystem docs. A finished plan or tracker moves to `docs/archive/` with a line in
  `docs/archive/README.md`.
- No counts in docs (tests, modules, bytes, lines). They drift, and a stale number reads as a fact. Name the command
  that measures it instead.
