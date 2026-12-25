#!/usr/bin/env python3
"""The Hebrew and Greek of every verse, word by word, with Strong's dictionary (2026-12-23).

Writes, under app/src/main/assets/src/data/ (all lazy, never precached):
  bible-orig.js           BIBLE_ORIG: the Hebrew Old Testament and the Greek New Testament as one more edition
  words-<book>.js         ORIGINAL_WORDS[<book>]: each verse's words with their sound, their English here, their
                          Strong's number and their grammar (66 files; one is read when a reader first asks in that book)
  strongs-hebrew.js, strongs-greek.js   STRONGS.H / STRONGS.G: Strong's entry for each number, and the grammar spelled out

Sources, kept in tools/_bibles-cache (git-ignored) once fetched:
  TAHOT, TAGNT, TEHMC, TEGMC  STEPBible.org (Tyndale House, Cambridge), CC BY 4.0. The Hebrew is the Leningrad Codex as
                    read aloud (qere). TAGNT marks every Greek word by the texts that have it.
  strongs-hebrew-dictionary.js, strongsgreek.xml     Strong's dictionaries (1890) as Open Scriptures keeps them: the
                    Hebrew CC BY-SA, the Greek public domain (its JSON copy lost the Greek words inside the entries)
  *.UTR             Robinson's parsed Textus Receptus (byztxt), public domain
The credits are on the Credits page (AboutScreen.jsx).

THE GREEK IS THE RECEIVED TEXT, which the NKJV and the KJV translate: of TAGNT's words, those the Textus Receptus has,
in its form where the manuscripts differ, in the order Robinson's Textus Receptus has them. Words only the older
manuscripts have are left out, and so are the printed notes at the end of the letters ("written from Philippi").
THE HEBREW leaves out the words TAHOT supplies from the Greek (Genesis 4:8), and the cantillation marks: they are for
chanting, and many phones stack them wrongly. The vowels stay.
Verses stand at the KJV's numbers (TAHOT and TAGNT carry both); a Psalm's title goes in front of its verse 1.

Usage: python tools/gen-original-words.py [--cache DIR]
"""
import argparse
import collections
import difflib
import json
import os
import re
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
    """'[is] shepherd/ my' -> '[is] my shepherd': Hebrew puts "my" behind its noun, and Aramaic "the"."""
    return re.sub(r'\[the\]\s*', '', m[1]) + m[3] + ' ' + m[2].strip()


def gloss(s, code=''):
    """The English of one word in its verse: '[the] beginning', without the marks for words English leaves out."""
    s = re.sub(r'<[^>]*>|[<>]', '', s).replace('|', ' ')
    s = re.sub(r'^\s*[\[{(][\d.]+[\]})]\s*', '', s)               # "[13] Greet": the other verse number
    her = '|her' if re.search(r'/?[NA][^/]*/Sp3fs', code) else ''                                   # else "he saw / her"
    s = re.sub(rf'((?:\[[^\]]*\]\s*)*)([^/]+)/\s*(the|my|your|his|its|our|their{her})\s*$', whose, s, flags=re.I).replace('/', ' ')
    if '¿' in s:                                                # the Hebrew word begins with the sign of a question
        s = s.replace('¿', '').rstrip(' ?') + '?'
    return re.sub(r'\s+', ' ', s).strip()


# ── Hebrew ──────────────────────────────────────────────────────────────────────────────────────────────────────────
def latin(sound):
    """A sound in plain letters, without the marks of a word cut short ("ap᾽" for "apo")."""
    return re.sub(r"[^A-Za-zĀāĒēĪīŌōŪū' -]", '', sound.replace('ă', 'a')).strip("' -")


def aloud(sound, english):
    """'be./re.Shit' -> 'bereshit', 'la./Yah.weh' -> 'laYahweh': TAHOT's syllables run together, a name with its capital."""
    out, said = '', english.split('/')
    for i, part in enumerate(re.split(r'[/\\]', sound)):
        part = part.replace('.', '').strip().lower()
        name = re.search(r'\b(?!I\b)[A-Z]', said[i]) if i < len(said) else None
        out += re.sub('[a-z]', lambda m: m[0].upper(), part, count=1) if name else part
    return latin(out)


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
                (word.replace(' ', '\u00a0'), aloud(f[2], f[3]), gloss(f[3], morph), number(root[1]) if root and number(root[1]) < 9000 else 0, morph))
    return verses


# Greek numbers STEPBible adds past Strong's last (5624), each to the Strong's entry that covers the word
RENUMBERED = {6013: 1081, 6031: 1650, 6053: 2736, 6063: 1492, 6083: 4894, 6094: 3166}


