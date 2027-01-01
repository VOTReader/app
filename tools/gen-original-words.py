#!/usr/bin/env python3
"""The Hebrew and Greek of every verse, word by word, with Strong's dictionary (2026-12-23).

Writes, under app/src/main/assets/src/data/ (all lazy, never precached):
  bible-orig.js           BIBLE_ORIG: the Hebrew Old Testament and the Greek New Testament as one more edition
  words-<book>.js         ORIGINAL_WORDS[<book>]: each verse's words with their sound, their English here, their
                          Strong's number and their grammar (66 files; one is read when a reader first asks in that book)
  strongs-hebrew.js, strongs-greek.js   STRONGS.H / STRONGS.G: Strong's entry for each number, and the grammar spelled out
  strongs-where-hebrew.js, -greek.js    STRONGS_WHERE.H / .G: the verses each number stands in (--where: made again from the words)

Sources, kept in tools/_bibles-cache (git-ignored) once fetched:
  TAHOT, TAGNT, TEHMC, TEGMC  STEPBible.org (Tyndale House, Cambridge), CC BY 4.0. The Hebrew is the Leningrad Codex as
                    read aloud (qere). TAGNT marks every Greek word by the texts that have it.
  strongs-hebrew-dictionary.js, strongsgreek.xml     Strong's dictionaries (1890) as Open Scriptures keeps them: the
                    Hebrew CC BY-SA, the Greek public domain (its JSON copy lost the Greek words inside the entries)
  *.UTR             Robinson's parsed Textus Receptus (byztxt), public domain
The credits are on the Credits page (AboutScreen.jsx).

THE GREEK IS THE RECEIVED TEXT, which the NKJV and the KJV translate: Scrivener's words (1894) as Robinson's Textus Receptus
lists them, in his order, each with TAGNT's spelling, English and grammar. Words only the older manuscripts have are left
out, and so are the printed notes at the end of the letters ("written from Philippi"). What TAGNT lacks, what it spells
wrong, and a few forms and marks, are in tools/greek-words.tsv. In another order a word's accent is another (`accents`).
THE HEBREW leaves out the words TAHOT supplies from the Greek (Genesis 4:8), and the cantillation marks: they are for
chanting, and many phones stack them wrongly. The vowels stay. A sound that has lost a letter of its word is made anew from it.
STRONG'S entries lose the slips of the copy (tools/strongs-mends.tsv).
A mark a reader made is found by its words, so bible-orig.js goes on carrying the ones its verses had (tools/bible-mends.mjs).
Verses stand at the KJV's numbers (TAHOT and TAGNT carry both); a Psalm's title goes in front of its verse 1.

Usage: python tools/gen-original-words.py [--cache DIR]
"""
import argparse
import collections
import difflib
import json
import os
import re
import subprocess
import unicodedata
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'app', 'src', 'main', 'assets', 'src', 'data')
STEP = 'https://raw.githubusercontent.com/STEPBible/STEPBible-Data/master/'
STRONGS = 'https://raw.githubusercontent.com/openscriptures/strongs/master/'
ROBINSON = 'https://raw.githubusercontent.com/byztxt/greektext-textus-receptus/master/parsed/'
USFM = ('GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO '
        'OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE '
        '2PE 1JN 2JN 3JN JUD REV').split()
UTR = 'MT MR LU JOH AC RO 1CO 2CO GA EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JO 2JO 3JO JUDE RE'.split()

# book.chapter.verse, the Hebrew's or the older manuscripts' own number where it differs, the word's number, its texts
ROW = re.compile(r'^([1-3A-Z][A-Za-z0-9]{2})\.(\d+)\.(\d+)(?:\((\d+)\.(\d+)\))?(?:\[(\d+)\.(\d+)\]|\{[^}]*\})?#(\d+)[^=]*=(\S+)\t')


def source(cache, name, url):
    path = os.path.join(cache, name)
    if not os.path.exists(path):
        os.makedirs(cache, exist_ok=True)
        print('  fetching', url)
        with open(path, 'wb') as f:
            f.write(urllib.request.urlopen(url, timeout=300).read())
    with open(path, encoding='utf-8-sig', errors='replace') as f:
        return f.read()


def number(tag):
    """'H7225G' -> 7225"""
    return int(re.match(r'[HG]0*(\d+)', tag)[1])


def whose(m):
    """'[is] shepherd/ my' -> '[is] my shepherd': Hebrew puts "my" behind its noun, and Aramaic "the" and "O"."""
    return re.sub(r'\[the\]\s*', '', m[1]) + m[3] + ' ' + m[2].strip()


def gloss(s, code=''):
    """The English of one word in its verse: '[the] beginning', without the marks for words English leaves out."""
    s = re.sub(r'<[^>]*>|[<>]', '', s).replace('|', ' ')
    s = re.sub(r'^\s*[\[{(][\d.]+[\]})]\s*', '', s)               # "[13] Greet": the other verse number
    her = '|her' if re.search(r'/?[NA][^/]*/Sp3fs', code) else ''                                   # else "he saw / her"
    s = re.sub(rf'((?:\[[^\]]*\]\s*)*)([^/]+)/\s*(the|O|my|your|his|its|our|their{her})\s*$', whose, s, flags=re.I).replace('/', ' ')
    if '¿' in s:                                                # the Hebrew word begins with the sign of a question
        s = s.replace('¿', '').rstrip(' ?') + '?'
    return re.sub(r'\s+', ' ', s).strip()


# ── Hebrew ──────────────────────────────────────────────────────────────────────────────────────────────────────────
def latin(sound):
    """A sound in plain letters, without the marks of a word cut short ("ap᾽" for "apo")."""
    return re.sub(r"[^A-Za-zĀāĒēĪīŌōŪū' -]", '', sound.replace('ă', 'a')).strip("' -")


POINT = {'\u05b1': 'e', '\u05b2': 'a', '\u05b3': 'o', '\u05b4': 'i', '\u05b5': 'e', '\u05b6': 'e', '\u05b7': 'a', '\u05b8': 'a', '\u05b9': 'o', '\u05ba': 'o', '\u05bb': 'u', '\u05c7': 'o'}
LETTER = dict(zip('אבגדהוזחטיכךלמםנןסעפףצץקרשת', "' v g d h v z ch t y kh kh l m m n n s ' f f tz tz k r sh t".split()))
HARD = dict(zip('בכךפף', 'bkkpp'))


