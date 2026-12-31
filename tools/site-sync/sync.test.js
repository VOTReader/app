// @ts-nocheck
/* site-sync, the whole run: a small app and a small website (mini-app.mjs), and what the website's author may do to it. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { miniApp, page, KEPT_OUT } from './mini-app.mjs';
import { defaults, run, DONE, ODD, DOWN } from './sync.mjs';
import { DATA } from './corpus.mjs';
import { printRecord } from './record.mjs';

let dir, app, said, opt;
const NOW = Date.parse('2026-12-20T12:00:00Z');
const sync = (more = {}) => run({ ...opt, ...more }, true);
const data = (file, name) => { const c = vm.createContext({}); vm.runInContext(readFileSync(join(dir, 'app', DATA, file), 'utf8'), c); return JSON.parse(JSON.stringify(c[name])); };
const files = () => JSON.stringify(readdirSync(join(dir, 'app', DATA)).map((f) => readFileSync(join(dir, 'app', DATA, f), 'utf8')).concat(readFileSync(join(dir, 'app/tools/site-sync/record.json'), 'utf8')));
const three = () => data('volume-three.js', 'LETTERS_V3');
const contents = (index, fn) => app.letters.edit(index, fn);
const row = (t) => '# [[' + t + ']]\n';

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'site-sync-'));
  app = miniApp(join(dir, 'app'));
  said = [];
  opt = { ...defaults(), root: app.root, state: join(dir, 'state'), gap: 0, tries: 1, derive: false, now: () => NOW, log: (s) => said.push(s), letters: await app.letters.listen(), answers: await app.answers.listen() };
});
afterEach(async () => { await app.letters.close(); await app.answers.close(); rmSync(dir, { recursive: true, force: true }); });

describe('one run', () => {
  it('nothing new: nothing written, and few questions asked', async () => {
    const was = files();
    expect(await sync()).toBe(DONE);
    expect(said.at(-1)).toBe('nothing new');
    expect(files()).toBe(was);
    expect(app.letters.calls() + app.answers.calls()).toBeLessThan(10);
  });

  it('a new letter at the end of a volume', async () => {
    app.letters.edit('The Fourth Lantern', page('The Fourth Lantern', 'It was lit last.', '12/1/26'));
    contents('Volume Three', (w) => w.replace(row('The Third Lantern'), (r) => r + row('The Fourth Lantern')));
    expect(await sync()).toBe(DONE);
    expect(three().map((e) => [e.num, e.id])).toEqual([[1, 'the-first-lantern'], [2, 'the-second-lantern'], [3, 'the-third-lantern'], [4, 'the-fourth-lantern']]);
    expect(three()[3]).toMatchObject({ title: 'The Fourth Lantern', date: '12/1/26', nkjv: { 'Genesis 1:1': 'A made-up verse.' }, footnotes: { 1: { type: 'scripture', ref: 'Genesis 1:1' } } });
    expect(three()[3].footnotes[1]).not.toHaveProperty('bare');
    expect(await sync()).toBe(DONE);
    expect(said.at(-1)).toBe('nothing new');
  });

  it('one in the middle: the letters after it count on, no id changes, and a letter that named it opens it', async () => {
    const was = three();
    app.letters.edit('The Copper Kettle', page('The Copper Kettle', 'It sang.', '12/1/26'));
    contents('Volume Three', (w) => w.replace(row('The First Lantern'), (r) => r + row('The Copper Kettle')));
    expect(await sync()).toBe(DONE);
    expect(three().map((e) => [e.num, e.id])).toEqual([[1, 'the-first-lantern'], [2, 'the-copper-kettle'], [3, 'the-second-lantern'], [4, 'the-third-lantern']]);
    expect(was[0].footnotes[2].link).toBeUndefined();
    expect(three()[0].footnotes[2].link).toEqual({ collection: 'Volume Three', letterTitle: 'The Copper Kettle' });
    expect({ ...three()[2], num: 2 }).toEqual(was[1]);
  });

  it('two at once stand in the website\'s order', async () => {
    for (const t of ['Lantern A', 'Lantern B']) app.letters.edit(t, page(t, 'It was lit.'));
    contents('Volume Three', (w) => w.replace(row('The Third Lantern'), (r) => r + row('Lantern A') + row('Lantern B')));
    expect(await sync()).toBe(DONE);
    expect(three().map((e) => e.title).slice(3)).toEqual(['Lantern A', 'Lantern B']);
  });

  it('more pages at once than a day\'s writing: nothing, until somebody has looked and says how many may come', async () => {
    const was = files();
    app.letters.edit('The Second Lantern', (w) => w.replace('was lit at dusk', 'was lit long before dusk'));
    for (const t of ['The First Lantern', 'The Third Lantern']) app.letters.edit(t, (w) => w + '\n');
    expect(await sync({ many: 2 })).toBe(ODD);
    expect(said.join('\n')).toContain('ODD 3 pages changed at once');
    expect(files()).toBe(was);
    expect(await sync({ many: 3 })).toBe(DONE);
    expect(files()).not.toBe(was);
  });

  it('an edited letter: its words, and nothing else', async () => {
    const was = three();
    app.letters.edit('The Second Lantern', (w) => w.replace('was lit at dusk', 'was lit long before dusk'));
    expect(await sync()).toBe(DONE);
    expect(three()[1].blocks[0].segments.map((s) => s.v).join('')).toContain('was lit long before dusk');
    expect([three()[0], three()[2]]).toEqual([was[0], was[2]]);
  });

  it('an edit that prints the same is noted, and not asked about again', async () => {
    const was = files();
    app.letters.edit('The Second Lantern', (w) => w + '==Navigation==\n* Next Letter [[The Third Lantern]]\n');
    expect(await sync()).toBe(DONE);
    expect(files()).toBe(was);
    const asked = app.letters.calls();
    expect(await sync()).toBe(DONE);
    expect(said.filter((s) => /0 changed; Answers/.test(s))).toHaveLength(1);
    expect(app.letters.calls() - asked).toBeLessThan(6);
  });

  it.each([[true], [false]])('a letter with a new name keeps its id and is found by the old one (redirect left: %s)', async (leave) => {
    app.letters.move('The Second Lantern', 'The Middle Lantern', { leave });
    contents('Volume Three', (w) => w.replace('The Second Lantern', 'The Middle Lantern'));
    expect(await sync()).toBe(DONE);
    expect(three()[1]).toMatchObject({ id: 'the-second-lantern', num: 2, title: 'The Middle Lantern', heading: 'The Second Lantern', formerTitles: ['The Second Lantern'] });   // (its page's own heading was not changed)
    expect(await sync()).toBe(DONE);
    expect(said.at(-1)).toBe('nothing new');
  });

  it('words changed in Words To Live By, with the Holy Days\' copy of them', async () => {
    app.letters.edit('Words To Live By: Part One', (w) => w.replace('Nine boats came home', 'Nine small boats came home'));
    expect(await sync()).toBe(DONE);
    expect(data('wtlb-one.js', 'WTLB_ONE')[1].paragraphs[0].text).toBe('Nine small boats came home and nine went out again.');
    expect(data('holy-days.js', 'HOLY_DAYS')[0].paragraphs[0].text).toBe('Nine small boats came home and nine went out again.');
  });

  it('a new list of recordings under the contents of a volume and of a compilation comes by itself (words-10)', async () => {
    const ends = '\n==Audio Recordings==\n*[https://thevolumesoftruth.bandcamp.com/album/lanterns Lanterns]\n';
    contents('Volume Three', (w) => w.replace('\n==Navigation==', ends + '\n==Navigation=='));
    app.letters.edit('Words To Live By: Part Two', (w) => w + ends.replace('album/lanterns', 'album/kettles'));
    const words = data('wtlb-two.js', 'WTLB_TWO');
    expect(await sync()).toBe(DONE);
    const row = (name) => ({ recordings: [{ label: 'Audio on Bandcamp', url: 'https://thevolumesoftruth.bandcamp.com/album/' + name }] });
    expect(data('contents-links.js', 'CONTENTS_LINKS')).toMatchObject({ three: row('lanterns'), wtlb2: row('kettles') });
    expect(data('wtlb-two.js', 'WTLB_TWO')).toEqual(words);
    expect(await sync()).toBe(DONE);
    expect(said.at(-1)).toBe('nothing new');
  });

  it('an entry with a page of its own: its topics and its film', async () => {
    app.letters.edit('A Psalm of David', (w) => w + '==Videos==\n*[https://www.youtube.com/watch?v=x Video (with voice over)]\n\n==Related Topics==\n* [https://answersonlygodcangive.com/The_Messiah The Messiah]\n');
    expect(await sync()).toBe(DONE);
    expect(data('wtlb-one.js', 'WTLB_ONE')[0]).toMatchObject({ title: 'A Psalm of David', videoVoiceUrl: 'https://www.youtube.com/watch?v=x', channel: false, relatedTopics: [{ label: 'The Messiah', url: 'https://answersonlygodcangive.com/The_Messiah' }] });
  });

  it('words changed in a study, whose page has a rule across it and a player\'s script', async () => {
    app.letters.edit('A Study of Lanterns', (w) => w.replace('another at dawn', 'another before dawn').replace('were trimmed', 'were all trimmed'));
    expect(await sync()).toBe(DONE);
    const blocks = data('bible-studies.js', 'BIBLE_STUDIES')[0].chapters[0].blocks;
    expect(blocks[0].segments[0].v).toContain('and another before dawn,');
    expect(blocks[1]).toEqual({ type: 'heading', level: 3, text: '❖' });
    expect(blocks[2].segments[0].v).toBe('The wicks were all trimmed.');
  });
});

describe('what it does not know it leaves alone', () => {
  /** Runs it twice: nothing changes, and the call is made once. */
  const refuses = async (why) => {
    const was = files(), calls = join(dir, 'calls.txt'), call = '"' + process.execPath + '" "' + join(dir, 'call.cjs') + '"';
    writeFileSync(join(dir, 'call.cjs'), 'require("fs").appendFileSync(' + JSON.stringify(calls) + ', process.argv[2] + "\\n")');
    expect(await sync({ call })).toBe(ODD);
    expect(files()).toBe(was);
    expect(said.filter((s) => s.startsWith('ODD')).join('\n')).toMatch(why);
    expect(readFileSync(join(dir, 'state/odd.md'), 'utf8')).toMatch(why);
    expect(await sync({ call })).toBe(ODD);
    expect(readFileSync(calls, 'utf8').trim().split('\n')).toHaveLength(1);
  };

  it('a letter taken away', async () => {
    app.letters.remove('The Second Lantern');
    contents('Volume Three', (w) => w.replace(row('The Second Lantern'), ''));
    await refuses(/“The Second Lantern” is no longer in the contents/);
  });
  it('a page gone that the contents still name', async () => {
    app.letters.remove('The Second Lantern');
    await refuses(/still name “The Second Lantern”/);
  });
  it('a page in a shape nobody has seen, though another beside it could be read', async () => {
    app.letters.edit('Lantern A', page('Lantern A', 'It was lit.'));
    app.letters.edit('Lantern B', page('Lantern B', '<table><tr><td>Lit.</td></tr></table>'));
    contents('Volume Three', (w) => w.replace(row('The Third Lantern'), (r) => r + row('Lantern A') + row('Lantern B')));
    await refuses(/“Lantern B”.*<table>/);
  });
  it('letters in another order', async () => {
    contents('Volume Three', (w) => w.replace(row('The First Lantern'), '').replace(row('The Third Lantern'), (r) => r + row('The First Lantern')));
    await refuses(/“The First Lantern” stands at another place/);
  });
  it('a page that lost most of its words', async () => {
    app.letters.edit('The Second Lantern', (w) => w.replace(/This is a page[^<]*/, 'Gone.'));
    await refuses(/lost a third of its words/);
  });
  it('a new section in Words To Live By', async () => {
    app.letters.edit('Words To Live By: Part One', (w) => w + '==Oars==\n<p>Two oars.</p>\n');
    await refuses(/its sections changed; new: Oars/);
  });
  it('a line of Words To Live By that parts at another place now', async () => {
    app.letters.edit('Words To Live By: Part One', (w) => w.replace('And the window', 'And<br />\nthe window'));
    await refuses(/the site changed a break: .*the window waits/);
  });
  it('a section of Words To Live By set another way, its words the same', async () => {
    app.letters.edit('Words To Live By: Part One', (w) => w.replace('==Boats 0==\n<p style="text-align:center">', '==Boats 0==\n<p style="text-align:justify">'));
    await refuses(/it does not agree with the page: center: Nine boats came home and > justify: Nine boats/);
  });
  it('an entry of Words To Live By whose lines do not part as on its page, when anything else is brought', async () => {
    const f = join(dir, 'app', DATA, 'wtlb-one.js');
    writeFileSync(f, readFileSync(f, 'utf8').replace('is lit,\\nAnd', 'is lit,\\n\\nAnd'));
    app.letters.edit('Lantern A', page('Lantern A', 'It was lit.'));
    contents('Volume Three', (w) => w.replace(row('The Third Lantern'), (r) => r + row('Lantern A')));
    await refuses(/“A Psalm of David” does not agree with its section, break: the app has \[stanza before: And the window/);
  });
  it('a new collection in the menu', async () => {
    app.letters.edit('MediaWiki:Sidebar', (w) => w + '** Volume Eight | Volume Eight\n');
    await refuses(/names something new: Volume Eight/);
  });
  it('a verse the app has no words for', async () => {
    app.letters.edit('Lantern A', page('Lantern A', 'It was lit.<ref><font size="1"><em>Genesis 9:9</em></font></ref>'));
    contents('Volume Three', (w) => w.replace(row('The Third Lantern'), (r) => r + row('Lantern A')));
    await refuses(/no text in the app for Genesis 9:9/);
  });
  it('a topic of the Answers that is gone', async () => {
    app.answers.remove('Regarding Lanterns');
    await refuses(/“Regarding Lanterns” is gone/);
  });
  it('a name kept out of every list is not fetched and not said', async () => {
    app.letters.edit(KEPT_OUT, page(KEPT_OUT, 'Its words.'));
    contents('Volume Three', (w) => w.replace(row('The Third Lantern'), (r) => r + row(KEPT_OUT)));
    await refuses(/name a page the app keeps out of every list/);
    expect(app.letters.asked().join('\n')).not.toContain(KEPT_OUT);
    expect(said.join('\n') + readdirSync(join(dir, 'state')).filter((f) => /\.\w+$/.test(f)).map((f) => readFileSync(join(dir, 'state', f), 'utf8')).join('')).not.toContain(KEPT_OUT);
  });
  it('a study the app has in a form of its own calls for an agent, and holds nothing else up', async () => {
    app.letters.edit('From The Volumes of Truth: A Return to the Garden', 'Another picture.');
    app.letters.edit('The Second Lantern', (w) => w.replace('was lit at dusk', 'was lit at noon'));
    expect(await sync()).toBe(DONE);
    expect(JSON.stringify(three()[1])).toContain('was lit at noon');
    expect(readFileSync(join(dir, 'state/odd.md'), 'utf8')).toMatch(/A Return to the Garden” changed/);
  });
});

