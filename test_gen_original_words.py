"""The accents of the Greek New Testament (tools/gen-original-words.py): each word's fits the words beside it.

Scrivener's order is not the table's, and many a word stood here with the accent it had beside another (2026-12-31).
"""
import importlib.util
import json
import os
import re
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, 'app', 'src', 'main', 'assets', 'src', 'data')
spec = importlib.util.spec_from_file_location('gen_original_words', os.path.join(HERE, 'tools', 'gen-original-words.py'))
gen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gen)
NEW = 'matthew-plain mark luke john acts romans 1corinthians 2corinthians galatians ephesians philippians colossians 1thessalonians ' \
      '2thessalonians 1timothy 2timothy titus philemon hebrews james 1peter 2peter 1john 2john 3john jude revelation'.split()
MARK = re.compile('[.;·,]$')


def said(line, by_hand=(), who=()):
    """'αὐτὸς ἐστιν' as `accents` has it. The article, "in", "if", "not" have their numbers, and the words of `who` that of τίς."""
    numbers = {'ὁ': 3588, 'οὐ': 3756, 'οὐκ': 3756, 'εἰ': 1487, 'ἐν': 1722}
    words = [(MARK.sub('', w), (MARK.findall(w) or [''])[0]) for w in line.split(' ')]
    return ' '.join(gen.accents([(w, mark, 5101 if w in who else numbers.get(w, 1), False, w in by_hand) for w, mark in words]))


class Accents(unittest.TestCase):
    def test_up_before_a_mark_and_down_inside_a_sentence(self):
        self.assertEqual(said('ὁ θεός αὐτὸς, καὶ λαὸς.'), 'ὁ θεὸς αὐτός, καὶ λαός.')
        self.assertEqual(said('τί καὶ τίς οἶδεν', who=('τί', 'τίς')), 'τί καὶ τίς οἶδεν')
        self.assertEqual(said('ἱνατί ὑμεῖς'), 'ἱνατί ὑμεῖς')

    def test_a_word_that_leans_gives_its_accent_to_the_one_before(self):
        self.assertEqual(said('αὐτὸς ἐστὶν ὁ'), 'αὐτός ἐστιν ὁ')
        self.assertEqual(said('ἄνθρωπος τὶς'), 'ἄνθρωπός τις')
        self.assertEqual(said('οἶκος μου'), 'οἶκός μου')
        self.assertEqual(said('εἰ τις ἐστιν'), 'εἴ τίς ἐστιν')
        self.assertEqual(said('φωνῶν ἐστὶν'), 'φωνῶν ἐστιν')

    def test_and_keeps_it_where_it_has_nothing_to_lean_on(self):
        self.assertEqual(said('λόγος ἐστιν ὁ'), 'λόγος ἐστὶν ὁ')
        self.assertEqual(said('τίνες εἰσιν οἱ', who=('τίνες',)), 'τίνες εἰσὶν οἱ')
        self.assertEqual(said('οὐκ ἐστιν'), 'οὐκ ἔστιν')
        self.assertEqual(said('οὐκ εἰσιν ὁ'), 'οὐκ εἰσὶν ὁ')
        self.assertEqual(said('ἀπολείπεται τινὰς εἰσελθεῖν', by_hand=('τινὰς',)), 'ἀπολείπεται τινὰς εἰσελθεῖν')

    def test_what_nothing_leans_on_any_more_loses_its_second_accent(self):
        self.assertEqual(said('ἐπέθηκέν ἐπὶ'), 'ἐπέθηκεν ἐπὶ')
        self.assertEqual(gen.accents([('εἴ', '', 1487, False, False), ('δὲ', '', 1161, False, False)]), ['εἰ', 'δὲ'])

    def test_a_stressed_word_stays_as_it_is(self):
        self.assertEqual(said('καὶ σοί Ἰησοῦ,'), 'καὶ σοὶ Ἰησοῦ,')
        self.assertEqual(said('οὒ οὔ·'), 'οὒ οὔ·')

    def test_two_vowels_with_two_dots_are_two_syllables(self):
        self.assertEqual(said('παρὰ Κάϊν προσήνεγκεν'), 'παρὰ Κάϊν προσήνεγκεν')
        self.assertEqual(said('ἰσχύϊ καὶ'), 'ἰσχύϊ καὶ')

    def test_a_word_of_two_has_its_own_number_and_the_grammar_that_says_more(self):
        self.assertEqual(gen.numbered('κἀκεῖνος', 'G2532=CONJ + G1565=D-NSM'), ('G2548', 'D-NSM'))
        self.assertEqual(gen.numbered('κἀγὼ', 'G1473=P-1NS + G2532=CONJ'), ('G2504', 'P-1NS'))
        self.assertEqual(gen.numbered('ὑπερλίαν', 'G5228=PREP + G3029=ADV'), ('G5228', 'ADV'))
        self.assertEqual(gen.numbered('λόγος', 'G3056=N-NSM'), ('G3056', 'N-NSM'))
        self.assertEqual(gen.numbered('εἰς τὸ', 'G1519=PREP + G3588=T-ASN'), ('G1519', 'PREP'))


class TheGreekHere(unittest.TestCase):
    """The files as they ship: were a word's accent wrong beside its neighbors, the rules would change it."""

    def test_every_accent_fits_the_words_beside_it(self):
        with open(os.path.join(HERE, 'tools', 'greek-words.tsv'), encoding='utf-8') as f:
            hand = {MARK.sub('', row[1]) for row in (x.rstrip('\n').split('\t') for x in f) if len(row) > 1 and row[0] not in '#*'}
        wrong, words = [], 0
        for book in NEW:
            with open(os.path.join(DATA, f'words-{book}.js'), encoding='utf-8') as f:
                src = f.read()
            data = json.JSONDecoder().raw_decode(src, src.index(']={') + 2)[0]
            table = [w.split('|') for w in data['w'].split('\n')]
            for c, chapter in enumerate(data['c'], 1):
                for v, keys in enumerate(chapter.split(';'), 1):
                    line = [table[int(k, 36)] for k in keys.split(' ')]
                    parts = [(MARK.sub('', w[0]), (MARK.findall(w[0]) or [''])[0], int(w[3] or 0)) for w in line]
                    now = gen.accents([(w, mark, no, False, w in hand) for w, mark, no in parts])
                    words += len(line)
                    wrong += [f'{book} {c}:{v} {w[0]}, not {n}' for w, n in zip(line, now) if w[0] != n]
        self.assertGreater(words, 140_000)
        self.assertEqual(wrong, [])


if __name__ == '__main__':
    unittest.main()