def spoken(word, code=''):
    """A Hebrew word as its own letters and points say it, in the letters TAHOT uses: 'יַעֲקֹב' -> "ya'akov". The vowel that is
    an a in one word and an o in another ("davar", "kol") is an å."""
    word = re.sub('ו(\u05bc?[\u05b0-\u05b8\u05bb])\u05b9', '\u05b9ו\\1', unicodedata.normalize('NFD', word.strip('־׃')))      # an o written over a sounded vav
    letter = [(c[0], c[1:]) for c in re.findall('[א-ת][^א-ת]*', word)]
    while len(letter) > 1 and letter[-1] == ('א', ''):          # a last aleph is not heard
        letter.pop()
    points = lambda m: 'ayi' if '\u05b7' in m and '\u05b4' in m else next((POINT[c] for c in m if c in POINT), '')      # "Yerushalayim"
    holds = lambda x: x[0] == 'ו' and '\u05b0' not in x[1] and ('\u05b9' in x[1] or '\u05bc' in x[1] and not points(x[1]))      # a vav that is an o or u
    out, after, quiet, mute, long = '', False, False, False, False                  # `after`: a vowel stands right before
    for i, (c, m) in enumerate(letter):
        vowel, dot, shva, last = points(m), '\u05bc' in m, '\u05b0' in m, i == len(letter) - 1
        if holds((c, m)) and (mute or not after) and not quiet:
            out, after, long, mute = out + (vowel or 'u'), True, True, False
            continue
        if c == 'ו' and not m and (not i or (last or not holds(letter[i + 1])) and (not after or mute) or after and (out[-1] in 'ou' or out[-1] == 'i' and letter[i - 1][0] != 'י')):
            out += '' if after else 'o' if i else 'u'            # "chatot", "hi"
            after = long = True
            continue
        if c == 'י' and after and (not m or out[-1] == 'i' and not vowel and not dot) and (last or not holds(letter[i + 1])):
            silent = out[-1] == 'i' or out[-1] in 'aåe' and i == len(letter) - 2 and letter[-1][0] == 'ו'      # "banav"
            out, long = out + ('' if silent else 'y' if out[-1] in 'ou' else 'i'), True
            continue
        if c == 'א' and not vowel and not shva:
            out, quiet, mute = out + ("'" if last or holds(letter[i + 1]) else ''), False, True
            continue
        if c == 'ה' and last and not vowel:
            out += 'h'
            continue
        said = HARD[c] if dot and c in HARD else 's' if c == 'ש' and '\u05c2' in m else LETTER[c]
        if last and i and '\u05b7' in m and (c in 'חע' or c == 'ה' and dot):      # "ruach"
            out += 'a' + said
            continue
        out += 'iy' if c == 'י' and dot and after and out[-1] in 'aå' else said
        if vowel == 'a' and i == len(letter) - 2 and '\u05b8' in m and '\u05b8' in letter[i - 1][1] and re.search('Vq[wj]', code):
            vowel = 'o'                                         # "vaiyashov"
        if c == 'כ' and '\u05b8' in m and i == len(letter) - 2 and re.fullmatch('[ובלכמה]*כל', ''.join(c for c, _ in letter)):
            vowel = 'o'                                         # "kol"
        if vowel:
            long = '\u05b8' in m or '\u05b5' in m or vowel == 'o'
        elif shva and not last and not (i == len(letter) - 2 and '\u05b0' in letter[-1][1]) and (not i or quiet or after and (dot or long) or letter[i + 1][0] == c):
            vowel, long = 'e', False
        if vowel == 'a' and '\u05b8' in m and ''.join(c for c, _ in letter[i + 1:]) != 'יו':
            vowel = 'å'
        out, quiet, after, mute = out + vowel, shva and not vowel, bool(vowel), False
    return re.sub("'+", "'", out).strip("'")


def bones(sound):
    """The consonants a sound says, and whether it ends in one."""
    sound = sound.lower().rstrip("'")
    for two, one in (('ch', 'K'), ('kh', 'K'), ('sh', 'S'), ('tz', 'Z')):
        sound = sound.replace(two, one)
    sound = re.sub("[aåeiouāēīōūy' -]+", '.', sound)
    return re.sub(r'(\w)\1', r'\1', sound).lstrip('.')


def aloud(sound, english, word, code, read):
    """'be./re.Shit' -> 'bereshit', 'la./Yah.weh' -> 'laYahweh': TAHOT's syllables run together, a name with its capital.
    Where they lost a letter of the word ("ya.'a.Ko" for Jacob, "hi.Ni" for "hineni"), or are of the written form and not of
    the one that is `read` ("ya.dov" under "yadav"), the word is said from its own letters."""
    out, said = '', english.split('/')
    for i, part in enumerate(re.split(r'[/\\]', sound)):
        part = part.replace('.', '').strip().lower()
        name = re.search(r'\b(?!I\b)[A-Z]', said[i]) if i < len(said) else None
        out += re.sub('[a-z]', lambda m: m[0].upper(), part, count=1) if name else part
    out = re.sub(r'\BIy', 'iY', latin(out.replace('oo', 'o')))
    ours, name = spoken(word, code), re.search('[A-Z]', out)
    fits = lambda sound: (bones(sound).replace('.', ''), bones(sound)[-1:] == '.') == (bones(ours).replace('.', ''), bones(ours)[-1:] == '.')
    plain = lambda sound: re.sub("[' -]", '', sound.lower().replace('kh', 'ch'))
    same = fits(out) or fits(out.replace('kh', "k'h"))
    if same and read:
        same = re.fullmatch(re.sub('å([^aeiou]*)e', r'[ao]\1e?', plain(ours)).replace('å', '[ao]'), plain(out))
    if same or re.search('[ \u00a0]|־.', word) or re.search('יהוה|ירוש', re.sub('[^א-ת]', '', word)):
        return out                                              # the Name is read "Yahweh" here
    ours = ours.replace('å', 'a')
    if not name:
        return ours
    at = ours.find(name[0].lower(), name.start())
    at = at if at >= 0 else name.start() + (ours[name.start():][:2] == 'iy')
    return ours[:at] + ours[at].upper() + ours[at + 1:]


def bare(s):
    """Hebrew as it is read: letters and vowels, without the cantillation marks, the word breaks and the paragraph marks."""
    s = re.sub(r'\\?\s*\\[פס]$', '', s).replace('\\', '').replace('/', '')
    s = ''.join(c for c in s if not 0x0591 <= ord(c) <= 0x05AF and ord(c) not in (0x05BD, 0x05C0, 0x05C4, 0x05C5, 0x200D, 0x034F))
    return unicodedata.normalize('NFC', re.sub(r'\s+', ' ', s).strip())


