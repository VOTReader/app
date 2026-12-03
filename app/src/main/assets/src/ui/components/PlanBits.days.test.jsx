/* lw-check-7 #9: TalkBack (Chrome on Android) speaks an aria-pressed button as "Monday, Switch" with no on/off,
   so a reader cannot tell which reading days are set. Each day is a switch with aria-checked. */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { PlanDays } from './PlanBits.jsx';

afterEach(cleanup);

describe('PlanDays', () => {
  it('each reading day is a switch that says On or Off', () => {
    let value = [true, true, false, true, true, true, false];
    const { rerender } = render(<PlanDays value={value} onChange={(v) => { value = v; }} />);
    const days = screen.getAllByRole('switch');
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.getAttribute('aria-checked'))).toEqual(['true', 'true', 'false', 'true', 'true', 'true', 'false']);
    expect(document.querySelector('.plan-days [aria-pressed]')).toBeNull();
    fireEvent.click(days[2]);
    rerender(<PlanDays value={value} onChange={(v) => { value = v; }} />);
    expect(screen.getAllByRole('switch')[2].getAttribute('aria-checked')).toBe('true');
  });
});