# ── Greek ───────────────────────────────────────────────────────────────────────────────────────────────────────────
ASCII = dict(zip('αβγδεζηθικλμνξοπρστυφχψως', 'abgdezhqiklmnxoprstufcywv'))


def letters(s):
    s = unicodedata.normalize('NFD', s.lower())
    return re.sub('s$', 'v', ''.join(ASCII.get(c, '') for c in s))


def robinson(cache):
    """Robinson's Textus Receptus: {(book, ch, v): [word in his ASCII letters]}, Scrivener's reading where it gives two."""
    out = {}
    for name, book in zip(UTR, USFM[39:]):
        key, side = None, 0
        for t in source(cache, f'{name}.UTR', f'{ROBINSON}{name}.UTR').split():
            m = re.match(r'^\(?(\d+):(\d+)\)?$', t)
            if m:
                key, side = (book, int(m[1]), int(m[2])), 0
                out.setdefault(key, [])
            elif t == '|':
                side = (side + 1) % 3
            elif side != 1 and key and re.match(r'^[a-z]+$', t):
                out[key].append(t)
    out[('REV', 13, 1)] = out.pop(('REV', 12, 18)) + out[('REV', 13, 1)]      # numbered as the KJV numbers them
    out[('3JN', 1, 14)] += out.pop(('3JN', 1, 15))
    return out


def in_order(words, order):
    """The verse's words as the Textus Receptus orders them. A word it spells its own way ("eipon" for "eipan") takes the
    free place nearest to it; one it lacks stays behind the word before it."""
    have = [letters(w[0]) for w in words]
    if have == order:
        return words
    place = {}
    for a, b, n in difflib.SequenceMatcher(None, have, order, autojunk=False).get_matching_blocks():
        place.update((a + k, b + k) for k in range(n))
    free = [j for j in range(len(order)) if j not in place.values()]
    for alike in (lambda j, i: order[j] == have[i],
                  lambda j, i: abs(j - i) < 5 and difflib.SequenceMatcher(None, order[j], have[i]).ratio() > .6):
        for i in range(len(have)):
            j = None if i in place else next((j for j in sorted(free, key=lambda j: abs(j - i)) if alike(j, i)), None)
            if j is not None:
                place[i] = j
                free.remove(j)
    at, last = [], -1.0
    for i in range(len(words)):
        last = place[i] if i in place else last + .001
        at.append(last)
    return [words[i] for i in sorted(range(len(words)), key=lambda i: (at[i], i))]


def greek(cache):
    verses, only = collections.OrderedDict(), {}
    for part in ('Mat-Jhn', 'Act-Rev'):
        text = source(cache, f'step_TAGNT_{part}.txt', STEP + urllib.parse.quote(f'Translators Amalgamated OT+NT/TAGNT {part} - Translators Amalgamated Greek NT - STEPBible.org CC-BY.txt'))
        for line in text.split('\n'):
            m = ROW.match(line)
            if not m:
                continue
            f, kind = line.split('\t'), m[9]
            outside, inside = re.sub(r'\([^)]*\)', '', kind), ''.join(re.findall(r'\(([^)]*)\)', kind))
            g = re.match(r'(.*?)\s*\(([^)]*)\)\s*$', f[1])
            word, sound, english, parts = (g[1] if g else f[1]), (g[2] if g else ''), f[2], f[3]
            if not re.search('[Kk]', outside):
                if not re.search('[Kk]', inside):
                    continue                                    # not in the Received Text
                for other in f[6].split(' ¦ '):                 # its own form there
                    a = re.match(r'\s*(.+?) \((?:\w=)?([^)]*)\) (.*?) - (G\d.*?) in: (.*)$', other)
                    if a and 'TR' in a[5] and number(a[4]) < 9000:      # not a number it writes in letters (Revelation 7:4)
                        end = re.search(r'[,.;·]$', word.replace('¶', '').strip())
                        word, sound, english, parts = a[1] + (end[0] if end else ''), a[2], a[3], a[4]
                        break
            tag, _, code = re.split(r'\s*\+\s*', parts)[0].partition('=')
            key = (m[1].upper(), int(m[6] or m[2]), int(m[7] or m[3]))
            word = unicodedata.normalize('NFC', re.sub(r'[¶¬\[\]]', '', word)).strip()     # marks of the printed editions
            if '\u0314' in unicodedata.normalize('NFD', word)[:5] and not re.match('[HhRr]', sound):     # a rough breathing: "hina"
                sound = ('H' + sound.lower()) if sound[:1].isupper() else 'h' + sound
            verses.setdefault(key, []).append((word.replace(' ', '\u00a0'), latin(sound), gloss(english), RENUMBERED.get(number(tag), number(tag)), code))
            only.setdefault(key, []).append(not re.search('[NnOo]', kind))
    # the printed note at the end of a letter: the last words, in the Received Text alone, from "to the ..." on
    for key, alone in only.items():
        words = verses[key]
        n = next((i for i in range(len(words)) if all(alone[i:]) and words[i][3] == 4314), None)
        if n and len(words) - n > 3:
            verses[key] = words[:n]
    order = robinson(cache)
    verses = collections.OrderedDict((k, in_order(w, order[k])) for k, w in verses.items())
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
        how = ' '.join(d[k] for k in ('tense', 'voice', 'mood') if d.get(k))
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