describe('a picture of the Answers the app keeps as its own file', () => {
  const PICTURE = 'File:A Lantern Chart.jpg', REC = 'app/tools/site-sync/record.json';
  const level = () => { const p = app.answers.pages.get(PICTURE), f = join(dir, REC), r = JSON.parse(readFileSync(f, 'utf8')); r.answers[PICTURE] = [p.pageid, p.revid]; writeFileSync(f, printRecord(r)); };
  it('unchanged: nothing new', async () => {
    app.answers.edit(PICTURE, 'the first drawing');
    level();
    expect(await sync()).toBe(DONE);
    expect(said.at(-1)).toBe('nothing new');
    expect(existsSync(join(dir, 'state/odd.md'))).toBe(false);
  });
  it('replaced on the website: calls for an agent, holds nothing up, and is asked for again until it is carried', async () => {
    app.answers.edit(PICTURE, 'the first drawing');
    level();
    app.answers.edit(PICTURE, 'a new drawing');
    app.letters.edit('The Second Lantern', (w) => w.replace('was lit at dusk', 'was lit at noon'));
    expect(await sync()).toBe(DONE);
    expect(JSON.stringify(three()[1])).toContain('was lit at noon');
    expect(readFileSync(join(dir, 'state/odd.md'), 'utf8')).toMatch(/“File:A Lantern Chart.jpg” changed/);
    expect(JSON.parse(readFileSync(join(dir, REC), 'utf8')).answers[PICTURE][1]).not.toBe(app.answers.pages.get(PICTURE).revid);
  });
  it('taken down: said', async () => {
    app.answers.edit(PICTURE, 'the first drawing');
    level();
    app.answers.remove(PICTURE);
    expect(await sync()).toBe(ODD);
    expect(said.join('\n')).toMatch(/the picture “File:A Lantern Chart.jpg” is gone/);
  });
});

