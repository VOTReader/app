/* up1: the "What's new" list is built from a release's commits, in plain words (tools/whats-new.mjs).
   audit 2026-12-07 (C2): a reader sees only what a commit says for him in a `What's new:` line; a subject never speaks. */
import { describe, it, expect } from 'vitest';
import { linesOf, releaseLinesOf, releaseSinceOf, readerLine, buildItems, prevItemsOf, MAX_ITEMS, SOURCE } from './whats-new.mjs';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve as resolvePath } from 'node:path';

describe("linesOf: only a commit's own What's new lines", () => {
  it('a subject alone gives nothing, whatever its type or scope', () => {
    for (const m of [
      'feat(plans): build your own reading plan', 'fix(player): a step that cannot load keeps what was playing\n\nbody',
      'fix: the share card names the letter', 'fix(ci,player): the bar keeps its place',
      'chore(build): rebuild generated files', 'ci(deploy): publish twice a day', 'test(sw): pin the wait',
      'fix(journal): ds5 B3/B4 refuter r1 - a newer edit voids the older', 'Merge branch main', '',
    ]) expect(linesOf(m), m).toEqual([]);
  });
  it('a commit says it itself, or says none', () => {
    expect(linesOf("fix(store): ds5 B4 - LinkStore.getTouching\n\nWhat's new: Links show on every verse they touch.\nWhat's new: Notes keep their order."))
      .toEqual(['Links show on every verse they touch.', 'Notes keep their order.']);
    expect(linesOf("feat(picker): imports navItemPreview\n\nWhat's new: none")).toEqual([]);
    expect(linesOf("chore: a tidy-up\n\nWhat's new: the About screen names the reading plans")).toEqual(['The About screen names the reading plans.']);
  });
});

describe('buildItems', () => {
  const range = [
    { t: 3000, message: "feat(plans): mw18 C8 - a way in\n\nWhat's new: a way in" },
    { t: 2000, message: 'chore(build): rebuild generated files' },
    { t: 1500, message: 'fix(player): up1 - the bar keeps its place' },
    { t: 1000, message: "fix(player): x\n\nWhat's new: the bar keeps its place" },
    { t: 4000, message: "fix(store): internal\n\nWhat's new: none" },
  ];
  it("newest first, the commit time on each, subjects left out", () => {
    expect(buildItems(range)).toEqual([{ t: 3000, text: 'A way in.' }, { t: 1000, text: 'The bar keeps its place.' }]);
  });
  it('adds to what is already published, the same words once (the newest copy kept)', () => {
    const prev = [{ t: 500, text: 'Build your own reading plan.' }, { t: 900, text: 'A way in.' }];
    expect(buildItems(range, prev)).toEqual([
      { t: 3000, text: 'A way in.' }, { t: 1000, text: 'The bar keeps its place.' }, { t: 500, text: 'Build your own reading plan.' },
    ]);
  });
  it('a release with nothing said for a reader has no items', () => {
    expect(buildItems([{ t: 1, message: 'chore(build): x' }, { t: 2, message: 'feat(read): y' }])).toEqual([]);
  });
  it('keeps at most MAX_ITEMS and ignores broken previous items', () => {
    const many = Array.from({ length: MAX_ITEMS + 20 }, (_, i) => ({ t: i, message: `feat(x): y\n\nWhat's new: change number ${i} here` }));
    expect(buildItems(many).length).toBe(MAX_ITEMS);
    expect(buildItems([], /** @type {any} */ ([null, { t: 'x', text: 'a' }, { t: 1 }, { t: 2, text: 'Kept.' }]))).toEqual([{ t: 2, text: 'Kept.' }]);
  });
});

