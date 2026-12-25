"""test_fetch_answers.py — the Answers converter's two guards (2026-09-25, improvement sweep n5-04 / n5-08).

Stdlib unittest, no network: the converter module is loaded from tools/fetch-answers.py and its
pure pieces are exercised directly.

  n5-08  paragraph_shifts(): highlights key on a paragraph's INDEX (wtlb:<id>:<n>), so a
         regeneration that inserts or drops a paragraph above a reader's mark moves the mark onto
         other words. c62 did it to Regarding Spiritual Gifts from paragraph 88 on and only a
         screenshot caught it; the converter now refuses to write such a file without
         --accept-shift. In-place edits and changes after the last kept paragraph move nothing.
  n5-04  Matcher.blessed_by_lines(): a bare The_Blessed link resolved to the Introduction every
         time; the entry holding the passage's lines wins now.
  aogcg  (2026-10-19, phase 1a) the scripture links the old converter dropped (2-peter after a book,
         passage.aspx, 1Co), the redirect loop guard, the refusal rule (a shipped paragraph may only
         gain {{ref:}} markers), locate_tokens / UTF-16 offsets, and the sidecars blocks_to_paragraphs
         records beside text that carries no new markup. Round 1 fixes: the refusal rule takes only the
         emphasis pair a marker closed and reopened (an empty "__" / "****" elsewhere is a change), and
         a "_" inside a web address prints as "%5F", not "‗" (Main Page :4).

Run: py -3.13 -m unittest test_fetch_answers
"""
import importlib.util
import json
import os
import tempfile
import unittest
import urllib.parse

_HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('fetch_answers', os.path.join(_HERE, 'tools', 'fetch-answers.py'))
fa = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(fa)


def _entry(eid, texts):
    return {'id': eid, 'paragraphs': [{'align': 'justify', 'text': t} for t in texts]}


def _write_answers(path, entries):
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('// GENERATED\nvar ANSWERS = [\n')
        for i, e in enumerate(entries):
            f.write(json.dumps(e, ensure_ascii=False) + (',\n' if i < len(entries) - 1 else '\n'))
        f.write('];\n')


