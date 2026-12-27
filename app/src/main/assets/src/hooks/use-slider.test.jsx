/* A finger that lands on a slider to scroll the page sets nothing; one that slides or taps does. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { useSlider } from './use-slider.js';

afterEach(cleanup);

function Row({ onPick, settle }) {
  const [v, setV] = React.useState(5);
  const s = useSlider(v, (n) => { onPick(n); setV(n); }, settle);
  return <><input type="range" min="0" max="10" value={s.at} {...s.bind} /><output>{v + ' ' + s.at + (s.held ? ' held' : '')}</output></>;
}
/** @param {any} [props] */
const drawn = (props) => {
  const onPick = vi.fn();
  const { container } = render(<Row onPick={onPick} {...props} />);
  const input = /** @type {HTMLInputElement} */ (container.querySelector('input'));
  /** jsdom has no PointerEvent: a mouse event with the fields the hook reads. */
  const point = (type, x, y, pointerType = 'touch', on = /** @type {HTMLElement} */ (input)) => act(() => {
    const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
    Object.assign(e, { pointerId: 1, pointerType });
    on.dispatchEvent(e);
  });
  return { onPick, input, point, set: (n) => fireEvent.change(input, { target: { value: String(n) } }), said: () => container.querySelector('output')?.textContent };
};

describe('useSlider', () => {
  it('a scroll that starts on the slider sets nothing', () => {
    const { onPick, input, point, set } = drawn();
    point('pointerdown', 50, 50); set(8); point('pointermove', 52, 70); point('pointercancel', 52, 70);
    expect(onPick).not.toHaveBeenCalled();
    expect(input.value).toBe('5');
    set(6);
    expect(onPick).toHaveBeenLastCalledWith(6);   // the next key press is its own
  });
  it('a tap sets as the finger lifts', () => {
    const { onPick, point, set } = drawn();
    point('pointerdown', 50, 50); set(8);
    expect(onPick).not.toHaveBeenCalled();
    point('pointerup', 50, 50);
    expect(onPick.mock.calls).toEqual([[8]]);
  });
  it('a finger going sideways sets as it goes, and lifting adds nothing', () => {
    const { onPick, point, set } = drawn();
    point('pointerdown', 50, 50); set(6); point('pointermove', 60, 52); set(7); set(8); point('pointerup', 80, 52);
    expect(onPick.mock.calls).toEqual([[7], [8]]);
  });
  it('a mouse and the keys set at once', () => {
    const { onPick, point, set } = drawn();
    set(4);
    point('pointerdown', 50, 50, 'mouse'); set(8);
    expect(onPick.mock.calls).toEqual([[4], [8]]);
    point('pointerup', 50, 50, 'mouse');
    expect(onPick).toHaveBeenCalledTimes(2);
  });
  it('a mouse is not captured (WebKit would not move the thumb), and let go beside the slider it is heard all the same', () => {
    const { onPick, input, point, set, said } = drawn({ settle: true });
    input.setPointerCapture = vi.fn();
    point('pointerdown', 50, 50, 'mouse'); set(8); point('pointerup', 90, 200, 'mouse', document.body);
    expect(input.setPointerCapture).not.toHaveBeenCalled();
    expect(onPick.mock.calls).toEqual([[8]]);
    point('pointerup', 90, 200, 'mouse', document.body);
    expect([onPick.mock.calls.length, said()]).toEqual([1, '8 8']);
  });
  it('one that settles shows where it is and sets once, as the hand lifts', () => {
    const { onPick, point, set, said } = drawn({ settle: true });
    point('pointerdown', 50, 50); point('pointermove', 60, 50); set(7); set(9);
    expect(said()).toBe('5 9 held');
    expect(onPick).not.toHaveBeenCalled();
    point('pointerup', 90, 50);
    expect(onPick.mock.calls).toEqual([[9]]);
    expect(said()).toBe('9 9');
  });
});