def hebrew(cache):
    verses = collections.OrderedDict()
    for part in ('Gen-Deu', 'Jos-Est', 'Job-Sng', 'Isa-Mal'):
        text = source(cache, f'step_TAHOT_{part}.txt', STEP + urllib.parse.quote(f'Translators Amalgamated OT+NT/TAHOT {part} - Translators Amalgamated Hebrew OT - STEPBible.org CC BY.txt'))
        for line in text.split('\n'):
            m = ROW.match(line)
            if not m or m[9][0] == 'X':                         # X: supplied from the Greek
                continue
            f = line.split('\t')
            tags, morph = f[4].split('\\')[0].strip(), f[5].split('\\')[0].strip()
            root = re.search(r'\{(H\d+[A-Za-z]?)\}', tags)
            word = bare(f[1])
            if not word:
                continue
            verses.setdefault((m[1].upper(), int(m[2]), max(1, int(m[3]))), []).append(
                (word.replace(' ', '\u00a0'), aloud(f[2].replace('ha.shem', 'Yah.weh'), f[3], word, morph, m[9][0] == 'Q'), gloss(f[3], morph), number(root[1]) if root and number(root[1]) < 9000 else 0, morph))
    return verses


# Greek numbers STEPBible adds past Strong's last (5624), each to the Strong's entry that covers the word
RENUMBERED = {6013: 1081, 6031: 1650, 6053: 2736, 6063: 1492, 6083: 4894, 6094: 3166}


# ── Greek ───────────────────────────────────────────────────────────────────────────────────────────────────────────
ASCII = dict(zip('αβγδεζηθικλμνξοπρστυφχψως', 'abgdezhqiklmnxoprstufcywv'))


def letters(s):
    s = unicodedata.normalize('NFD', s.lower())
    return re.sub('s$', 'v', ''.join(ASCII.get(c, '') for c in s))


# Two numbers he writes in letters, as the table spells them out (Revelation 7); 666 stands in letters in both
NUMBERS = {'ib': 'dwdeka', 'rmd': 'ekaton tesserakonta tessarev'}
# Where the NKJV translates words that only Stephanus's text has: "they are the ones", "but", "Amen"
STEPHANUS = {('MRK', 4, 18), ('JHN', 16, 25), ('EPH', 6, 24)}
# Words his verses have in another verse than the KJV's: the first n go to the verse before, the last n (-n) to the next
PARTED = [('MAT', 17, 15, 2), ('MAT', 20, 5, 3), ('MAT', 26, 61, 5), ('MRK', 6, 28, 8), ('ACT', 24, 3, 15), ('ROM', 1, 10, 5), ('ROM', 3, 26, 5),
          ('2CO', 1, 6, -7), ('2CO', 8, 13, -14), ('2CO', 13, 13, -21), ('2CO', 13, 12, -5), ('EPH', 1, 11, 2), ('EPH', 3, 18, 5), ('1TH', 2, 12, 2)]


def robinson(cache):
    """Robinson's Textus Receptus: {(book, ch, v): [word in his ASCII letters]}, Scrivener's reading (1894) where it gives
    two; and the words only the other reading (Stephanus, 1550) has there."""
    out, other = {}, collections.defaultdict(list)
    for name, book in zip(UTR, USFM[39:]):
        key, side = None, 0
        for t in source(cache, f'{name}.UTR', f'{ROBINSON}{name}.UTR').split():
            m = re.match(r'^\(?(\d+):(\d+)\)?$', t)
            if m:
                key, side = (book, int(m[1]), int(m[2])), 0
                out.setdefault(key, [])
            elif t == '|':
                side = (side + 1) % 3
            elif key and re.match(r'^[a-z]+$', t):
                (other if side == 1 and key not in STEPHANUS else out)[key] += NUMBERS.get(t, t).split()
    out[('REV', 13, 1)] = out.pop(('REV', 12, 18)) + out[('REV', 13, 1)]      # numbered as the KJV numbers them
    out[('3JN', 1, 14)] += out.pop(('3JN', 1, 15))
    a, b = out[('MAT', 23, 13)], out[('MAT', 23, 14)]                          # the KJV has these two the other way round
    out[('MAT', 23, 13)], out[('MAT', 23, 14)] = a[:2] + b[1:], a[:1] + a[2:]
    for b, c, v, n in PARTED:
        one, two = (b, c, v - (n > 0)), (b, c, v + (n < 0))
        both, cut = out[one] + out.get(two, []), len(out[one]) + n
        out[one], out[two] = both[:cut], both[cut:]
    return out, other


def places(have, order, near=True):
    """Where each word stands in the Received Text's order: {place in `have`: place in `order`}, and the places nothing
    takes. `near`: a word it spells its own way ("eipon" for "eipan", "kai egw" for "kagw") takes the free place nearest to it."""
    place = {}
    for a, b, n in difflib.SequenceMatcher(None, have, order, autojunk=False).get_matching_blocks():
        place.update((a + k, b + k) for k in range(n))
    free = [j for j in range(len(order)) if j not in place.values()]
    alike = lambda x, y: difflib.SequenceMatcher(None, x, y).ratio() >= .6 or x == 'kai' and y in ('kagw', 'kame', 'kamoi')
    for fits in (lambda j, i: order[j] == have[i], lambda j, i: abs(j - i) < 5 and alike(order[j], have[i]))[:1 + near]:
        for i in range(len(have)):
            j = None if i in place else next((j for j in sorted(free, key=lambda j: abs(j - i)) if fits(j, i)), None)
            if j is not None:
                place[i] = j
                free.remove(j)
    return place, free