describe('when to come back', () => {
  it('the site goes down halfway: nothing changed, and the next run does it all', async () => {
    const was = files();
    app.letters.edit('Lantern A', page('Lantern A', 'It was lit.'));
    app.letters.edit('The Second Lantern', (w) => w.replace('was lit at dusk', 'was lit at noon'));
    contents('Volume Three', (w) => w.replace(row('The Third Lantern'), (r) => r + row('Lantern A')));
    app.letters.failAfter(4);
    expect(await sync()).toBe(DOWN);
    expect(files()).toBe(was);
    app.letters.failAfter(Infinity);
    expect(await sync()).toBe(DONE);
    expect(three()).toHaveLength(4);
    expect(JSON.stringify(three()[1])).toContain('was lit at noon');
  });
  it('waits while the author is at work, for three days at most', async () => {
    const was = files();
    app.letters.edit('The Second Lantern', (w) => w.replace('was lit at dusk', 'was lit at noon'), { ts: '2026-12-20T10:30:00Z' });
    expect(await sync()).toBe(DONE);
    expect(said.at(-1)).toMatch(/waiting until it is quiet/);
    expect(files()).toBe(was);
    app.letters.edit('The Third Lantern', (w) => w.replace('was lit at dusk', 'was lit at noon'), { ts: '2026-12-23T12:30:00Z' });
    expect(await sync({ now: () => NOW + 73 * 36e5 })).toBe(DONE);
    expect(JSON.stringify(three()).match(/was lit at noon/g)).toHaveLength(2);
    expect(existsSync(join(dir, 'state/waiting.json')) && readFileSync(join(dir, 'state/waiting.json'), 'utf8')).toBe('null');
  });
});