describe("a release that says it as a whole: What's new (release)", () => {
  const branch = [
    { t: 1000, message: 'fix(kit): kit chevrons' },
    { t: 2000, message: 'feat(search): result groups follow the order' },
    { t: 3000, message: "Merge main into the branch\n\nWhat's new: a line of its own" },
    { t: 4000, message: "feat(app): the release list\n\nWhat's new (release): a new look throughout\nWhat's new (release): settings you can find\n" },
  ];
  it('iPhone and iPad keep their small i, in what is out already too', () => {
    expect(releaseLinesOf("docs(news): x\n\nWhat's new (release): iPhone: Done stays in sight\nWhat's new (release): iPad: upright\n")).toEqual(['iPhone: Done stays in sight.', 'iPad: upright.']);
    expect(prevItemsOf({ from: SOURCE, items: [{ t: 1, text: 'IPhone: Done stays in sight.' }, { t: 2, text: 'In a list.' }] }).map((i) => i.text)).toEqual(['iPhone: Done stays in sight.', 'In a list.']);
  });
  it('reads the release lines in plain sentences', () => {
    expect(releaseLinesOf(branch[3].message)).toEqual(['A new look throughout.', 'Settings you can find.']);
    expect(releaseLinesOf(branch[0].message)).toEqual([]);
    expect(linesOf(branch[3].message)).toEqual([]);   // the plain rule never reads the release lines, nor the subject
  });
  it("its lines are the range's whole list, in the order written, and what was published stays", () => {
    const items = buildItems(branch, [{ t: 10, text: 'Published before.' }]);
    expect(items.map((i) => i.text)).toEqual(['A new look throughout.', 'Settings you can find.', 'Published before.']);
  });
  it('one that names a day stands for what was published from that day on, and for the releases between', () => {
    const day = (/** @type {string} */ s) => Date.parse(s + 'T12:00:00-07:00');
    const prev = [{ t: day('2026-12-23'), text: 'A long story about one button.' }, { t: day('2026-12-20'), text: 'Another one.' }, { t: day('2026-12-19'), text: 'Published the day before.' }];
    const commits = [
      { t: day('2026-12-22'), message: "feat: x\n\nWhat's new (release): the list of the day before yesterday" },
      { t: day('2026-12-24'), message: "docs: the list\n\nWhat's new (release since 2026-12-20): a new look\nWhat's new (release since 2026-12-20): tap a chapter's name" },
      { t: day('2026-12-25'), message: "fix: y\n\nWhat's new: after it" },
    ];
    expect(releaseLinesOf(commits[1].message)).toEqual(['A new look.', 'Tap a chapter’s name.']);
    expect(releaseSinceOf(commits[0].message)).toBeNull();
    expect(buildItems(commits, prev).map((i) => i.text)).toEqual(['After it.', 'A new look.', 'Tap a chapter’s name.', 'Published the day before.']);
    // the next deploy finds the short list published, and what is newer comes over it
    expect(buildItems([{ t: day('2026-12-26'), message: "fix: z\n\nWhat's new: later" }], buildItems(commits, prev)).map((i) => i.text)).toEqual(['Later.', 'After it.', 'A new look.', 'Tap a chapter’s name.', 'Published the day before.']);
  });
  it("without one, only a commit's own line speaks", () => {
    expect(buildItems(branch.slice(0, 3)).map((i) => i.text)).toEqual(['A line of its own.']);
  });
});

/* pipeline-3 (audit 2026-11-23 #12): the live list read like test logs. Lines from the live whats-new.json, 11-23. */
describe('pipeline-3: test and tool words never reach a reader', () => {
  it('a subject in test words gives nothing (subjects never speak)', () => {
    for (const m of [
      'fix(settings): a Settings row summary wraps inside its card; e2e-tabs launches Chrome with CollectWebGPUSupportMetrics off',
      "fix(toast): the toast's Undo reads 5.11:1 in light; e2e-tour follows Skip back to Settings",
      "fix(history): History's Remove reaches the app's own HistoryStore; e2e-undo-deletes walks all three Undos",
      'fix(kit): one confirm on the kit - ConfirmStrip draws .ui-confirm; the Downloads boxes use it',
      'fix(plans): the paused sitting survives the legacy localStorage sweep',
      "fix(read): reading-flow hunt - study footnotes' Back, Matthew's pills and notes",
      'feat(look): pass 3, part two: the pictures, the chart viewer, epigraphs',
      "fix(bookmarks): the bookmark popover's Cancel takes text-1",
    ]) expect(linesOf(m), m).toEqual([]);
  });
  it("a What's new clause naming a test, a store, a contrast ratio or a kit class is dropped; the rest of the line stays", () => {
    expect(linesOf("x\n\nWhat's new: a Settings row summary wraps inside its card; e2e-tabs launches Chrome with CollectWebGPUSupportMetrics off"))
      .toEqual(['A Settings row summary wraps inside its card.']);
    expect(linesOf("x\n\nWhat's new: a raised selection sheet takes its taps; no contextmenu tells of the lift (iPhone Safari)"))
      .toEqual(['A raised selection sheet takes its taps.']);
  });
  it("a What's new line whose lead clause is jargon goes whole", () => {
    for (const l of [
      "the toast's Undo reads 5.11:1 in light", "History's Remove reaches the app's own HistoryStore",
      'the paused sitting survives the legacy localStorage sweep', 'pass 3, part two: the pictures',
    ]) expect(linesOf("x\n\nWhat's new: " + l), l).toEqual([]);
  });
  it('names a reader knows are kept', () => {
    expect(readerLine('the Copy button works on iPhone and iPad')).toBe('The Copy button works on iPhone and iPad.');
    expect(readerLine('a YouTube link opens in VOTReader')).toBe('A YouTube link opens in VOTReader.');
    expect(readerLine('New letter: “YahuShua HaMashiach Is King”')).toBe('New letter: “YahuShua HaMashiach Is King”.');   // names, not code names
  });
  it('a question keeps its own mark, with no full stop after it', () => {
    expect(readerLine('one kept song left: Remove this song (4.5 MB) from this phone?'))
      .toBe('One kept song left: Remove this song (4.5 MB) from this phone?');
  });
  it('items already published are cleaned the same way', () => {
    const prev = [
      { t: 3, text: 'One kept song left: Remove this song (4.5 MB) from this phone?.' },
      { t: 2, text: "The toast's Undo reads 5.11:1 in light; e2e-tour follows Skip back to Settings." },
      { t: 1, text: 'A Settings row summary wraps inside its card; e2e-tabs launches Chrome with CollectWebGPUSupportMetrics off.' },
    ];
    expect(buildItems([], prev)).toEqual([
      { t: 3, text: 'One kept song left: Remove this song (4.5 MB) from this phone?' },
      { t: 1, text: 'A Settings row summary wraps inside its card.' },
    ]);
  });
});

