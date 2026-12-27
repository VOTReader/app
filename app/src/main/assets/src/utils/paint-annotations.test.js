// @ts-nocheck
/* The pass draws every icon anew. The one that had the focus gives it to the one in its place: Back from a link put the focus
   on the link's icon, and the page beside, drawn a moment later, took it away. */
import { describe, it, expect, afterEach } from 'vitest';
import { paintAnnotations } from './paint-annotations.js';

const icon = (cls, label) => { const s = document.createElement('span'); s.className = cls; s.tabIndex = 0; s.setAttribute('role', 'button'); s.setAttribute('aria-label', label); return s; };
/** What renderer/dom-links.js does: every icon out, and one in again at the end of its words. */
const redraw = (cls, label) => () => document.querySelectorAll('[data-hl-dom]').forEach((p) => {
  p.querySelectorAll('.' + cls).forEach((e) => e.remove());
  if (p.dataset.marked) p.appendChild(icon(cls, label));
});

afterEach(() => { document.body.innerHTML = ''; delete globalThis.applyDOMLinks; });

describe('paintAnnotations', () => {
  it('an icon drawn anew keeps the focus; what else had it is left alone', () => {
    document.body.innerHTML = '<div class="screen-layout"><h1>A letter</h1><button>Listen</button>'
      + '<p data-hl-dom="1" data-marked="1">One </p><p data-hl-dom="1">Two </p><p data-hl-dom="1" data-marked="1">Three </p></div>';
    globalThis.applyDOMLinks = redraw('inline-link-icon', 'Open link');
    paintAnnotations();
    const was = document.querySelectorAll('.inline-link-icon')[1];
    was.focus();
    paintAnnotations();
    expect(was.isConnected).toBe(false);
    expect(document.activeElement).toBe(document.querySelectorAll('.inline-link-icon')[1]);
    const listen = document.querySelector('button');
    listen.focus();
    paintAnnotations();
    expect(document.activeElement).toBe(listen);
    listen.blur();
    paintAnnotations();
    expect(document.activeElement).toBe(document.body);
  });
});
