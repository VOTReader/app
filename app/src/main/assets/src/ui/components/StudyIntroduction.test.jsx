// @ts-nocheck — reads the shipped text from disk with node APIs
/* StudyIntroduction: the study Bible's opening pages in the order and the layout of its PDF (Timothy, 2026-12-30). */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { StudyIntroduction } from './StudyIntroduction.jsx';

const { preface } = runInNewContext(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../data/matthew.js'), 'utf8') + '\n;MATTHEW');
afterEach(cleanup);

describe('StudyIntroduction', () => {
  it('folded, it says whose text this is; open, it is laid out as the PDF', () => {
    const { container, getByRole } = render(<StudyIntroduction preface={preface} onInAppLink={() => {}} />);
    const row = getByRole('button', { name: /^The Volumes of Truth New Testament Study Bible/ });
    expect(row.textContent).toMatch(/This is a revised version of the Book of Matthew, .* Only The Messiah's name was restored\.$/);
    fireEvent.click(row);
    const parts = [...container.querySelector('.std-intro-words').children].map((el) => el.textContent.slice(0, 24));
    expect(parts).toEqual(['Copyright © 2025. All Ri', 'This is a revised versio', 'YahuShua"Yah Is Salvatio', 'Also included are footno', 'It is written:', '"My Word in The Volumes ',
      '"For only I may add to M', '"Study to show yourself ', 'From "The Word of My Mou', 'Behold, My words shall n', 'Again, I say to you, tha', 'Therefore, if one profes']);
    expect(container.querySelector('.std-intro-frame').textContent).toMatch(/^YahuShua.*Psalm 118:14.*Isaiah 12:2$/);
    expect(container.querySelector('.is-next-page').textContent).toBe('From "The Word of My Mouth"');
  });
});