class ParagraphShifts(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.path = os.path.join(self.dir, 'answers.js')
        _write_answers(self.path, [
            _entry('gifts', ['=Heading=\nFor as in one body', 'b', 'c', 'd']),
            _entry('prayer', ['p0', 'p1', 'p2']),
        ])

    def test_an_inserted_paragraph_above_kept_ones_is_a_shift(self):
        # The c62 shape: a raw heading that shared a paragraph splits in two, so b, c, d move down.
        now = [_entry('gifts', ['**Heading**', 'For as in one body', 'b', 'c', 'd']), _entry('prayer', ['p0', 'p1', 'p2'])]
        shifts = fa.paragraph_shifts(self.path, now)
        self.assertEqual(shifts, [('gifts', 1, 2, 3)])

    def test_edits_in_place_and_a_dropped_tail_are_not(self):
        now = [_entry('gifts', ['**Heading**', 'b', 'c']),   # paragraph 0 edited, "d" dropped from the end
               _entry('prayer', ['p0', 'p1 edited', 'p2'])]
        self.assertEqual(fa.paragraph_shifts(self.path, now), [])

    def test_a_new_topic_or_no_file_is_not(self):
        self.assertEqual(fa.paragraph_shifts(self.path, [_entry('new', ['x'])]), [])
        self.assertEqual(fa.paragraph_shifts(os.path.join(self.dir, 'absent.js'), [_entry('gifts', ['z'])]), [])


class BlessedByLines(unittest.TestCase):
    def setUp(self):
        blessed = {'volKey': 'blessed', 'label': 'The Blessed', 'registryLabel': 'The Blessed', 'kind': 'blessed', 'entries': [
            {'id': 'introduction', 'title': 'Introduction', 'text': 'Blessed are those who hear My voice.'},
            {'id': 'walk', 'title': 'Blessed Are Those Who Walk in My Ways',
             'text': 'Blessed are those who walk in My ways,\nFor they shall inherit the earth.\n_Keep My commandments_ always.'},
        ]}
        self.m = fa.Matcher([blessed])

    def test_the_entry_holding_the_passage_wins(self):
        hit = self.m.blessed_by_lines(['"Blessed are those who walk in My ways,\nfor they shall inherit the earth."'])
        self.assertEqual(hit[1]['id'], 'walk')
        got = self.m.match('https://www.thevolumesoftruth.com/The_Blessed', ['Keep My commandments always.'])
        self.assertEqual(got['title'], 'Blessed Are Those Who Walk in My Ways')

    def test_no_match_falls_back_to_the_introduction(self):
        got = self.m.match('https://www.thevolumesoftruth.com/The_Blessed', ['Words that appear nowhere at all.'])
        self.assertEqual(got['title'], 'Introduction')
        got = self.m.match('https://www.thevolumesoftruth.com/The_Blessed')
        self.assertEqual(got['title'], 'Introduction')


def _stats():
    """The counters convert_page's pieces write to (main() builds the same dict)."""
    import collections
    return {'refs': 0, 'refs_unparsed': [], 'ref_words_kept': 0, 'topic_links': 0, 'html_headings': 0,
            'attr_wording': collections.Counter(), 'attr_nonstd': [], 'refmeta_versions': collections.Counter(),
            'locate_miss': 0, 'u_runs': 0, 'bare_orphans': 0, 'section_unmatched': [], 'tvot_external': collections.Counter()}


class ScriptureLinks(unittest.TestCase):
    """aogcg phase 1a (2026-10-19): the passages the site links and the old converter dropped. Each of
    these is one of the 15 shipped paragraphs that now gains a {{ref:}} marker in place."""

    def test_a_numbered_book_after_another_book_starts_a_new_ref(self):
        # "psalm 56:5; 2-peter 3:16": "2-peter" begins with a digit, so the old splitter read it as a
        # verse of Psalm 56 and canon_refs threw the part away (eight paragraphs lost 2 Peter 3:16).
        self.assertEqual(fa.split_query_refs('psalm 56:5; 2-peter 3:16'), ['Psalm 56:5', '2 Peter 3:16'])
        self.assertEqual(fa.split_query_refs('Psalms 56:5; 2 Peter 3:16'), ['Psalm 56:5', '2 Peter 3:16'])
        # A verse list after a book still inherits it.
        self.assertEqual(fa.split_query_refs('John 3:16,18'), ['John 3:16', 'John 3:18'])
        self.assertEqual(fa.split_query_refs('2 Kings 19:28,Isaiah 37:29'), ['2 Kings 19:28', 'Isaiah 37:29'])

    def test_biblestudytools_passage_aspx(self):
        url = 'http://www.biblestudytools.com/gnt/john/passage.aspx?q=john+15:1-14'
        self.assertEqual(fa.refs_from_url(url, {}), ['John 15:1-14'])
        self.assertEqual(fa.ref_version(url), 'GNT')
        # Reached through bit.ly, as the site links it.
        self.assertEqual(fa.refs_from_url('http://bit.ly/2Exj0D9', {'http://bit.ly/2Exj0D9': url}), ['John 15:1-14'])

    def test_bible_gateway_abbreviations(self):
        url = 'https://www.biblegateway.com/passage/?search=1Co+5:7-8&version=NKJV'
        self.assertEqual(fa.refs_from_url(url, {}), ['1 Corinthians 5:7-8'])
        self.assertEqual(fa.ref_version(url), 'NKJV')

    def test_a_keyword_search_is_not_a_citation(self):
        self.assertFalse(fa.is_scripture_host('https://www.biblegateway.com/quicksearch/?quicksearch=sabbath', {}))
        self.assertTrue(fa.is_scripture_host('https://www.biblegateway.com/passage/?search=Isaiah%2064%3A5-6&version=NKJV', {}))


class Redirects(unittest.TestCase):
    def test_a_chain_is_followed_to_its_end(self):
        self.assertEqual(fa.follow_redirects('A', {'A': 'B', 'B': 'C'}), 'C')
        self.assertEqual(fa.follow_redirects('X', {'A': 'B'}), 'X')

    def test_a_loop_stops(self):
        self.assertIn(fa.follow_redirects('A', {'A': 'B', 'B': 'A'}), ('A', 'B'))


class RefusalRule(unittest.TestCase):
    """A regeneration may change a shipped paragraph only by inserting {{ref:}} markers into it."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.path = os.path.join(self.dir, 'answers.js')
        _write_answers(self.path, [
            _entry('holy', ['Christ, our _Passover Covenant of old_.', 'Keep the feast{{ref:John 3:16}}.', 'c']),
        ])

    def _now(self, texts, eid='holy'):
        return [_entry(eid, texts)]

    def test_without_refs_closes_the_run_a_marker_split(self):
        self.assertEqual(fa.without_refs('_Covenant_{{ref:1 Corinthians 5:7-8}}_ of old_'), '_Covenant of old_')
        self.assertEqual(fa.without_refs('**a**{{ref:John 1:1}}** b**'), '**a b**')
        self.assertEqual(fa.without_refs('**_a_**{{ref:John 1:1}}**_ b_**'), '**_a b_**')
        # Several markers in a row close and reopen the run once.
        self.assertEqual(fa.without_refs('_a_{{ref:John 1:1}}{{ref:John 1:2}}_ b_'), '_a b_')

    def test_without_refs_takes_only_the_pair_around_a_marker(self):
        # A run that ends at a marker and a different one that starts after it stay as written.
        self.assertEqual(fa.without_refs('_a_{{ref:John 1:1}} **b**'), '_a_ **b**')
        self.assertEqual(fa.without_refs('_a_{{ref:John 1:1}}**b**'), '_a_**b**')
        # An empty pair away from any marker is part of the words, not the marker's.
        self.assertEqual(fa.without_refs('a __ b****{{ref:John 1:1}}'), 'a __ b****')

    def test_an_empty_pair_added_anywhere_else_is_refused(self):
        # The old rule dropped every "__" and "****" in the paragraph, so this passed as a ref insertion.
        changed, problems, _f, _s = fa.text_changes(self.path, self._now([
            'Christ, our _Passover Covenant of old_.', 'Keep the ****feast{{ref:John 3:16}}{{ref:2 Peter 3:16}}.', 'c']))
        self.assertEqual(changed, [])
        self.assertEqual([p.split()[:2] for p in problems], [['TEXT', 'holy:1']])

    def test_an_inserted_marker_is_the_only_change_allowed(self):
        changed, problems, fields, _size = fa.text_changes(self.path, self._now([
            'Christ, our _Passover Covenant_{{ref:1 Corinthians 5:7-8}}_ of old_.',
            'Keep the feast{{ref:John 3:16}}{{ref:2 Peter 3:16}}.', 'c']))
        self.assertEqual(problems, [])
        self.assertEqual(changed, [('holy', 0, ['1 Corinthians 5:7-8']), ('holy', 1, ['2 Peter 3:16'])])
        self.assertEqual(fields, [])

    def test_a_word_change_a_lost_marker_and_a_new_paragraph_are_refused(self):
        _c, problems, _f, _s = fa.text_changes(self.path, self._now([
            'Christ, our _Passover Covenant of old_!', 'Keep the feast.', 'c', 'd']))
        kinds = sorted(p.split()[0] for p in problems)
        self.assertEqual(kinds, ['LEN', 'TEXT', 'TEXT'])

    def test_only_the_main_page_may_join_and_nothing_may_leave(self):
        _c, problems, _f, _s = fa.text_changes(self.path, self._now(['x'], eid='other'))
        self.assertEqual(sorted(p.split()[0] for p in problems), ['GONE', 'NEW'])
        _c, problems, _f, _s = fa.text_changes(self.path, [
            _entry('holy', ['Christ, our _Passover Covenant of old_.', 'Keep the feast{{ref:John 3:16}}.', 'c']),
            _entry(fa.MAIN_ID, ['Main'])])
        self.assertEqual(problems, [])


    def test_a_blocks_id_is_not_a_change(self):
        _write_answers(self.path, [dict(_entry('t', []), paragraphs=[{'align': 'left', 'text': 'x', 'bid': 7}])])
        now = [dict(_entry('t', []), paragraphs=[{'align': 'left', 'text': 'x'}])]
        self.assertEqual(fa.text_changes(self.path, now)[:2], ([], []))


class OnlyTheChangedPages(unittest.TestCase):
    """--changed: a change is taken in a listed topic, refused in any other, and a topic gone is always refused."""

    def setUp(self):
        self.path = os.path.join(tempfile.mkdtemp(), 'answers.js')

    def test_a_listed_topic_may_change_and_no_other(self):
        problems = ['TEXT a:3\n      was x\n      now y', 'LEN a 3 -> 4', 'NEW b (only x may be added)']
        self.assertEqual(fa.outside({'a', 'b'}, [('a', 1, ['John 3:16'])], problems, [('a', 1, 2, 5)]), [])
        self.assertEqual(fa.outside({'b'}, [('a', 1, ['John 3:16'])], problems, [('a', 1, 2, 5)]),
                         ['TEXT a:3', 'LEN a 3 -> 4', 'MOVED a', 'REF a:1'])
        self.assertEqual(fa.outside({'a'}, [], ['GONE a'], []), ['GONE a'])

    def test_a_source_line_follows_a_renamed_letter_in_any_topic(self):
        _write_answers(self.path, [_entry('t', ['~ [From “The Old Name” ~ Volume 3]'])])
        _c, problems, _f, _s = fa.text_changes(self.path, [_entry('t', ['~ [From “The New Name” ~ Volume 3]'])])
        self.assertEqual(fa.outside(set(), [], problems, [], ['The New Name']), [])
        self.assertEqual(fa.outside(set(), [], problems, [], ['Another']), ['TEXT t:0'])


class BarePageNames(unittest.TestCase):
    def test_a_bare_page_is_the_letter_whatever_the_collections_order(self):
        """An entry of Words To Live By has no page of its own, so /Devotion is the letter "Devotion"."""
        row = lambda key, kind: {'volKey': key, 'label': key, 'registryLabel': key, 'kind': kind, 'entries': [{'id': 'devotion', 'title': 'Devotion'}]}
        m = fa.Matcher([row('wtlb1', 'wtlb'), row('flock', 'letters')])
        self.assertEqual(m.match('https://www.thevolumesoftruth.com/Devotion')['volKey'], 'flock')
        self.assertEqual(m.match('https://www.thevolumesoftruth.com/Words_To_Live_By:_Part_One#Devotion')['volKey'], 'wtlb1')


class LocateTokens(unittest.TestCase):
    def test_every_span_holds_its_own_words(self):
        tokens = [('t', 'Hear ', ''), ('t', 'My_words', 'b'), ('ref', 'John 3:16'), ('t', ' and\nmore  here', ''),
                  ('t', '', '')]
        out = fa.render_tokens(tokens)
        self.assertEqual(out, 'Hear **My‗words**{{ref:John 3:16}} and\nmore here')
        loc, misses = fa.locate_tokens(out, tokens)
        self.assertEqual(misses, 0)
        got = [[out[s:e] for s, e in spans] for _before, spans in loc]
        self.assertEqual(got, [['Hear'], ['My‗words'], ['{{ref:John 3:16}}'], ['and', 'more here'], []])

    def test_an_encoded_address_is_found_where_it_was_printed(self):
        tokens = [('t', 'Watch: ', ''), ('t', LiteralMarkers.URL, '')]
        out = fa.render_tokens(tokens)
        loc, misses = fa.locate_tokens(out, tokens)
        self.assertEqual(misses, 0)
        self.assertEqual([out[s:e] for s, e in loc[1][1]], [LiteralMarkers.URL.replace('_', '%5F')])

    def test_a_couplet_keeps_both_newlines_and_names_the_one_the_site_does_not_draw(self):
        # "line one<br />\nline two": one <br /> then a source newline. The text keeps "\n\n" (offsets
        # hold); br1 names the second "\n", which the app draws as nothing (marks.br1).
        tokens = [('t', 'line one', ''), ('t', '\n', ''), ('t', '\nline two', ''), ('t', '\n', ''), ('t', '\n', ''), ('t', 'three', '')]
        text, br1 = fa.render_tokens(tokens, {1, 3, 4})
        self.assertEqual(text, 'line one\n\nline two\n\nthree')
        self.assertEqual(text, fa.render_tokens(tokens))
        self.assertEqual(br1, [len('line one\n')])  # the pair after "line two" is two <br />: both draw

    def test_utf16_offsets_count_an_astral_character_twice(self):
        u = fa.U16('a\U0001D50Ab c')
        self.assertEqual([u(0), u(1), u(2), u(3)], [0, 1, 3, 4])
        self.assertEqual(fa.U16('plain')(3), 3)


class LiteralMarkers(unittest.TestCase):
    """Format B reads every "_" and "**" as emphasis (format-b-inline.js), so render_tokens prints a
    literal one in the words as "‗" / "∗∗". Inside a web address a "_" is percent-encoded instead:
    "‗" turned the Main Page's embed of "The Love of The Truth" (:4, shown as its URL until the
    video card draws over it) into a playlist id YouTube does not know, on screen, copy and share."""

    URL = 'https://www.youtube.com/watch?v=ySHbcrYGFNo&list=PLSVchFJ22QYI7xUT_p_slw7_OEAixLgYt&index=105'

    def test_an_address_keeps_its_underscores_percent_encoded(self):
        out = fa.render_tokens([('t', self.URL, '')])
        self.assertEqual(out, 'https://www.youtube.com/watch?v=ySHbcrYGFNo&list=PLSVchFJ22QYI7xUT%5Fp%5Fslw7%5FOEAixLgYt&index=105')
        self.assertEqual(urllib.parse.unquote(out), self.URL)   # the same address (RFC 3986 2.3)
        self.assertNotIn('‗', out)

    def test_the_words_around_an_address_still_swap(self):
        out = fa.render_tokens([('t', 'My_words at https://example.org/a_b and **this**', 'i')])
        self.assertEqual(out, '_My‗words at https://example.org/a%5Fb and ∗∗this∗∗_')

    def test_an_embed_reads_as_its_address_and_its_media_item_keeps_the_real_one(self):
        src = '<center><embedvideo service="youtube">%s</embedvideo></center>' % self.URL
        p = fa.Parser()
        p.feed(fa.wiki_to_html(src))
        p.close()
        side = {}
        paras = fa.blocks_to_paragraphs(p.blocks, {}, fa.Matcher([]), _stats(), side)
        self.assertEqual(paras, [{'align': 'center', 'text': self.URL.replace('_', '%5F')}])
        self.assertEqual([(m['kind'], m['url'], m['listId'], m['replaces']) for m in side['media']],
                         [('video', self.URL, 'PLSVchFJ22QYI7xUT_p_slw7_OEAixLgYt', 0)])


class SidecarsFromBlocks(unittest.TestCase):
    """Parser -> blocks_to_paragraphs: the paragraph text carries no markup the site's underline, link
    or footnote added; each goes to a sidecar keyed by paragraph index, at a UTF-16 offset."""

    def test_underline_link_note_and_a_bare_scripture_link(self):
        src = ('Hear <u>My words</u> and [[Regarding Prayer|pray]].<sup>1</sup> '
               '[https://www.biblegateway.com/passage/?search=Isaiah%2064%3A5-6&version=NKJV]')
        p = fa.Parser()
        p.feed(fa.wiki_to_html(src))
        p.close()
        side, stats = {}, _stats()
        paras = fa.blocks_to_paragraphs(p.blocks, {}, fa.Matcher([]), stats, side)
        self.assertEqual(paras, [{'align': 'justify', 'text': 'Hear My words and pray.1{{ref:Isaiah 64:5-6}}'}])
        self.assertEqual(side['marks'][0], {'u': [[5, 8]]})
        self.assertEqual(side['links'][0], [{'text': 'pray', 'occ': 0, 'at': 18, '_href': 'wiki:Regarding Prayer'}])
        self.assertEqual(side['notes'][0], [{'marker': '1', 'at': 23, 'after': 'Hear My words and pray.'}])
        self.assertEqual(side['refmeta'], {})   # an NKJV link needs no refMeta
        self.assertEqual(stats['refs'], 1)

    def test_a_non_nkjv_ref_records_its_version_and_link(self):
        src = 'Abide in Me [http://www.biblestudytools.com/gnt/john/passage.aspx?q=john+15:1-14 (John 15:1-14)].'
        p = fa.Parser()
        p.feed(fa.wiki_to_html(src))
        p.close()
        side = {}
        paras = fa.blocks_to_paragraphs(p.blocks, {}, fa.Matcher([]), _stats(), side)
        self.assertEqual(paras[0]['text'], 'Abide in Me{{ref:John 15:1-14}}.')
        self.assertEqual(side['refmeta'][0], [{'i': 0, 'version': 'GNT',
                                               'siteUrl': 'http://www.biblestudytools.com/gnt/john/passage.aspx?q=john+15:1-14'}])


def _page(src, matcher=None):
    """One page's wikitext -> (paragraphs, sidecars), as convert_page makes them."""
    ctx = {'bitly': {}, 'matcher': matcher or fa.Matcher([]), 'stats': _stats()}
    return fa.convert_page('A Topic', src, [], ctx)[:2]