def received(rows, order, other, hand):
    """Of one verse's rows [its forms, the form taken or None, whether the table names the Received Text for it, its mark]
    those the Received Text has. The table's word alone is not enough: it also names words only the King James's English
    has, some twice, and where Stephanus and Scrivener part it follows Stephanus. So a place in Scrivener's text that no
    row filled is filled from the row that has the word there, or by hand (tools/greek-words.tsv), and a word without a
    place goes: one the table does not name the Received Text for, or one only Stephanus has (`other`)."""
    said = lambda r: letters(r[0][r[1]][0])

    def stand(near=True):
        took = [r for r in rows if r[1] is not None]
        place, free = places([said(r) for r in took], order, near)
        return took, place, free, [id(took[i]) for i in place]
    for near in (False, True):                                  # first the other form of a word that is here, then a word that is not
        _, _, free, fixed = stand(near)
        for j in free:
            for r in rows:
                k = next((k for k, form in enumerate(r[0]) if letters(form[0]) == order[j]), None)
                if k is not None and id(r) not in fixed and (near or r[1] is not None):
                    r[1], r[2] = k, True
                    fixed.append(id(r))
                    break
    for word, *more in hand or []:
        before, word, mark = re.match(r'([,.;·]?) ?(.*?)([,.;·]?)$', word).groups()
        took, place, free, _ = stand()
        at = {j: took[i] for i, j in place.items()}
        spots = [j for j, w in enumerate(order) if w == letters(word) and not (j in at and at[j][5:])]
        j = min(spots, key=lambda j: (j in at and said(at[j]) == order[j], j))
        if j in at:
            r = at[j]
            r[0].append((word, *more, *r[0][r[1]][1 + len(more):]))
            r[1:4] = [len(r[0]) - 1, True, mark]                # with the mark it has in the list, or without
            r.append('by hand')
            continue
        n = rows.index(at[j - 1]) + 1 if j - 1 in at else 0
        if len(more) < 3:
            raise SystemExit(f'greek-words.tsv: no {word} to mend among {[r[0][r[1]][0] for r in took]}')
        rows.insert(n, [[(word, *more)], 0, True, mark, False, 'by hand'])
        if n and before:
            rows[n - 1][3] = before
        elif n and not mark:                                    # it comes between that word and its mark
            rows[n - 1][3], rows[n][3] = '', rows[n - 1][3]
        elif n:
            rows[n - 1][3] = ''
    took, place, _, _ = stand()
    have = [said(r) for r in took]
    for i, r in enumerate(took):                                # of two alike the one with the name keeps the place
        twin = next((k for k in place if have[k] == have[i] and not took[k][2]), None) if r[2] and i not in place else None
        if twin is not None:
            place[i] = place.pop(twin)
    part = lambda w: any(w in whole for whole in order if whole not in have)      # "ge" of "arage"
    return [r for i, r in enumerate(took) if i in place or r[2] and (part(have[i]) or hand is None and have[i] not in other)]


MARKS = '.;·,'                                                  # the strongest first
# Words no mark stands behind: the articles, "and", "not", "in" and their like
OPEN = set('o h to oi ai ta tou thv twn tw th toiv taiv ton thn touv tav kai de gar mh ou ouk ouc oti ina ean ei wv en eiv ek ex epi prov '
           'dia kata meta upo uper para peri sun pro apo alla oute mhte oude mhde h'.split())


ACUTE, GRAVE, ROUND = '\u0301', '\u0300', '\u0342'
ACCENT = re.compile('[\u0300\u0301\u0342]')
# The vowels of a syllable with their marks: two sound as one, unless the first has a mark of its own or the second has two dots.
# (No re.I: with it an "ι" counts as the small one that is written under a vowel, U+0345.)
SYLLABLE = re.compile('(?:[αεουΑΕΟΥ]ι(?![\u0300-\u0345]*\u0308)|[αεηοωΑΕΗΟΩ]υ(?![\u0300-\u0345]*\u0308)|[αεηιουωΑΕΗΙΟΥΩ])[\u0300-\u0345]*')
# Words that lean on the one before them, as "my", "is" and "someone" do, and lose their accent to it
LEANS = set('mou moi me sou soi se tiv ti tinov tini tina tinev tinwn tisin tisi tinav eimi estin esti esmen este eisin eisi '
            'fhmi fhsin fhsi fasin fasi te ge pou pwv pote pw toi'.split())
SAYS, STRESSED = {'fhmi', 'fhsin', 'fhsi', 'fasin', 'fasi'}, {'sou', 'soi', 'se'}
BEHIND = {'kai', 'ei', 'idou', 'a', 'egw'}                      # behind these "is", "are", "am" may keep it ("and we are": καὶ ἐσμέν)
WHO = 5101                                                      # τίς, τίνες: "who", with an accent of their own
BARE = {3588: 'o h oi ai', 1722: 'en', 1519: 'eiv', 1537: 'ek ex', 1487: 'ei', 3756: 'ou ouk ouc', 5613: 'wv'}     # these have none of their own


def accented(d):
    """A word's accents, each with the place of its syllable from the end: 'αὐτός' -> [(1, acute)]"""
    found = [ACCENT.search(m[0]) for m in SYLLABLE.finditer(d)]
    return [(len(found) - i, m[0]) for i, m in enumerate(found) if m]


def ending(d, accent):
    """The word with this accent on its last syllable, or with none there."""
    last = list(SYLLABLE.finditer(d))[-1]
    return d[:last.start()] + re.sub('\u0345?$', lambda m: accent + m[0], ACCENT.sub('', last[0]), count=1) + d[last.end():]


def accents(line):
    """A verse's words with the accents their places here ask for. An accent on the last syllable goes down inside a sentence
    (αὐτὸς) and up before a mark (αὐτός.) or a word that leans on it (αὐτός ἐστιν). A word that leans gives its accent to the one
    before, which may then have a second one (ἄνθρωπός τις) or its only one (εἴ τις). It keeps it where it has nothing to lean on:
    behind a mark, a word cut short or "οὐκ", and with two syllables behind an accent on the last but one (λόγος ἐστίν).
    `line`: [word, mark, number, whether a mark stood behind it in the table, whether it is set by hand]."""
    words = []                                                  # [place in the line, the word, its mark, number, had, by hand]
    for k, (word, mark, no, had, by_hand) in enumerate(line):
        parts = unicodedata.normalize('NFD', word).split('\u00a0')
        words += [[k, d, mark if d is parts[-1] else '', no if len(parts) == 1 else 0, had, by_hand] for d in parts]
    said = [letters(w[1]) for w in words]
    n, lean = len(words), [False] * (len(words) + 1)
    for i in range(n - 1, 0, -1):
        (_, before, mark, no, had, _), (_, d, own_mark, own_no, own_had, by_hand) = words[i - 1:i + 1]
        own, there = accented(d), accented(before)
        if said[i] not in LEANS or own_no == WHO or own and (len(own) > 1 or own[0][0] > 1 or own[0][1] == ROUND):
            continue                                            # not such a word, or its other half: "τίνος", "ποῦ", "ἔστιν"
        if mark or before[-1] == '᾽' or said[i - 1] in ('ouk', 'ouc'):
            continue
        if len(list(SYLLABLE.finditer(d))) > 1 and there == [(2, ACUTE)] and (no == WHO or said[i - 1] not in LEANS):
            continue
        if own and not (own[0][1] == ACUTE and lean[i + 1] and not own_mark):       # it has one that no word behind it gave
            asked = len(there) > 1 or there and there[0] == (1, ACUTE) and no != WHO and not had
            stands = own[0][1] == GRAVE or own_mark or own_had or i == n - 1 or said[i - 1:i + 1] == ['kai', 'soi']
            if by_hand or not asked and stands and (said[i] in SAYS | STRESSED or said[i - 1] in BEHIND):
                continue
        lean[i] = True
    out = [''] * len(line)
    for i, (k, d, mark, no, _, _) in enumerate(words):
        leaned, own = lean[i + 1] and not mark, accented(d)
        if d[-1] != '᾽' and SYLLABLE.search(d):
            if lean[i]:
                d = ending(d, ACUTE if leaned else '')
            elif said[i] == 'estin' and not own and i and said[i - 1] in ('ouk', 'ouc'):
                d = unicodedata.normalize('NFD', 'ἔστιν')
            else:
                if len(own) > 1:
                    d = ending(d, '')
                at, kind = accented(d)[0] if accented(d) else (1, '')
                if said[i] in BARE.get(no, '').split() and kind in ('', ACUTE) and not mark:
                    d = ending(d, ACUTE if leaned else '')
                elif at == 1 and kind != ROUND and (kind or leaned or said[i] in LEANS):
                    asks = no == WHO and said[i] in ('tiv', 'ti') or said[i] == 'inati'     # "who", "what", "why": always up
                    d = ending(d, ACUTE if leaned or mark or asks else GRAVE if i < n - 1 else kind or ACUTE)
                elif leaned and (at == 3 or at == 2 and kind == ROUND):
                    d = ending(d, ACUTE)
        out[k] += ('\u00a0' if out[k] else '') + d + mark
    return [unicodedata.normalize('NFC', w) for w in out]


