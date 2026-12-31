// @ts-nocheck — the settings harness installs free-var globals
/* Find a setting, with the words people type (2026-12-22). Half of a list of a hundred ordinary words found nothing:
   "new phone", "reminder", "bug", "larger", "sleep timer". Each line: what is typed, and a row that must be among the
   found ones. A thing that is no setting is named under Also, with the place where it is. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderSettings, setupSettingsGlobals, teardownSettingsGlobals, rowLabels } from './settings-harness.jsx';
import { findMatches, typedWords } from '../components/settings-find.jsx';

beforeEach(() => setupSettingsGlobals());
afterEach(() => { cleanup(); teardownSettingsGlobals(); });

const type = (value) => fireEvent.change(screen.getByLabelText('Find a setting'), { target: { value } });
const also = () => [...document.querySelectorAll('.ws2-also .ui-row-title')].map((e) => e.textContent);

describe('the words a query asks for', () => {
  it('small words drop when a telling one is there, and stay when they are all there is', () => {
    expect(typedWords('How do I turn off the streaks?')).toEqual(['streaks']);
    expect(typedWords('make the text bigger')).toEqual(['text', 'bigger']);
    expect(typedWords('read-along')).toEqual(['read', 'along']);
    expect(typedWords('turn off')).toEqual(['turn', 'off']);
    expect(typedWords('  ')).toEqual([]);
  });
  it('a plural finds the word itself, a short word is taken as typed', () => {
    expect(findMatches(['streaks'], 'Count a streak day after')).toBe(true);
    expect(findMatches(['this'], 'thi')).toBe(false);
  });
});

describe('Find a setting knows the words people type', () => {
  it.each([
    ['larger', 'Text size'], ['small print', 'Text size'], ['make the text bigger', 'Text size'], ['hard to read', 'Text size'],
    ['black', 'Theme'], ['brightness', 'Theme'],
    ['language', 'Bible translation'], ['spanish', 'Bible translation'],
    ['swipe', 'Previous and next arrows'], ['page turn', 'Previous and next arrows'],
    ['sleep', 'Keep screen on while reading'],
    ['how do I turn off the streaks', 'Count a streak day after'],
    ['slower', 'Speed'], ['rewind', 'Skip length'],
    ['narrator', 'Bible voice'], ['man', 'Letter voice'],
    ['recently read', 'History'],
    ['whatsapp', 'From the letters'], ['email', 'From the Bible'],
    ['lost my notes', 'Restore from a backup'], ['undo', 'Restore from a backup'], ['recover', 'Restore from a backup'],
    ['new phone', 'Move to a new phone'], ['move', 'Move to a new phone'], ['transfer', 'Move to a new phone'], ['switch phones', 'Move to a new phone'],
    ['sync', 'Move to a new phone'], ['tablet', 'Move to a new phone'], ['cloud', 'Move to a new phone'],
    ['privacy', 'Protection'], ['password', 'Protection'],
    ['bug', 'Problem log'], ['not working', 'Problem log'],
    ['start over', 'Delete all my data'], ['factory reset', 'Delete all my data'],
    ['unread', 'Mark as read'],
    ['text too small', 'Text size'], ['sepia', 'Theme'], ['king james', 'Bible translation'], ['screen turns off', 'Keep screen on while reading'],
    ['close tabs', 'Tabs'], ['lost phone', 'Restore from a backup'], ['phone broke', 'Restore from a backup'], ['lock', 'Protection'], ['cookies', 'Protection'],
    ['tips', 'Show me around'], ['help', 'Show me around'],
    ['update', 'About VOTReader'], ['whats new', 'About VOTReader'], ['credits', 'About VOTReader'],
  ])('“%s” finds %s', (query, label) => {
    renderSettings({}, { onAbout: vi.fn() }, { expandGroups: false });
    type(query);
    expect(rowLabels()).toContain(label);
  });

  it('Help’s rows are found one by one, each a door of its own', () => {
    const onAbout = vi.fn();
    renderSettings({}, { onAbout }, { expandGroups: false });
    type('version');
    expect(rowLabels()).not.toContain('Show me around');
    fireEvent.click(screen.getByRole('button', { name: 'About VOTReader' }));
    expect(onAbout).toHaveBeenCalledTimes(1);
  });

  it('what is no setting is named under Also, with where it is, and the line above says so', () => {
    const onOpenPlans = vi.fn();
    renderSettings({}, { onOpenPlans }, { expandGroups: false });
    type('sleep timer');
    expect(also()).toContain('Sleep timer');
    expect(screen.getByRole('status').textContent).toBe('That is not in Settings. It is here:');
    type('reorder home');
    expect(also()).toContain('The order of the cards');
    expect(document.querySelector('.ws2-also').textContent, 'the button at the foot is for a keyboard, and unseen').toContain('Press and hold a card on the Read tab');
    type('my journal');
    expect(also()).toContain('Notes, highlights and journal');
    type('highlighter color');
    expect(also()).toContain('Highlight colors');
    type('reminder');
    fireEvent.click(screen.getByRole('button', { name: /^Reading plans/ }));
    expect(onOpenPlans).toHaveBeenCalledTimes(1);
  });

  it('a word that is nowhere still says so', () => {
    renderSettings({}, {}, { expandGroups: false });
    type('zebra');
    expect(also()).toEqual([]);
    expect(screen.getByRole('status').textContent).toContain('No settings match');
  });
});
