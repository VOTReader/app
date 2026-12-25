#!/usr/bin/env python3
"""Builds three alternate translations for the reader (2026-12-23):

  src/data/bible-net.js  BIBLE_NET  the NET Bible (New English Translation), verse text without its notes
  src/data/bible-ebr.js  BIBLE_EBR  Rotherham's Emphasized Bible, 1902
  src/data/bible-gnv.js  BIBLE_GNV  the Geneva Bible, 1599

Sources, kept in tools/_bibles-cache (git-ignored) once fetched:
  NET  MySword's net2 module (SQLite). Copyright Biblical Studies Press; the verse text may be used in free,
       non-commercial work with its credit line, and an app with internet links "NET" to netbible.org
       (netbible.com/copyright). The credit is on the Credits page (AboutScreen.jsx).
  EBR  MySword's ebr module 1.2.1 (SQLite), public domain. The SWORD project's Rotherham was tried first and has
       some 400 slips this one does not ("his way., or not.", "Yahweh:A calamity", "Light, be, And light was").
       Rotherham's emphasis marks are printed as commas in every electronic copy; they are his, not slips.
  GNV  eBible.org's enggnv (USFM), public domain, in the 1599 spelling.

Writes the shape every edition has (as regen-rvr.js):  var BIBLE_NET = {"genesis":{"1":[{"n":1,"text":"..."}]}};
Verse numbers follow the KJV reference (bible-kjv.js). Geneva and the NET divide some chapters elsewhere: LAYOUT says
where, one line each. A chapter whose verse count still differs from the KJV's stops the run, except for the verses
the Received Text has and the older manuscripts lack (the NET and Rotherham leave those out, as the ASV and BSB do).

Usage: python tools/regen-net-ebr-gnv.py [--cache DIR]
"""
import argparse
import io
import json
import os
import re
import sqlite3
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'app', 'src', 'main', 'assets', 'src', 'data')
SOURCES = {
    'net2.bbl.mybible': 'https://mysword-bible.info/download/getfile.php?file=net2.bbl.mybible.zip',
    'ebr.bbl.mybible': 'https://mysword-bible.info/download/getfile.php?file=ebr.bbl.mybible.gz',
    'enggnv_usfm.zip': 'https://ebible.org/Scriptures/enggnv_usfm.zip',
}
USFM = ('GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO '
        'OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE '
        '2PE 1JN 2JN 3JN JUD REV').split()

# Where a chapter is divided differently from the KJV. (book, first chapter, last chapter): steps, done in order on the
# verses of those chapters laid end to end, which are then numbered as the KJV numbers them.
#   ('split', 'words')  a new verse begins at these words      ('join', 'words')  the verse beginning so joins the one before
#   ('start', 'words')  as join, but it opens the verse after
LAYOUT = {
    'net': {
        ('2corinthians', 13, 13): [('split', 'All the saints greet you.')],
        ('3john', 1, 1): [('join', 'Peace be with you.')],
        ('revelation', 12, 13): [('start', 'And the dragon stood on the sand')],
    },
    'gnv': {
        ('numbers', 12, 13): [], ('numbers', 29, 30): [], ('1samuel', 23, 24): [], ('job', 38, 41): [],
        ('ecclesiastes', 4, 7): [], ('songofsolomon', 5, 6): [], ('daniel', 3, 4): [], ('hosea', 13, 14): [], ('haggai', 1, 2): [],
        ('1samuel', 20, 20): [('join', 'And he arose and departed')],
        ('2samuel', 1, 1): [('split', 'howe are the mightie ouerthrowen, and the weapons')],
        ('esther', 2, 2): [('split', 'and when inquisition was made')],
        ('job', 6, 6): [('split', 'Is there iniquitie in my tongue?')],
        ('psalms', 13, 13): [('split', 'I will sing to the Lord, because')],
        ('psalms', 72, 72): [('split', 'HERE END THE prayers of Dauid')],
        ('proverbs', 8, 8): [('split', 'blessed is the man that heareth mee')],
        ('isaiah', 52, 52): [('split', 'so shall hee sprinkle many nations')],
        ('jeremiah', 49, 49): [('split', 'but in the latter daies I wil bring')],
        ('ezekiel', 1, 1): [('join', 'This was the appearance of the similitude')],
        ('ezekiel', 20, 20): [('split', 'Then saide I, Ah Lord God')],
        ('luke', 15, 15): [('split', 'It was meete that we shoulde make merie')],
        ('romans', 1, 1): [('split', 'without vnderstanding, couenant breakers')],
        ('2corinthians', 13, 13): [('split', 'All the Saintes salute you.')],
        ('galatians', 1, 1): [('split', 'for I was vnknowen by face')],
        ('2john', 1, 1): [('split', 'Although I had many things to write')],
        ('revelation', 12, 13): [('start', 'And I stood on the sea sand')],
    },
    'ebr': {},
}
# Geneva sets the Song's first verse as its title, so its verse 1 is the KJV's 2. eBible's file leaves the title out; its
# words are the 1587 printing's (biblehub.com/geneva/songs/1.htm, which numbers it verse 1 as here).
TITLE_VERSE = {'gnv': {('songofsolomon', 1): 'An excellent song which was Salomons.'}}
# The verses the Received Text has and the older manuscripts lack (validate-schemas.js TEXTUS_RECEPTUS_ONLY_VERSES).
MAY_LACK = set('''matthew-plain 17:21|matthew-plain 18:11|matthew-plain 23:14|mark 7:16|mark 9:44|mark 9:46|mark 11:26|mark 15:28|luke 17:36
luke 23:17|john 5:4|acts 8:37|acts 15:34|acts 24:7|acts 28:29|romans 16:24'''.replace('\n', '|').split('|'))