def in_order(words, marks, order):
    """The words that are taken, as the Textus Receptus orders them; one it lacks stays behind the word before it. `marks`
    are the table's: [how many words stand before it, the mark, whether it was set by hand]. They stand on places, not on
    words: "τοῦ αἵματος τοῦ ἰδίου." is "τοῦ ἰδίου αἵματος." here. A mark follows the words it closes where they still stand
    together, else its own word, or the first after that one that can bear a mark. The last one ends the verse."""
    place, _ = places([letters(w[0]) for w in words], order)
    at, last = [], -1.0
    for i in range(len(words)):
        last = place[i] if i in place else last + .001
        at.append(last)
    line = sorted(range(len(words)), key=lambda i: (at[i], i))
    ends, start, bare = {}, 0, []
    for i, mark, by_hand in marks:
        if not i:
            continue
        closed = [n for n, k in enumerate(line, 1) if start <= k < i]
        whole = closed and closed[-1] - closed[0] == i - start - 1
        n = line.index(i - 1) + 1 if by_hand else i if i == len(line) else closed[-1] if whole else line.index(i - 1) + 1
        while n < len(line) and line[n - 1] != i - 1 and letters(words[line[n - 1]][0]) in OPEN:
            n += 1
        start = i
        if by_hand and not mark:
            bare.append(n)
        elif n not in ends:
            ends[n] = mark
        else:                                                   # two come together: the weaker one parts the last words from those behind them
            weak, ends[n] = sorted((mark, ends[n]), key=MARKS.index, reverse=True)
            if whole and n == len(line) != closed[-1]:
                ends.setdefault(closed[-1], weak)
    ends = {n: mark for n, mark in ends.items() if n not in bare}
    if len(line) > 1 and letters(words[line[-1]][0]) == 'amhn':     # the "Amen" only the Received Text has at the end
        ends.setdefault(len(line) - 1, '.')
    had, by_hand = {i - 1 for i, *_ in marks}, {i - 1 for i, _, by in marks if by}
    said = accents([(words[i][0], ends.get(n, ''), words[i][3], i in had, i in by_hand) for n, i in enumerate(line, 1)])
    return [(word, *words[i][1:]) for word, i in zip(said, line)]


# Words of two that Strong's Greek counts as one ("and I", "no longer"), where the table numbers each half
JOINED = {'kagw': 2504, 'kamoi': 2504, 'kame': 2504, 'kakei': 2546, 'kakeiqen': 2547, 'kan': 2579, 'kaitoi': 2543, 'kaitoige': 2544,
          'ouketi': 3765, 'mhpote': 3379, 'mhpw': 3380, 'inati': 2444, 'eiper': 1512, 'dhpou': 1222, 'uperperisswv': 5249,
          'prosabbaton': 4315, 'katamonav': 2651, 'apepnixan': 638, 'diaugash': 1306,
          **{'kakein' + end: 2548 for end in 'ov oi a on ouv'.split()}}


def numbered(word, parts):
    """The Strong's number and the grammar of a word: "κἀκεῖνος" is no "and" but 2548, with the case of its second half."""
    halves = [p.partition('=')[::2] for p in re.split(r'\s*\+\s*', parts)]
    if len(halves) == 1 or len(word.split()) > 1:               # one word, or two written apart: the card tells of the first
        return halves[0]
    whole = JOINED.get(letters(word))
    code = max((code for _, code in halves), key=lambda c: (bool(re.match('[A-Z]-(?!NUI)', c)), c in ('ADV', 'COND')))
    return f'G{whole}' if whole else halves[0][0], code


