// @ts-nocheck
/* The last page of a plan's day is the plan's own: once the plan is deleted (from its page, or in another tab) there is
   nothing to show on it, and until 12-23 a tab that stood there, or came Back to it, was blank. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { setPlanHost, _resetPlanModeForTests } from '../../utils/plan-mode.js';
import { PlanDayPage } from './PlanMode.jsx';

const place = { kind: 'plan-end', runId: 'p1', day: 0 };
const host = { leave: vi.fn(() => true), openPlans: vi.fn() };

beforeEach(() => {
  ReadingPlanStore._resetForTests({ forceLoaded: true });
  globalThis.ReadingPlanStore = ReadingPlanStore;
  globalThis.ScreenLayout = (p) => <div>{p.children}</div>;
  host.leave.mockReset().mockReturnValue(true); host.openPlans.mockReset();
  setPlanHost(host);
});
afterEach(() => { cleanup(); _resetPlanModeForTests(); delete globalThis.ReadingPlanStore; delete globalThis.ScreenLayout; });

describe('the last page of a day whose plan is deleted', () => {
  it('goes back to where the reading was opened', () => {
    render(<PlanDayPage place={place} active />);
    expect(host.leave).toHaveBeenCalledTimes(1);
    expect(host.openPlans).not.toHaveBeenCalled();
  });
  it('opens Reading plans when there is no way back', () => {
    host.leave.mockReturnValue(false);
    render(<PlanDayPage place={place} active />);
    expect(host.openPlans).toHaveBeenCalledWith([{ v: 'home' }]);
  });
  it('stays while it is only the page beside, and while the plans are still loading', () => {
    render(<PlanDayPage place={place} active={false} />);
    ReadingPlanStore._resetForTests();
    render(<PlanDayPage place={place} active />);
    expect(host.leave).not.toHaveBeenCalled();
  });
});
