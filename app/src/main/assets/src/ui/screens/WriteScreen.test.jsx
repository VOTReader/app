// @ts-nocheck — free-var globals stubbed (the app's shell and NetStatus)
/* Send feedback: who it goes to, what goes with it, and what the page says once it is sent. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, act } from '@testing-library/react';
import { WriteScreen } from './WriteScreen.jsx';
import { Mailbox } from '../../utils/mailbox.js';

const FACTS = [{ key: 'page', label: 'Page you were on', value: 'Genesis 3 · KJV' }, { key: 'app', label: 'App version', value: 'v1.0.2' }];
let offline, visits;
beforeEach(() => {
  visits = [];
  Mailbox._reset();
  offline = false;
  globalThis.ScreenLayout = ({ children, utility }) => <div><h1>{utility.title}</h1><button onClick={utility.onBack}>{utility.backLabel}</button>{children}</div>;
  globalThis.HistoryStore = { list: () => visits };
  globalThis.NetStatus = { subscribe: () => () => {}, getVersion: () => 0, isOffline: () => offline };
  vi.spyOn(Mailbox, 'load').mockResolvedValue(undefined);
  vi.spyOn(Mailbox, 'facts').mockResolvedValue(FACTS);
  vi.spyOn(console, 'warn').mockImplementation(() => {});   // no IndexedDB here
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete globalThis.ScreenLayout; delete globalThis.NetStatus; delete globalThis.HistoryStore; });

const draw = async (props) => { const r = render(<WriteScreen onBack={() => {}} backLabel="Back" origin={null} settings={{}} {...props} />); await act(async () => {}); return r; };
const type = (words) => fireEvent.change(screen.getByLabelText('Your message'), { target: { value: words } });
const button = (name) => screen.getByRole('button', { name });

describe('WriteScreen', () => {
  it('says first who it goes to, and asks for nothing but words', async () => {
    const { container } = await draw();
    expect(container.querySelector('.wm p').textContent.replace(/\u00a0/g, ' ')).toBe('Want to send an anonymous message to the dev? (It doesn’t go to Timothy or the ministry.)');
    expect(button('Attach a screenshot (optional)')).toBeTruthy();
    expect([...container.querySelectorAll('.section-label, .ui-label')].map((x) => x.textContent)).toEqual([]);
    expect(screen.queryAllByRole('switch')).toEqual([]);
    expect([...container.querySelectorAll('input, textarea')].map((x) => x.type)).toEqual(['textarea', 'file']);
    expect(container.textContent).not.toMatch(/go with it/);   // Corbin 2026-12-27: "Get rid of this line"
    expect(button('Send').disabled).toBe(true);
    type('The page jumps.');
    expect(button('Send').disabled).toBe(false);
  });

  it('sends with it, unasked, where the reader was, the version and the device, and says it is sent', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 204 })));
    await draw();
    type('The page jumps.');
    fireEvent.click(button('Send'));
    await vi.waitFor(() => screen.getByRole('heading', { name: 'Sent' }));
    expect(JSON.parse(fetch.mock.calls[0][1].body.get('m'))).toMatchObject({ words: 'The page jumps.', helps: [['Page you were on', 'Genesis 3 · KJV'], ['App version', 'v1.0.2']], answer: '' });
    expect(screen.getByRole('status').textContent).toContain('No one can see who wrote it, so no answer comes.');
    fireEvent.click(button('Write another'));
    expect(screen.getByLabelText('Your message').value).toBe('');
  });

  it('Send waits for what goes with it, and is there without it when it cannot be read', async () => {
    let ready;
    Mailbox.facts.mockReturnValueOnce(new Promise((r) => { ready = r; }));
    await draw();
    type('The page jumps.');
    expect(button('Send').disabled).toBe(true);
    await act(async () => { ready(FACTS); });
    expect(button('Send').disabled).toBe(false);
    cleanup();
    Mailbox.facts.mockRejectedValueOnce(new Error('unreadable'));
    await draw();
    expect(button('Send').disabled).toBe(false);
  });

  it('hands on the text opened last, by name; nothing of it with History off', async () => {
    visits = [{ type: 'chapter', bookId: 'leviticus', bookTitle: 'Leviticus', chapterNum: 1 }, { type: 'chapter', bookId: 'john', bookTitle: 'John', chapterNum: 3 }];
    await draw();
    expect(Mailbox.facts.mock.calls[0][2]).toBe('Leviticus 1');
    cleanup();
    await draw({ settings: { historyEnabled: false } });
    expect(Mailbox.facts.mock.calls[1][2]).toBe('');
  });

  it('a doubled tap on a picture\u2019s \u00d7 takes that one, not the next that slides under it', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    let pics = ['a', 'b', 'c'].map((t) => new Blob([t])), now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(Mailbox, 'pictures').mockImplementation(() => pics);
    const gone = vi.spyOn(Mailbox, 'removePicture').mockImplementation((i) => { pics = pics.filter((_p, n) => n !== i); });
    await draw();
    const x = () => fireEvent.click(button('Remove picture 1'));
    x(); now += 250; x();
    expect(gone).toHaveBeenCalledTimes(1);
    now += 600; x();
    expect(gone).toHaveBeenCalledTimes(2);
  });

  it('offline it says when it goes, and one that waits can be taken back', async () => {
    offline = true;
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await draw();
    expect(screen.getByRole('status').textContent).toBe('You’re offline. It goes when you’re online and the app is open.');
    type('Later');
    fireEvent.click(button('Send'));
    await vi.waitFor(() => screen.getByRole('heading', { name: 'Kept' }));
    fireEvent.click(button('Write another'));
    await act(async () => { fireEvent.click(button('Take back')); });
    expect(screen.getByLabelText('Your message').value).toBe('Later');
    expect(screen.queryByText('Not sent yet')).toBeNull();
  });

  it('when he has closed it, says so and that the words are kept', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 410 })));
    await draw();
    type('Anyone there?');
    fireEvent.click(button('Send'));
    await vi.waitFor(() => screen.getByText(/^Feedback is closed for now\. Your message is kept on this/));
  });
});