def greek(cache):
    verses, table = collections.OrderedDict(), collections.OrderedDict()
    by_hand, spelled, used = {}, {}, set()
    with open(os.path.join(HERE, 'greek-words.tsv'), encoding='utf-8') as f:
        for verse, *word in (x.rstrip('\n').split('\t') for x in f if x[0] != '#'):
            if verse == '*':
                spelled[word[0]] = word[1:]
            else:
                by_hand.setdefault(verse, []).extend([word] if word else [])

    def form(word, sound, *more):
        """One form as the table has it, or as it is spelled right."""
        used.update(set(word.split(' ')) & set(spelled))
        right = [spelled.get(w, [w]) for w in word.split(' ')]
        return (' '.join(r[0] for r in right), right[0][1] if len(right[0]) > 1 else sound, *more)
    for part in ('Mat-Jhn', 'Act-Rev'):
        text = source(cache, f'step_TAGNT_{part}.txt', STEP + urllib.parse.quote(f'Translators Amalgamated OT+NT/TAGNT {part} - Translators Amalgamated Greek NT - STEPBible.org CC-BY.txt'))
        for line in text.split('\n'):
            m = ROW.match(line)
            if not m:
                continue
            f, kind = line.split('\t'), m[9]
            outside, inside = re.sub(r'\([^)]*\)', '', kind), ''.join(re.findall(r'\(([^)]*)\)', kind))
            g = re.match(r'(.*?)\s*\(([^)]*)\)\s*$', f[1])
            # marks of the printed editions go; the Greek question mark and the high dot are written two ways
            word = unicodedata.normalize('NFC', re.sub(r'[¶¬\[\]]', '', g[1] if g else f[1])).strip()
            mark = re.search(r'[,.;·]*$', word)[0][:1]
            forms, tr = [form(word.rstrip(',.;·'), g[2] if g else '', f[2], f[3])], bool(re.search(r'\bTR\b', f[5]))
            took = 0 if re.search('[Kk]', outside) else None
            for other in f[6].split(' ¦ '):                     # the forms other editions have there
                a = re.match(r'\s*(.+?) \((?:\w=)?([^)]*)\) (.*?) - (G\d.*?) in: (.*)$', other)
                if a and number(a[4]) < 9000:                   # not its letters for a number (Revelation 7:4)
                    forms.append(form(unicodedata.normalize('NFC', re.sub(r'[¶¬\[\]]', '', a[1])).strip(' ,.;·'), a[2], a[3], a[4]))
                    if took is None and re.search('[Kk]', inside) and 'TR' in a[5]:
                        took, tr = len(forms) - 1, True
            if took is None and re.search('[Kk]', inside):
                took, tr = 0, False                             # the next row has the whole word, or it is a number
            table.setdefault((m[1].upper(), int(m[6] or m[2]), int(m[7] or m[3])), []).append(
                [forms, took, tr, mark, not re.search('[NnOo]', kind)])
    if set(spelled) - used:
        raise SystemExit(f"greek-words.tsv: the table has no {', '.join(sorted(set(spelled) - used))}")
    order, other = robinson(cache)
    for key, rows in table.items():
        # the printed note at the end of a letter: the last words, in the Received Text alone, from "to the ..." on
        took = [r for r in rows if r[1] is not None]
        n = next((i for i, r in enumerate(took) if all(x[4] for x in took[i:]) and number(r[0][r[1]][3]) == 4314), None)
        note = [id(r) for r in took[n:]] if n and len(took) - n > 3 else []
        rows = [r for r in rows if id(r) not in note]
        words, marks = [], []
        kept = [id(r) for r in received(rows, order[key], other[key], by_hand.get('%s %d:%d' % key))]
        for r in rows:
            if id(r) in kept:
                word, sound, english, parts = r[0][r[1]]
                tag, code = numbered(word, parts)
                if '\u0314' in unicodedata.normalize('NFD', word)[:5] and not re.match('[HhRr]', sound):     # a rough breathing: "hina"
                    sound = ('H' + sound.lower()) if sound[:1].isupper() else 'h' + sound
                words.append((word.replace(' ', '\u00a0'), latin(sound), gloss(english), RENUMBERED.get(number(tag), number(tag)), code))
            if r[3] or r[5:]:
                marks.append((len(words), r[3], bool(r[5:])))
        verses[key] = in_order(words, marks, order[key])
    same = sum([letters(w[0]) for w in verses[k]] == order[k] for k in verses)
    apart = sum(len(set(map(letters, (w[0] for w in verses[k]))) ^ set(order[k])) > 2 for k in verses)
    print(f"Greek beside Robinson's Textus Receptus: {same} of {len(verses)} verses letter for letter, {apart} differ by more than one word's spelling")
    return verses


# ── The grammar in words ────────────────────────────────────────────────────────────────────────────────────────────
WITH = {'1s': 'me, my', '2s': 'you, your', '3ms': 'him, his', '3fs': 'her', '1p': 'us, our', '2p': 'you, your', '3p': 'them, their'}
# TAHOT's code after the language, where the table's own words are the grammarian's
PLAIN = {'C': 'conjunction', 'c': 'conjunction', 'R': 'preposition', 'Rd': 'preposition with “the”', 'Td': 'article', 'Ta': 'article',
         'To': 'marks the object', 'Tc': 'conjunction', 'Tn': 'negative', 'Tr': 'relative pronoun', 'Tm': 'demonstrative', 'Tj': 'interjection',
         'Ti': 'question word', 'Pi': 'question word', 'Sd': 'with “toward”', 'Sh': '', 'Sn': '', 'D': 'adverb',
         'Npm': 'name, masculine', 'Npf': 'name, feminine', 'Npl': 'name of a place', 'Npt': 'name'}
KIND = {'Nc': 'noun', 'Ng': 'name of a people', 'Nt': 'title', 'Aa': 'adjective', 'Ac': 'adjective', 'Ao': 'adjective', 'Pp': 'pronoun'}


def sentence(s):
    """'from G25' -> 'From G25.'"""
    s = s[:1].upper() + s[1:]
    return s + ('' if not s or s[-1] in '.?!' else '.')


def grammar(cache):
    """The parsing codes of TAHOT and TAGNT spelled out: ('H', 'HNcfsa') -> 'Noun, feminine singular.'"""
    table = {}
    for lang, name in (('H', 'TEHMC'), ('G', 'TEGMC')):
        what = 'Hebrew Morphology' if lang == 'H' else 'Greek Morphhology'       # each as STEPBible spells it
        for line in source(cache, f'step_{name}.txt', STEP + urllib.parse.quote(f'Morphology codes/{name} - Translators Expansion of {what} Codes - STEPBible.org CC BY.txt')).split('\n'):
            f = line.split('\t')
            if len(f) > 1 and f[1].startswith('Function='):
                table[(lang, f[0].strip())] = f[1]

    def fields(lang, code):
        raw = table.get((lang, code), '')
        return {k.strip(): re.sub(r'\s*\(hence.*', '', v).strip().lower() for k, v in (x.split('=', 1) for x in raw.split(';') if '=' in x)}, raw

    def who(d):
        number = (d['person'] + ' person') if d.get('person') else ''
        gender = '' if 'either' in d.get('gender', '') else d.get('gender', '')
        return ' '.join(x for x in (number, d.get('case', ''), gender, d.get('number', '')) if x)

    def hebrew_part(code):
        rest = code[1:]
        if rest[:2] == 'Sp':
            person, gender, count = rest[2:5]
            return 'with “' + (WITH.get(person + count) or WITH[person + gender + count]) + '”'
        if rest in PLAIN:
            return PLAIN[rest]
        d, raw = fields('H', code)
        d = {k.lower(): v for k, v in d.items()}
        if rest[:1] != 'V':
            return ', '.join(x for x in (KIND.get(rest[:2], ''), who(d)) if x)
        act = re.search(r'Stem=([^(;]*)\(hence Action=([^;]*); ?Voice=([^)]*)\)', raw)
        does = [act[2].split('/')[0].lower(), act[3].split('/')[0].lower()] if act else []
        does = [x for x in does if x not in ('simple', 'active')]
        does = ['reflexive'] if 'reflexive' in does else does or ['simple']
        form = d.get('form', '').replace('conjunction+', '')
        return ', '.join(x for x in ('verb', (act[1].strip() if act else d.get('stem', '').title()) + f' ({", ".join(does)})', form, who(d)) if x)

    def greek_word(code):
        d, _ = fields('G', code)
        d = {k.lower(): re.sub(r'2nd (?=aorist|perfect|future|pluperfect)', '', v) for k, v in d.items()}
        d['person'] = re.sub(r' (person|singular)$', '', d.get('person', ''))
        fn = {'particle or disjunctive': 'particle', 'adverb or adverb and particle combined': 'adverb'}.get(d.get('function'), d.get('function', ''))
        how = ' '.join(d[k] for k in ('tense', 'voice', 'mood') if d.get(k) not in (None, '', 'indefinite voice'))
        return ', '.join(x for x in (fn, how, who(d)) if x)

    def whole(lang, code):
        if lang == 'G':
            return sentence(greek_word(code))
        parts = re.sub('Rd(?=/Sp)', 'R', code).split('/')      # "to you" has no article
        return sentence(' + '.join(x for x in (hebrew_part(p if i == 0 else code[0] + p) for i, p in enumerate(parts)) if x))
    return whole


