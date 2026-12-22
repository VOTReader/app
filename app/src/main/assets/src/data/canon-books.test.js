/* The fixed table of the Bible's books is the shipped Bible: same ids, same chapter numbers. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { runInNewContext } from 'vm';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { BIBLE_BOOKS } from './canon-books.js';

const dataDir = dirname(fileURLToPath(import.meta.url));
function loadVar(file, varName) {
  const sb = {}; sb.window = sb;
  runInNewContext(readFileSync(resolve(dataDir, file), 'utf8'), sb, { filename: file });
  return sb[varName];
}

describe('BIBLE_BOOKS', () => {
  it('is the shipped canon: 66 books, 1,189 chapters, each numbered from 1 as the text file has them', () => {
    const BOOKS = loadVar('books.js', 'BOOKS');
    const MATTHEW_PLAIN = loadVar('matthew-plain.js', 'MATTHEW_PLAIN');
    expect(BIBLE_BOOKS.length).toBe(66);
    expect(BIBLE_BOOKS.reduce((sum, b) => sum + Number(b[2]), 0)).toBe(1189);
    for (const [id, , n] of BIBLE_BOOKS) {
      const book = id === 'matthew-plain' ? MATTHEW_PLAIN : BOOKS[id];
      expect(book, id).toBeTruthy();
      expect(book.chapters.map((c) => c.num), id).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    }
  });
});