class AsTheSiteDrawsIt(unittest.TestCase):
    """What the page shows of a paragraph: a named passage is its own link and stands once, a source newline is a space,
    a video without a name beside it has its own title, a source line keeps the site's fuller words (r11, 2026-12-25)."""

    GEN = 'https://www.biblegateway.com/passage/?search=Genesis%209:20-27&version=NKJV'
    TITLE = 'Blessed Are Those Who Walk in My Ways'

    def resolver(self, matcher=None):
        return fa.Resolver({}, {}, {}, matcher or fa.Matcher([]), {}, _stats())

    def test_a_passage_the_sentence_names_is_a_link_and_is_not_said_again(self):
        paras, side = _page('Regarding [%s Genesis 9:20-27], where Noah drank wine.' % self.GEN)
        self.assertEqual(paras[0]['text'], 'Regarding Genesis 9:20-27, where Noah drank wine.')
        self.assertEqual([(k['text'], k['_href']) for k in side['links'][0]], [('Genesis 9:20-27', self.GEN)])
        self.assertEqual(self.resolver().href(self.GEN), {'kind': 'scripture', 'ref': 'Genesis 9:20-27'})

    def test_a_cite_in_brackets_stays_a_cite(self):
        paras, side = _page('And Noah drank wine [%s (Genesis 9:20-27)].' % self.GEN)
        self.assertEqual(paras[0]['text'], 'And Noah drank wine{{ref:Genesis 9:20-27}}.')
        self.assertEqual(side['links'], {})

    def test_a_newline_of_the_source_alone_is_a_space(self):
        text, _ = fa.render_tokens([('t', "in accordance with\nThe Father's will", '')], set())
        self.assertEqual(text, "in accordance with The Father's will")

    def test_a_break_the_site_draws_and_an_empty_line_stay(self):
        br = [('t', 'one', ''), ('t', '\n', ''), ('t', 'two', '')]
        self.assertEqual(fa.render_tokens(br, {1})[0], 'one\ntwo')
        self.assertEqual(fa.render_tokens([('t', 'one\n\ntwo', '')], set())[0], 'one\n\ntwo')

    def test_an_embedded_video_without_a_name_has_its_own_title(self):
        video = '==The Love of The Truth==\n<embedvideo service="youtube">https://www.youtube.com/watch?v=%s</embedvideo>'
        _, side = _page(video % 'ySHbcrYGFNo')
        self.assertEqual(side['media'][0]['title'], 'ANSWERS ONLY GOD CAN GIVE - Setting All These Crooked Paths Straight')
        _, side = _page(video % 'aaaaaaaaaaa')
        self.assertEqual(side['media'][0]['title'], 'The Love of The Truth')

    def test_an_address_that_is_gone_is_written_as_the_one_it_moved_to(self):
        _, side = _page('[https://trumpetcallofgodonline.bandcamp.com/ Audio Recordings]')
        self.assertEqual(side['links'][0][0]['_href'], 'https://thevolumesoftruth.bandcamp.com/')

    def matcher(self):
        return fa.Matcher([
            {'volKey': 'four', 'label': 'Volume Four', 'registryLabel': 'Volume Four', 'kind': 'letters', 'entries': [{'id': 'obey', 'title': 'Obey God'}]},
            {'volKey': 'seven', 'label': 'Volume Seven', 'registryLabel': 'Volume Seven', 'kind': 'letters', 'entries': []},
            {'volKey': 'blessed', 'label': 'The Blessed', 'registryLabel': 'The Blessed', 'kind': 'blessed', 'entries': [
                {'id': 'walk', 'title': self.TITLE, 'text': 'Blessed are those who walk in My ways, they shall inherit.'}]}])

    def source(self, words, address, label):
        paras, _ = _page('%s\n\n<center><b>From:</b> [https://www.thevolumesoftruth.com/%s %s]</center>' % (words, address, label), self.matcher())
        return paras[-1]

    def test_the_sites_fuller_words_stand_beside_a_source_and_never_in_its_line(self):
        got = self.source('Obey Me.', 'Obey_God', 'Addendum to “Obey God”')
        self.assertEqual(got, {'align': 'right', 'text': '~ [From “Obey God” ~ Volume 4]', 'site': 'Addendum to “Obey God”'})
        self.assertNotIn('site', self.source('Obey Me.', 'Obey_God', '“Obey God”'))

    def test_a_blessed_passage_the_entry_holds_only_a_part_of_names_the_page(self):
        line = 'Blessed are those who walk in My ways, they shall inherit.'
        got = self.source(line + '<br />Blessed are those of another entry altogether.', 'The_Blessed', 'The Blessed')
        self.assertEqual((got['text'], got.get('site')), ('~ [From “%s” ~ The Blessed]' % self.TITLE, 'The Blessed'))
        self.assertNotIn('site', self.source(line, 'The_Blessed', 'The Blessed'))

    def test_a_page_that_lists_a_collection_opens_the_list(self):
        url = 'https://www.thevolumesoftruth.com/Volume_7'
        self.assertEqual(self.resolver(self.matcher()).href(url), {'kind': 'letter', 'collection': 'Volume 7', 'url': url})
        self.assertEqual(self.resolver(self.matcher()).href('https://www.thevolumesoftruth.com/No_Such_Page')['kind'], 'external')


if __name__ == '__main__':
    unittest.main()