def source(cache, name):
    path = os.path.join(cache, name)
    if not os.path.exists(path):
        os.makedirs(cache, exist_ok=True)
        print('  fetching', SOURCES[name])
        req = urllib.request.Request(SOURCES[name], headers={'User-Agent': 'Mozilla/5.0'})
        body = urllib.request.urlopen(req, timeout=120).read()
        if SOURCES[name].endswith('.zip') and not name.endswith('.zip'):
            body = zipfile.ZipFile(io.BytesIO(body)).read(name)
        with open(path, 'wb') as f:
            f.write(body)
    return path


def clean(s):
    """One space between words, none before closing punctuation, no doubled comma."""
    s = re.sub(r'\s+', ' ', s)
    s = re.sub(r' ([,;:.!?)\]’”])', r'\1', s)
    return re.sub(r'([,;:])\1+', r'\1', s).strip()


def module(path):
    """A MySword module's verses: (USFM book, chapter, verse, markup)."""
    db = sqlite3.connect(path)
    for b, c, v, s in db.execute('select Book, Chapter, Verse, Scripture from Bible order by Book, Chapter, Verse'):
        yield USFM[b - 1], c, v, s or ''


def net(cache):
    for b, c, v, s in module(source(cache, 'net2.bbl.mybible')):
        s = re.sub(r'<TS>.*?<Ts>', ' ', s, flags=re.S)               # section headings
        s = re.sub(r'<(?:P[FI]\d|br)\s*/?>', ' ', s)                 # paragraphs, poetry lines, the end of a Psalm's title
        s = re.sub(r'<[^>]*>', '', s)
        s = re.sub(r'\(\s*\d+:\d+\s*\)', ' ', s)                           # the Hebrew number, where it differs
        s = re.sub(r'\s*–\s*', '—', s).replace('Α wicked', 'A wicked')  # Proverbs 28:1 opens with a Greek capital alpha
        yield b, c, v, clean(s)


def ebr(cache):
    for b, c, v, s in module(source(cache, 'ebr.bbl.mybible')):
        s = re.sub(r'<BOOK THE \w+>\s*¶', ' ', s).replace('<CM>', ' ').replace('[****]', ' ')   # a row of stars between two songs
        s = re.sub(r'[<>]', '', s)                                   # a Psalm's title is <in angle brackets>
        s = re.sub(r' ?\[=\s*("?)\s*', r' [=\1', s.replace('["=', '[="'))   # Babel[=" Confusion"]
        s = s.replace('––', '—').replace('–', '-')
        s = re.sub(r'\s*—\s*', '—', s)
        s = re.sub(r'([,;])\.(?=\s)', r'\1', s).replace('them., ', 'them, ')  # "more,. Baali"
        yield b, c, v, clean(s)


