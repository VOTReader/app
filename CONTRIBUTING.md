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
npm ci                        # Node 22+ (.nvmrc pins 24), exact lockfile, as CI does
npm run build
python tools/preview-server.py 8090 app/src/main/assets    # then open http://127.0.0.1:8090/
```

`npm run build` runs, in order: `tools/build.py` (bundle-a and the three corpus bundles), esbuild for bundles
b, c, d and w (the search worker; all `--bundle --target=chrome108 --minify`, b, c and d `--format=iife`,
w `--format=esm`; b, c and d also `--charset=utf8`) and the CSS (`--minify --target=chrome108,safari16.4,ios16.4`), `tools/sync-csp-hashes.js` (the CSP
`script-src` hashes of index.html's inline scripts) and `tools/sync-sw-version.js` (the service worker's
`CACHE_VERSION` and its `ASSET_INTEGRITY` hashes). The built files are in git, and CI fails when they are not what the
source builds, but your commits leave them alone: they come once per update, in one commit on top (section 5).

- Preview only with `tools/preview-server.py` (no-store caching, 127.0.0.1 only). `python -m http.server` serves
  stale bundles after a rebuild. A dev server that can expose the tree on the LAN is a defect.
- The service worker caches aggressively. For a clean slate in the preview, run the snippet under "Preview
  clean-slate" in CLAUDE.md.
- `npm run e2e:read`, `npm run e2e:readalong` and `npm run e2e:restore-fresh` start their own servers on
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
or the other bundle calls bundle-b's window global instead of importing it. `npm run check:bundle-state` (and
`tools/check-bundle-state.test.js` in the suite) refuses anything else; a harmless memo goes in its `ALLOWED` list
with the reason.

**The corpora** load through `__loadBibleCorpus()`, `__loadMatthewCorpus()` and `__loadVotCorpus()`. Screens wait
on them through the same corpus objects. The contract and its one race class are in ARCHITECTURE.md, "Lazy corpora".

---

## 4. Tests

| What | Command |
|---|---|
| all JS tests | `npm run test` (vitest; jsdom, fake-indexeddb, Testing Library) |
| one file | `npx vitest run app/src/main/assets/src/stores/note-store.test.js` |
| all of them in about three minutes; a file that fails runs once more alone | `npm run test:fast` |
| with the coverage floors CI enforces | `npm run test:coverage` |
| the gate scripts' own tests | `npx vitest run tools/` |
| types | `npm run typecheck` |
| lint | `npm run lint -- --max-warnings 0` (regenerates the cross-bundle globals, then eslint; this is CI's form) |
| Kotlin unit tests | `./gradlew :app:testDebugUnitTest` (JDK 21) |
| every check that needs no browser and no vitest | `npm run gates` (`-- lint types` for some, `-- --list` for all their names) |
| the built app walked in a real browser | `npm run walks` (`-- tabs text` for some, `-- --list` for what each proves) |
| a reading plan lived with for weeks: days missed, listening, side trips, plans from older versions | `npm run e2e:plans` |

- Tests sit next to their source as `*.test.js(x)`. Tests of gate scripts and of the built bundles live in `tools/`.
  React-as-global and the `window.__*` stubs are in `vitest.setup.js`.
- **RED first.** A fix lands with a test that fails on the pre-fix code and passes after it. Say so in the commit.
- **A test runs the code.** One that reads the source and looks for words in it proves nothing and breaks at every
  rewording. What the app does is proved by a vitest that does it; what it looks like (cut words, overlaps, contrast,
  touch targets) by a walk. A new walk is one line in `tools/walks.mjs`, a new check one line in `tools/gates.mjs`: CI and
  the commands here both read those lists, so nothing is wired by hand and nothing else needs a word about it.
- **Two pools.** `npm run test:fast` shares one jsdom per worker (vmThreads); CI runs the default pool. A file that only
  passes in the default one is named in `vitest.isolated.txt`.
- **No dates that pass.** The whole suite runs weekly with the clock 400 days ahead (`site-links.yml`, `dates`).
- **Never quote a number you did not just produce.** Test counts, bundle sizes and report totals drift with every
  landing, and a report directory another session also writes to holds whoever finished last. Run it yourself,
  then quote it.

---

## 5. Gates and landing

### Change after change on one update

```sh
npm run stack add                  # this branch's commits go on the update, on top of what is there
npm run stack add fix-a fix-b      # so do other branches, or single commits
npm run stack                      # what is on it, and how its tests stand
npm run stack drop fix-b           # one comes off: a branch, a commit, or words of its subject
npm run stack ship                 # waits for its tests; green, it is main
```

(From a checkout older than this: `node D:/VOTReader-studio/tools/stack.mjs add`.)

The update is a branch on GitHub, `stack/<n>`: main, then every change in the order it came, then one commit with the built
files. Any session adds to it, and it is built, tested and landed once for all of them. CI tests the newest state and stops
the rest. `ship` moves main to the very commit CI found green, so main has nothing left to run. The details:

- A change that does not fit leaves the update as it was, and the message names the commit, the files and what they clash
  with. `git rebase origin/stack/<n>` in that branch's checkout, settle it there, `add` it again: only what is new goes on. Of
  several branches in one `add`, those that fit go on.
- Amended a commit that is on it? `add` the branch again: the new form takes the old one's place.
- Main moved meanwhile? `ship` puts the update on the new main and waits for that.
- The work is done in a checkout of its own (`.claude/worktrees/stack`); yours is not touched, and what you have not
  committed is not on it.

### What a commit holds

What somebody wrote. The built files (`dist/`, the names lists, the hashes in `service-worker.js` and `index.html`, the
reading order) come once per update, in the commit `chore(build): the built files`. The stack makes it, `land.sh` makes it;
`npm run built` makes it by hand. So two changes never meet in a built file. `npm run build` to look at your work is fine
at any time: leave what it writes uncommitted (`git checkout -- app/src/main/assets/dist` puts it back).
`CORPUS_VERSION` likewise: `built` bumps it once when an update's texts differ from main's.

### The hooks

- **A commit** (`tools/commit-checks.mjs`) is checked for what it touches, side by side, in seconds: lint and types, the
  text gates for data, the matching Python test. It reads the staged text itself, so unstaged edits are fine.
- **A push** (`tools/push-checks.mjs`): a branch goes straight out, CI tests it. A push to `main` has to be a commit CI
  found green; one that has no such run is tested here first (`gates`, `test:fast`, the Kotlin tests when Android files
  changed), about four minutes.

`--no-verify` skips either; CI holds all of it on every push.

### CI and Deploy

- `.github/workflows/ci.yml` runs on every push, each part on a machine of its own: the gates, vitest over five machines
  and then the coverage floors over all five, the browser walks over eight, the search benches, and the Kotlin tests, lint
  and floor. About five minutes. A commit that was green once is not run again.
- `.github/workflows/deploy-web.yml` publishes to GitHub Pages twice a day, at 06:00 and 21:00 America/Denver
  (Corbin 2026-10-23: readers take updates in the morning and at night, not dozens of times a day). Each window
  publishes the newest commit on `main` whose CI is green, never older than what is live
  (`tools/deploy-target.mjs`, `tools/release-window.mjs`). For a live break (a crash, data loss, the app won't
  open), run it by hand: `gh workflow run deploy-web.yml` ships `main`'s tip now, in about 4 minutes: its `tests`
  (the whole vitest suite over six runners) and `checks` jobs re-prove that commit beside the `build`, and `deploy`
  waits for all three. They run npm with read-only rights; only the `deploy` job holds the Pages token, and it runs
  no repository code.
  The build also writes `first/` into the site (`tools/first-words.mjs`): each letter, entry and chapter a shared
  link can name, as one small page, shown while the app loads on a first visit. It is made there, never committed,
  and a deploy without it still works: the link opens under the splash. Beside it `tools/link-pages.mjs` writes one
  small file for each page of the app (`john-3.html`, `the-wide-path.html`, `settings.html`) and `404.html`: the card a
  messenger draws, and the way on into the app.
  After a publish, its `verify` job (`tools/verify-live-deploy.mjs`) waits for the live `build-sha.txt` to name the
  deployed commit and hashes every core file against the live service worker's `ASSET_INTEGRITY`.
- **Site links** (`.github/workflows/site-links.yml`, Mondays): tests every link the app writes against a fresh list
  of thevolumesoftruth.com's pages, and runs the tests with the clock 400 days ahead. Red names the letter whose page moved: refresh `tools/site-pages.json`
  (`py -3 tools/fetch-site-pages.py`), fix the title or its alias in `site-link.js`, and land both.

### Rolling back

A bad build is live (the app will not open, data is at risk, or `verify` went red): `git revert` the commits that
broke it, push to `main`, wait for its CI to go green (about 5 minutes), then `gh workflow run deploy-web.yml` to
ship `main`'s tip now rather than at the next window: about 9 minutes in all. The deploy never publishes an
older commit than what is live (the `build-sha.txt` floor), so a rollback is always a new commit, never a redeploy
of an old one. A build whose bytes do not match its own `ASSET_INTEGRITY` never installs: open readers keep the
previous build, and only first visits get the broken one.

### Landing by hand

`npm run stack ship` is the way in. `main` is linear and there are no pull requests, so by hand it is a rebase and a push
(`D:/Swarm/tools/land.sh` does these steps, and again when main moves meanwhile):

```sh
git fetch origin && git rebase origin/main   # never a merge commit
npm run built                                # the built files, once, on top
git push origin HEAD:main                    # tested here first when CI has not found it green
```

1. A push past the required check prints `Bypassed rule violations ... Required status check "build + syntax-check" is
   expected`: the CI run after it is the check. `gh run list --commit $(git rev-parse HEAD)`, then
   `gh run watch <run-id> --exit-status`. A change goes live at the next release window (06:00 or 21:00 Denver) if its CI is
   green; a red CI deploys nothing, and the live site stays on the last green commit.
2. After the window, confirm the deploy: `npm run check:live` compares the live service worker with HEAD and prints
   `LIVE AND CURRENT` when they match, or `LIVE (INCLUDED)` when a later `main` commit that contains HEAD is
   the build serving (other work landed after yours; it names that commit). `--wait` polls up to 25 minutes;
   `--strict` exits 1 unless HEAD is live. It also prints `(HEAD on <branch>)` and exits 0 on a wrong branch, so
   read the branch name.
3. Rejected because `main` moved? The three lines again.
4. Commit subjects follow conventional commits: `feat(scope): …`, `fix(scope): …`, `test(…)`, `docs: …`,
   `chore(build): …`. One logical change per commit.

### Getting it onto the phone

The owner reads on the PWA, installed from Chrome on his Pixel 9 Pro: a push reaches him at the next web publish, and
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