# ── Strong's ────────────────────────────────────────────────────────────────────────────────────────────────────────
def strongs_hebrew(cache):
    t = source(cache, 'strongs-hebrew-dictionary.js', STRONGS + 'hebrew/strongs-hebrew-dictionary.js')
    out = {}
    for k, e in json.loads(t[t.index('{', t.index('var ')):t.rindex('}') + 1]).items():
        said = lambda x: re.sub(r'\s+', ' ', e.get(x) or '').strip()
        out[number(k)] = [said('lemma'), said('pron') or said('xlit'), said('derivation') + ' ' + said('strongs_def'), said('kjv_def')]
    return out


def strongs_greek(cache):
    t = source(cache, 'strongsgreek.xml', STRONGS + 'greek/StrongsGreekDictionaryXML_1.4/strongsgreek.xml')
    entries = dict((int(n), re.sub(r'\s+', ' ', body)) for n, body in re.findall(r'<entry strongs="(\d+)">(.*?)</entry>', t, re.S))
    lemma = {n: m[1] for n, b in entries.items() if (m := re.search(r'<greek [^>]*unicode="([^"]*)"', b))}
    out = {}

    def ref(m):
        n = int(re.search(r'strongs="0*(\d+)"', m[0])[1])
        if 'HEBREW' in m[0] or n > max(entries):                # "compare 5689" of G25 is the Hebrew's: Greek ends at 5624
            return f'H{n}'
        return f'G{n}' + (f' ({lemma[n]})' if n in lemma else '')
    for n, body in entries.items():
        if n not in lemma:
            continue                                            # 2717 and 3203-3302 were never used
        pron = re.search(r'<pronunciation strongs="([^"]*)"', body)
        body = body[body.index('/>', pron.end() if pron else body.index('<greek')) + 2:]
        body = re.sub(r'<see [^>]*/>', '', body)
        body = re.sub(r'<strongsref [^>]*/>', ref, body)
        body = re.sub(r'<(?:greek|latin)[^>]*unicode="([^"]*)"[^>]*/>', r'\1', body)
        said, kjv = body, re.search(r'<kjv_def>(.*?)</kjv_def>(.*)$', body)
        if kjv:
            said = body[:kjv.start()]
        plain = lambda x: re.sub(r'\s+', ' ', re.sub(r'<[^>]*>', '', x)).strip()
        out[n] = [lemma[n], pron[1] if pron else '', plain(said), plain((kjv[1] + kjv[2]) if kjv else '')]
    return out


GREEK = dict(zip('αβγδεζηθικλμνξοπρσςτυφχψω', 'a b g d e z ē th i k l m n x o p r s s t u ph ch ps ō'.split()))


def root_said(lang, root, kjv, heard):
    """How a root is said, in the letters its words are ("shem", for which Strong wrote "shame"). `heard`: a word as it stands in the
    text -> its sound there."""
    if lang == 'G':
        out = ''
        for c, marks in re.findall('([α-ωΑ-Ω])([^α-ωΑ-Ω]*)', unicodedata.normalize('NFD', root)):
            low = GREEK[c.lower()]
            if low == 'g' and out[-1:] == 'g':                  # "aggelos" is said "angelos"
                out = out[:-1] + 'n'
            elif '\u0314' in marks and low == 'r':
                low = 'rh'
            elif '\u0314' in marks:                             # "h" goes before both letters of "hou"
                two = out if len(out) == 1 else ''
                out, low = '', 'h' + two.lower() + low
                c = two if two.isupper() else c
            out += low.capitalize() if c.isupper() else low
        return out
    if re.sub('[^א-ת]', '', root) == 'יהוה':
        return 'YHWH'                                           # its points are those of Adonai
    said = re.sub('[א-ת][^ ־]*', lambda m: spoken(m[0]).replace('å', 'a'), root).replace('־', '-')
    own, short = heard.get(bare(root), ''), lambda x: x.lower().replace('e', '')
    if len(own) < len(said) and short(own) == short(said) and '\u05b0' in unicodedata.normalize('NFD', root):
        said = own                                              # a sheva the text does not sound: "Ninveh"
    return re.sub('(^|[ -])([a-z])', lambda m: m[1] + m[2].upper(), said) if re.match(r'[^a-z]*[A-Z](?![, ])', kjv) else said