def strongs(cache, lang):
    """{number: [the root, how it is said, Strong's entry, the words the King James gives it]}"""
    out = (strongs_hebrew if lang == 'H' else strongs_greek)(cache)
    for e in out.values():
        e[2] = re.sub(r'\s*\{([^}]*)\}', r'; \1', re.sub(r'\s+', ' ', e[2])).strip(';:, ').replace('}', '')    # "corresponding to H1 {father}"
        e[2] = re.sub(r'lemma [^;]* corrected to [^;]*', '', e[2])                      # and a few slips of the copy
        if '[]' in e[2] or e[2].count('[') != e[2].count(']'):
            e[2] = re.sub(r'\s*\[\]|[\[\]]', '', e[2])
        e[3] = re.sub(r'\s*:?--\s*', ', ', e[3])
        e[3] = re.sub(r'(?:\[idiom\]|\[phrase\]|\bX\b|(?<![\w-])\+|[{}]| \[$)\s*', '', e[3]).strip(', ').rstrip('.')
        e[2] = e[2].replace('(before a vowel οὕτως adverb', '(before a vowel) οὕτως; adverb')
        e[2] += ')' * (e[2].count('(') - e[2].count(')'))
        e[2], e[3] = sentence(e[2]), e[3] and e[3] + '.'
        e[:] = [unicodedata.normalize('NFC', re.sub(r'\s+(?=[,;.])', '', x)).replace('|', '/').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>') for x in e]
    return out


NOTE = '/* From STEPBible.org (Tyndale House, Cambridge), CC BY 4.0, adapted%s: tools/gen-original-words.py. DO NOT EDIT. */\n'
DICTIONARY = "; the entries are Strong's of 1890, from Open Scriptures' copy (the Hebrew one CC BY-SA)"


def js(name, head, obj):
    path = os.path.join(DATA, name)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(NOTE % (DICTIONARY if name.startswith('strongs') else '') + head + json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + ';\n')
    return os.path.getsize(path)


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
                    line += word + ('' if word.endswith('־') else ' ')
                    keys.append('|'.join((word, sound, english, str(n or ''), str(said[lang].setdefault(spell(lang, code), len(said[lang]))))))
                    if n:
                        count[(lang, n)] += 1
                forms.update(keys)
                rows[-1].append(keys)
                edition[bid][c].append({'n': v['n'], 'text': line.strip()})
                total[lang] += len(keys)
        order = {k: i for i, (k, _) in enumerate(forms.most_common())}
        digits = lambda i: (digits(i // 36) if i > 35 else '') + '0123456789abcdefghijklmnopqrstuvwxyz'[i % 36]
        size += js(f'words-{bid}.js', f'(window.ORIGINAL_WORDS=window.ORIGINAL_WORDS||{{}})["{bid}"]=',
                   {'w': '\n'.join(order), 'c': [';'.join(' '.join(digits(order[k]) for k in v) for v in ch) for ch in rows]})
    print(f'words: {total["H"]} Hebrew, {total["G"]} Greek, {len(words)} verses, {size / 1e6:.1f} MB in {len(USFM)} files')
    print(f'bible-orig.js: {js("bible-orig.js", "var BIBLE_ORIG = ", edition) / 1e6:.1f} MB')
    for lang, name in (('H', 'strongs-hebrew.js'), ('G', 'strongs-greek.js')):
        book = strongs(cache, lang)
        missing = sorted(n for g, n in count if g == lang and n not in book)
        entries = ['|'.join([*book.get(n, ['', '', '', '']), str(count[(lang, n)] or '')]).rstrip('|') for n in range(max(book) + 1)]
        n = js(name, f'(window.STRONGS=window.STRONGS||{{}}).{lang}=', {'g': list(said[lang]), 'e': '\n'.join(entries)})
        print(f'{name}: {len(book)} entries, {len(said[lang])} grammar lines, {n / 1e6:.2f} MB; numbers with no entry: {missing[:20]}')


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description="Build the Hebrew and Greek word files and Strong's dictionary.")
    ap.add_argument('--cache', default=os.path.join(HERE, '_bibles-cache'))
    main(ap.parse_args().cache)
