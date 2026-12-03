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