def strongs(cache, lang, heard):
    """{number: [the root, how it is said, Strong's entry, the words the King James gives it]}"""
    out = (strongs_hebrew if lang == 'H' else strongs_greek)(cache)
    with open(os.path.join(HERE, 'strongs-mends.tsv'), encoding='utf-8') as f:           # slips of the copy, one by one
        for no, was, now in (x.rstrip('\n').split('\t') for x in f if x[0] == lang):
            e = out[int(no[1:])]
            e[:], was, now = [unicodedata.normalize('NFC', x) for x in e], unicodedata.normalize('NFC', was), unicodedata.normalize('NFC', now)
            if not any(was in x for x in e):
                raise SystemExit(f'strongs-mends.tsv: {no} does not say "{was}"')
            e[:] = [x.replace(was, now, 1) for x in e]
    for e in out.values():
        # the copyists' notes on the words an entry points to: "H1346 (גַּאֲוָה)xlit gaʻăvâh corrected to gaʼăvâh"
        e[2:] = [re.sub(r'(?:lemma [^;]*?corrected to [^;,.)A-Za-z]*|xlit [^;]*?corrected to [^\s;,.)]+)', ' ', x) for x in e[2:]]
        e[2] = re.sub(r'\s*\{([^}]*)\}', r'; \1', re.sub(r'\s+', ' ', e[2])).strip(';:, ').replace('}', '')    # "corresponding to H1 {father}"
        if '[]' in e[2] or e[2].count('[') != e[2].count(']'):
            e[2] = re.sub(r'\s*\[\]|[\[\]]', '', e[2])
        e[3] = re.sub(r'\s*:?--\s*', ', ', e[3])
        e[3] = re.sub(r'(?:\[idiom\]|\[phrase\]|\bX\b|(?<![\w-])\+|[{}]| \[$)\s*', '', e[3]).strip(', ').rstrip('.')
        e[2] = e[2].replace('(before a vowel οὕτως adverb', '(before a vowel) οὕτως; adverb')
        depth, text = 0, ''                                     # a bracket that never opened goes, one still open is closed
        for c in e[2]:
            depth += (c == '(') - (c == ')')
            text, depth = (text, 0) if depth < 0 else (text + c, depth)
        e[2] = text + ')' * depth
        e[2], e[3] = sentence(e[2]), e[3] and e[3] + '.'
        e[:] = [unicodedata.normalize('NFC', re.sub(r'\s+(?=[,;.)])|(?<=\()\s+|;(?=\s*;)', '', x)).replace('|', '/').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>') for x in e]
        e[1] = root_said(lang, e[0], e[3], heard)
    return out


def digits(i):
    return (digits(i // 36) if i > 35 else '') + '0123456789abcdefghijklmnopqrstuvwxyz'[i % 36]


NOTE = '/* From STEPBible.org (Tyndale House, Cambridge), CC BY 4.0, adapted%s: tools/gen-original-words.py. DO NOT EDIT. */\n'
DICTIONARY = "; the entries are Strong's of 1890, from Open Scriptures' copy (the Hebrew one CC BY-SA)"


def js(name, head, obj):
    path = os.path.join(DATA, name)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(NOTE % (DICTIONARY if 'g' in obj else '') + head + json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + ';\n')
    return os.path.getsize(path)


def where():
    """The verses each of Strong's numbers stands in: a line for each number, its verses counted from the Testament's first, each from the
    one before it, in base 36; `c` has how many verses every chapter has."""
    with open(os.path.join(DATA, 'bible-orig.js'), encoding='utf-8') as f:
        src = f.read()
    books = list(json.JSONDecoder().raw_decode(src, src.index('{'))[0])
    for lang, name, these in (('H', 'hebrew', books[:39]), ('G', 'greek', books[39:])):
        chapters, stands, at = {}, collections.defaultdict(list), 0
        for bid in these:
            with open(os.path.join(DATA, f'words-{bid}.js'), encoding='utf-8') as f:
                src = f.read()
            book = json.JSONDecoder().raw_decode(src, src.index(']={') + 2)[0]
            words = [w.split('|')[3] for w in book['w'].split('\n')]
            chapters[bid] = [c.count(';') + 1 for c in book['c']]
            for verse in (v for c in book['c'] for v in c.split(';')):
                for no in {words[int(k, 36)] for k in verse.split(' ')} - {''}:
                    stands[int(no)].append(at)
                at += 1
        lines = [' '.join(digits(v - u) for u, v in zip([0] + stands[n], stands[n])) for n in range(max(stands) + 1)]
        n = js(f'strongs-where-{name}.js', f'(window.STRONGS_WHERE=window.STRONGS_WHERE||{{}}).{lang}=', {'c': chapters, 'v': '\n'.join(lines)})
        print(f'strongs-where-{name}.js: {sum(map(bool, lines))} numbers in {at} verses, {n / 1e6:.2f} MB')


def main(cache):
    with open(os.path.join(DATA, 'bible-kjv.js'), encoding='utf-8') as f:
        src = f.read()
    reference = json.JSONDecoder().raw_decode(src, src.index('{'))[0]
    ids = dict(zip(USFM, reference))
    spell = grammar(cache)
    words = {**hebrew(cache), **greek(cache)}
    edition, size, total = {}, 0, collections.Counter()
    said = {'H': collections.OrderedDict(), 'G': collections.OrderedDict()}       # grammar in words -> its number
    count = collections.Counter()                                                 # how often each of Strong's numbers stands
    heard = {}                                                                    # a word as it stands -> its sound there
    for book in USFM:
        lang, bid = ('G' if book in USFM[39:] else 'H'), ids[book]
        rows, forms = [], collections.Counter()
        edition[bid] = {}
        for c, kjv in reference[bid].items():
            edition[bid][c] = []
            rows.append([])
            for v in kjv:
                verse = words.get((book, int(c), v['n']))
                if not verse:
                    raise SystemExit(f'{bid} {c}:{v["n"]}: no words')
                line, keys = '', []
                for word, sound, english, n, code in verse:
                    heard[word.strip('־')] = sound
                    line += word + ('' if word.endswith('־') else ' ')
                    keys.append('|'.join((word, sound, english, str(n or ''), str(said[lang].setdefault(spell(lang, code), len(said[lang]))))))
                    if n:
                        count[(lang, n)] += 1
                forms.update(keys)
                rows[-1].append(keys)
                edition[bid][c].append({'n': v['n'], 'text': line.strip()})
                total[lang] += len(keys)
        order = {k: i for i, (k, _) in enumerate(forms.most_common())}
        size += js(f'words-{bid}.js', f'(window.ORIGINAL_WORDS=window.ORIGINAL_WORDS||{{}})["{bid}"]=',
                   {'w': '\n'.join(order), 'c': [';'.join(' '.join(digits(order[k]) for k in v) for v in ch) for ch in rows]})
    print(f'words: {total["H"]} Hebrew, {total["G"]} Greek, {len(words)} verses, {size / 1e6:.1f} MB in {len(USFM)} files')
    print(f'bible-orig.js: {js("bible-orig.js", "var BIBLE_ORIG = ", edition) / 1e6:.1f} MB')
    subprocess.run(['node', os.path.join(HERE, 'bible-mends.mjs'), 'orig'], check=True)      # the words marks were made on before
    for lang, name in (('H', 'strongs-hebrew.js'), ('G', 'strongs-greek.js')):
        book = strongs(cache, lang, heard)
        missing = sorted(n for g, n in count if g == lang and n not in book)
        entries = ['|'.join([*book.get(n, ['', '', '', '']), str(count[(lang, n)] or '')]).rstrip('|') for n in range(max(book) + 1)]
        n = js(name, f'(window.STRONGS=window.STRONGS||{{}}).{lang}=', {'g': list(said[lang]), 'e': '\n'.join(entries)})
        print(f'{name}: {len(book)} entries, {len(said[lang])} grammar lines, {n / 1e6:.2f} MB; numbers with no entry: {missing[:20]}')
    where()


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description="Build the Hebrew and Greek word files and Strong's dictionary.")
    ap.add_argument('--cache', default=os.path.join(HERE, '_bibles-cache'))
    ap.add_argument('--where', action='store_true', help='only the verses each number stands in, from the word files that are here')
    args = ap.parse_args()
    where() if args.where else main(args.cache)
