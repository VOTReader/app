// @ts-nocheck
/* lw-ui-10: Settings' group screens are pages to the reader's focus. Opening "Your data" names it to the route
   manager (its heading takes focus); Back to the root names the root again (the "Your data" row takes it back). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, act, fireEvent } from '@testing-library/react';
import { setupSettingsGlobals, teardownSettingsGlobals, renderSettings, groupHead } from './settings-harness.jsx';
import { RouteFocusContext } from '../../hooks/use-route-focus.js';

beforeEach(() => { setupSettingsGlobals(); });
afterEach(() => { cleanup(); teardownSettingsGlobals(); });

describe('Settings names its group screen to the route focus', () => {
  it('root: none; Your data: "data"; Back: none again', () => {
    const mgr = { setSub: vi.fn() };
    const wrapper = ({ children }) => <RouteFocusContext.Provider value={mgr}>{children}</RouteFocusContext.Provider>;
    renderSettings({}, {}, { expandGroups: false, wrapper });
    expect(mgr.setSub).toHaveBeenLastCalledWith(null);
    act(() => { fireEvent.click(groupHead('Your data')); });
    expect(mgr.setSub).toHaveBeenLastCalledWith('data');
    act(() => { fireEvent.click(document.querySelector('[data-testid="screen-layout"] > button')); });
    expect(mgr.setSub).toHaveBeenLastCalledWith(null);
  });

  it('outside the live screen (a drawn card, a test) there is no manager and nothing breaks', () => {
    renderSettings({}, {}, { expandGroups: false });
    act(() => { fireEvent.click(groupHead('Your data')); });
    expect(document.querySelector('[data-settings-group="data"].open')).toBeTruthy();
  });
});

/* lw-check-6 (TalkBack pass): Settings had two h1 "Settings", the bar's and a hidden one in the page, so heading
   navigation read it twice. The bar's title (ScreenLayout's utility bar, RootNav utilityNav) is the page's h1. */
describe('Settings has one h1: the bar title', () => {
  it('the screen draws no h1 of its own, at the root or in a group', () => {
    renderSettings({}, {}, { expandGroups: false });
    expect(document.querySelectorAll('.settings-screen h1').length).toBe(0);
    act(() => { fireEvent.click(groupHead('Appearance')); });
    expect(document.querySelectorAll('.settings-screen h1').length).toBe(0);
  });
});
