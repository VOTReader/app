// @ts-nocheck
/* The stand-in for the website (fake-wiki.mjs) renders a page as MediaWiki does, for what the letters use. */
import { describe, it, expect } from 'vitest';
import { renderWiki } from './fake-wiki.mjs';
import { pageTokens, pageSections } from './tokens.mjs';
import { compareIndex, indexRows } from './indexes.mjs';

describe('renderWiki', () => {
  const html = renderWiki('==A Lantern==\n<p style="text-align:center"><em>One line,</em><br />\n<em>and another.<ref><font size="1"><em>Genesis 1:1</em></font></ref></em></p>\n\nWith [[The Kettle]] and [https://example.org/a_b a link].\n<references/>\n* one\n__NOTITLE__');
  it('writes headings, links, marks and notes the way the site\'s own pages have them', () => {
    expect(html).toContain('<h2><span class="mw-headline" id="A_Lantern">A Lantern</span></h2>');
    expect(html).toContain('<em>and another.<sup id="cite_ref-1" class="reference"><a href="#cite_note-1">&#91;1&#93;</a></sup></em>');
    expect(html).toContain('<a href="/The_Kettle" title="The Kettle">The Kettle</a>');
    expect(html).toContain('<a rel="nofollow" class="external text" href="https://example.org/a_b">a link</a>');
    expect(html).toContain('<li id="cite_note-1">');
    expect(html).not.toContain('NOTITLE');
  });
  it('and the proof reads it: words, a break, a note', () => {
    const t = pageTokens(pageSections(html).find((s) => s.title === 'A Lantern').html);
    expect(t.slice(0, 5).map((x) => x.w ?? '[note]')).toEqual(['One', 'line,', 'and', 'another.', '[note]']);
    expect(t[2].brk).toBeTruthy();
  });
});

describe('a contents page', () => {
  it('is read strictly: a row it cannot read stops it', () => {
    expect(indexRows('Volume X', '==Table of Contents==\n# [[A]]\n# [[B]]  \n\n==Navigation==\n* [[Main Page]]').map((r) => r.title)).toEqual(['A', 'B']);
    expect(() => indexRows('Volume X', '==Table of Contents==\n# [[A]]\n# B, soon\n')).toThrow();
  });
  it('a name with no page yet is waited for, and is not odd', () => {
    const known = { siteTitle: (t) => t, pageid: () => undefined, redirect: () => undefined };
    const r = compareIndex({ index: 'X' }, [{ title: 'A', preface: false }, { title: 'Soon', preface: false }], new Map([['A', { title: 'A', pageid: 1 }], ['Soon', null]]), [{ id: 'a', title: 'A', preface: false }], known);
    expect(r).toEqual({ added: [], renamed: [], waiting: ['Soon'], odd: [] });
  });
});