/* release-pipeline-n2 (audit 2026-11-23 #12): the APK reads the newest 300 commits; one release commit there froze its list. */
describe("release-pipeline-n2: a release commit speaks for the commits before it, not after", () => {
  it("a newer commit's own line after a release commit is kept", () => {
    const history = [
      { t: 5000, message: "fix(player): x\n\nWhat's new: the bar keeps its place" },
      { t: 4500, message: 'chore(build): rebuild' },
      { t: 4000, message: "feat(tools): the release list\n\nWhat's new (release): a new look throughout" },
      { t: 3000, message: "feat(search): x\n\nWhat's new: result groups follow the order" },
    ];
    expect(buildItems(history).map((i) => i.text)).toEqual(['The bar keeps its place.', 'A new look throughout.']);
  });
  it('two releases: each keeps its lines, and only what came after the newest speaks for itself', () => {
    const history = [
      { t: 1000, message: "feat: one\n\nWhat's new (release): first release" },
      { t: 2000, message: "feat(read): x\n\nWhat's new: between the two" },
      { t: 3000, message: "feat: two\n\nWhat's new (release): second release" },
      { t: 4000, message: "fix(read): x\n\nWhat's new: after both" },
    ];
    expect(buildItems(history).map((i) => i.text)).toEqual(['After both.', 'Second release.', 'First release.']);
  });
});

/* lw-check-fix-9 (2026-12-03): the 21:07 list (97bda7084..9dac09be4, the real commits) showed readers lane ids and code
   words, all from subjects. With subjects silent the whole real range gives nothing: none of its 47 commits said a line. */
describe('lw-check-fix-9: the 12-03 range speaks no subject', () => {
  const fx = JSON.parse(readFileSync(resolvePath(process.cwd(), 'tools/fixtures/whats-new-97bda7084-9dac09be4.json'), 'utf8'));
  it('the real 97bda7084..9dac09be4 commits give no item', () => {
    expect(fx.commits.length).toBeGreaterThan(20);
    expect(buildItems(fx.commits)).toEqual([]);
  });
  it('a lane bracket in a subject never reaches a reader', () => {
    expect(linesOf('fix(storage): a slow boot is not "cannot open" (lw-data-15b, review 12-03 data #3 #4 #5)')).toEqual([]);
    expect(linesOf('fix(a11y): Back to results gives the opened row focus (lw-check-fix-6)')).toEqual([]);
  });
});

/* audit 2026-12-07 (C2): the live list carries 100 subject lines; the deploy adds to it (--prev). A file this tool wrote
   since says so (`from`); an older file's items came from subjects and are dropped whole, never carried on. */
describe('the published list carries on only what this rule wrote', () => {
  const old = { generated: '2026-12-05T03:39:05.873Z', since: 1, items: [{ t: 5, text: 'Result.confidence says how sure the engine is.' }] };
  it('an older file (no from) gives no previous items; a trailers file gives its own', () => {
    expect(prevItemsOf(old)).toEqual([]);
    expect(prevItemsOf({ ...old, from: SOURCE })).toEqual(old.items);
    expect(prevItemsOf(null)).toEqual([]);
    expect(prevItemsOf({ from: SOURCE, items: 'x' })).toEqual([]);
  });
  it('the tool marks its file and, when the compare cannot run, keeps only a marked file\'s items', () => {
    const dir = mkdtempSync(join(tmpdir(), 'whats-new-'));
    try {
      const run = (prev) => {
        writeFileSync(join(dir, 'prev.json'), JSON.stringify(prev));
        const env = { ...process.env };
        delete env.REPO; delete env.HEAD; delete env.BASE;
        const r = spawnSync(process.execPath, ['tools/whats-new.mjs', '--compare', '--prev', join(dir, 'prev.json'), '--out', join(dir, 'out.json')], { env, encoding: 'utf8' });
        expect(r.status, r.stderr).toBe(0);
        return JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8'));
      };
      const a = run(old);
      expect(a.from).toBe(SOURCE);
      expect(a.items).toEqual([]);
      const b = run({ ...old, from: SOURCE });
      expect(b.from).toBe(SOURCE);
      expect(b.items).toEqual(old.items);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