def gnv(cache):
    z = zipfile.ZipFile(source(cache, 'enggnv_usfm.zip'))
    for name in z.namelist():
        m = re.search(r'-(\w{3})enggnv\.usfm$', name)
        if not m or m[1] not in USFM:
            continue
        chapter = 0
        for tag, rest in re.findall(r'\\(c|v) ([^\\]*)', z.read(name).decode('utf-8-sig')):
            n, _, text = rest.strip().partition(' ')
            if tag == 'c':
                chapter = int(n)
            else:
                yield m[1], chapter, int(n), clean(text.replace('toAsaph', 'to Asaph'))


def lay_out(book, first, last, chapters, reference, steps):
    """The chapters' verses laid end to end, divided by `steps`, numbered as the KJV numbers them."""
    where = f'{book} {first}-{last}'
    verses = [t for c in range(first, last + 1) for _, t in chapters[c]]
    for kind, words in steps:
        at = [i for i, t in enumerate(verses) if (words in t if kind == 'split' else t.startswith(words))]
        if len(at) != 1:
            raise SystemExit(f'{where}: "{words}" is in {len(at)} verses, not one')
        i = at[0]
        if kind == 'split':
            cut = verses[i].index(words)
            verses[i:i + 1] = [verses[i][:cut].strip(), verses[i][cut:]]
        elif kind == 'join':
            verses[i - 1:i + 1] = [verses[i - 1] + ' ' + verses[i]]
        else:
            verses[i:i + 2] = [verses[i] + ' ' + verses[i + 1]]
    want = [(c, v['n']) for c in range(first, last + 1) for v in reference[book][str(c)]]
    if len(want) != len(verses):
        raise SystemExit(f'{where}: {len(verses)} verses, the KJV has {len(want)}')
    for c in range(first, last + 1):
        chapters[c] = [(n, t) for (ch, n), t in zip(want, verses) if ch == c]


def build(code, rows, reference):
    ids = dict(zip(USFM, BOOK_IDS))
    books = {}
    for b, c, v, text in rows:
        if text:
            books.setdefault(ids[b], {}).setdefault(c, []).append((v, text))
    for (book, first, last), steps in LAYOUT[code].items():
        lay_out(book, first, last, books[book], reference, steps)
    for (book, c), title in TITLE_VERSE.get(code, {}).items():
        books[book][c] = [(1, title)] + [(n + 1, t) for n, t in books[book][c]]
    out, problems, total = {}, [], 0
    for book in BOOK_IDS:
        out[book] = {}
        for c, kjv in reference[book].items():
            have = dict(books[book].get(int(c), []))
            want = [v['n'] for v in kjv]
            problems += [f'{book} {c}:{n} missing' for n in want if n not in have and f'{book} {c}:{n}' not in MAY_LACK]
            problems += [f'{book} {c}:{n} extra' for n in have if n not in want]
            out[book][c] = [{'n': n, 'text': have[n]} for n in want if n in have]
            total += len(out[book][c])
    if problems:
        raise SystemExit(f'{code}: the verse set differs from the KJV:\n  ' + '\n  '.join(problems))
    path = os.path.join(DATA, f'bible-{code}.js')
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(f'var BIBLE_{code.upper()} = {json.dumps(out, ensure_ascii=False, separators=(",", ":"))};\n')
    print(f'  now: node tools/bible-mends.mjs {code}   (what the module has wrong)')
    print(f'{code}: {total} verses, {os.path.getsize(path)} bytes')


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description='Build bible-net.js, bible-ebr.js and bible-gnv.js.')
    ap.add_argument('--cache', default=os.path.join(HERE, '_bibles-cache'))
    args = ap.parse_args()
    with open(os.path.join(DATA, 'bible-kjv.js'), encoding='utf-8') as f:
        src = f.read()
    ref = json.JSONDecoder().raw_decode(src, src.index('{'))[0]
    BOOK_IDS = list(ref)
    assert len(BOOK_IDS) == 66 and BOOK_IDS[0] == 'genesis' and BOOK_IDS[39] == 'matthew-plain' and BOOK_IDS[65] == 'revelation'
    for edition in (net, ebr, gnv):
        build(edition.__name__, edition(args.cache), ref)
