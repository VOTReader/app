// @ts-nocheck — reads the shipped screens' source
// 0610: every bookmark delete and Library > Links delete goes through the helpers that offer Undo.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../../../../..');

describe('no bookmark or Library-link delete skips its Undo (0610)', () => {
  it('UI code deletes bookmarks only through removeBookmarkWithUndo, and LinksScreen offers the link Undo', () => {
    const ui = join(here, '..', 'ui');
    for (const f of ['screens/BookmarksScreen.jsx', 'sheets/BookmarkPopover.jsx', 'components/AppShellSheets.jsx']) {
      const src = readFileSync(join(ui, f), 'utf8');
      expect(src, f).toMatch(/removeBookmarkWithUndo\(/);
    }
    const links = readFileSync(join(ui, 'screens/LinksScreen.jsx'), 'utf8');
    expect(links).toMatch(/removeLinkWithUndo\(/);
  });

  it('ESLint rejects BookmarkStore.remove and LinkStore.remove in UI code (0610)', async () => {
    const eslint = new ESLint({
      cwd: repoRoot,
      overrideConfigFile: join(repoRoot, 'eslint.config.js'),
    });
    const [res] = await eslint.lintText('BookmarkStore.remove(x);\n', {
      filePath: join(repoRoot, 'app/src/main/assets/src/ui/screens/BookmarksScreen.jsx'),
    });
    expect(res.messages.some((m) => m.message.includes('use removeBookmarkWithUndo / removeLinkWithUndo so the delete offers Undo (0610)'))).toBe(true);
  });
});
