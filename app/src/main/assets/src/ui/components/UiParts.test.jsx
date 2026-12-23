/* The UI pass's shared parts (W1, 2026-11-11): each pattern keeps its rule (U rules 12, 14, 15 and the notice style). */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { ListGroup, ListRow, RowPlay, SectionLabel, UiButton, Chip, Segmented, ValueTool, ToolRow, EmptyState, Notice, LeadCard, DoorCard, Switch, Stepper } from './UiParts.jsx';
import { UiIcon, UI_ICONS } from './UiIcon.jsx';

afterEach(cleanup);

describe('the card that plays and the doors (12-22)', () => {
  it('the card that plays: a door whose words open it, a round play button at its end, and no filled button', () => {
    const open = vi.fn(), play = vi.fn(), shuffle = vi.fn();
    const { container, getByRole } = render(<LeadCard icon="head" label="Continue listening" name="Rejection" facts="Volume Three" aside="4 min left" progress={<i className="how-far" />}
      open={{ label: 'Open the player: Rejection, Volume Three, 4 min left', onClick: open }} action={{ icon: 'play', label: 'Play: Rejection', onClick: play }} second={{ icon: 'shuffle', label: 'Shuffle', onClick: shuffle }} />);
    const card = container.querySelector('section.ui-door.ui-lead');
    expect(getByRole('heading', { level: 2 }).textContent).toBe('Continue listening');
    expect(card.querySelector('.ui-door-line').textContent).toBe('Volume Three · 4 min left');
    expect(card.querySelector('.how-far')).not.toBeNull();
    // the words are drawn, and said once: by the button that lies over them
    for (const s of ['.ui-door-name', '.ui-door-line']) expect(card.querySelector(s).getAttribute('aria-hidden'), s).toBe('true');
    expect([...card.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Open the player: Rejection, Volume Three, 4 min left', 'Shuffle', 'Play: Rejection']);
    expect(card.querySelector('.is-primary')).toBeNull();
    card.querySelectorAll('button').forEach((b) => fireEvent.click(b));
    expect([open, shuffle, play].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it('nothing it was not given: no facts line, no second button', () => {
    const { container } = render(<LeadCard icon="head" label="Start here" name="Genesis 1" open={{ label: 'Listen: Genesis 1', onClick: () => {} }} action={{ icon: 'play', label: 'Play: Genesis 1', onClick: () => {} }} />);
    expect(container.querySelector('.ui-door-line')).toBeNull();
    expect(container.querySelectorAll('button')).toHaveLength(2);
  });

  it('a door is one button, read as label, name, line; the slim one is its name alone; extras land on the button', () => {
    const go = vi.fn(); const ref = { current: null };
    const { container } = render(<><DoorCard icon="bible" label="Holy Scripture" name="The Bible" line="Genesis to Revelation" onClick={go} btnRef={ref} data-tile="bible" /><DoorCard icon="arcs" name="Scripture Web" onClick={go} /></>);
    const [full, slim] = container.querySelectorAll('button.ui-door');
    expect(full.textContent).toBe('Holy ScriptureThe BibleGenesis to Revelation');
    expect([full.getAttribute('data-tile'), ref.current === full]).toEqual(['bible', true]);
    expect(slim.textContent).toBe('Scripture Web');
    fireEvent.click(slim); expect(go).toHaveBeenCalledTimes(1);
  });
});

describe('the switch and the stepper alone (12-22)', () => {
  it('a switch says its name and state, and hands back the other one', () => {
    const set = vi.fn();
    const { getByRole } = render(<Switch on={false} label="Count reading elsewhere" onChange={set} />);
    const s = getByRole('switch', { name: 'Count reading elsewhere' });
    expect(s.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(s); expect(set).toHaveBeenCalledWith(true);
  });

  it('a stepper is a named group; its value is announced; a button at its end is disabled, never gone', () => {
    const less = vi.fn(); const more = vi.fn();
    const { getByRole, container } = render(<Stepper label="Minutes a day" value="5 min" onLess={less} onMore={more} lessDisabled />);
    expect(getByRole('group', { name: 'Minutes a day' }).querySelectorAll('button').length).toBe(2);
    expect(container.querySelector('.ui-stepper-value').getAttribute('aria-live')).toBe('polite');
    expect(getByRole('button', { name: 'Less: Minutes a day' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(getByRole('button', { name: 'More: Minutes a day' }));
    expect([less.mock.calls.length, more.mock.calls.length]).toEqual([0, 1]);
  });
});

describe('the list row (rule 12)', () => {
  it('a row that opens something is one button: icon chip, title, meta, value, chevron', () => {
    const go = vi.fn();
    const { container } = render(<ListGroup label="Yours"><ListRow icon="note" title="Notes" meta="2 notes" value="2" onClick={go} /></ListGroup>);
    const row = container.querySelector('.ui-group > button.ui-row');
    expect(row).not.toBeNull();
    expect(row.querySelector('.ui-row-lead svg[data-icon="note"]')).not.toBeNull();
    expect(row.querySelector('.ui-row-title').textContent).toBe('Notes');
    expect(row.querySelector('.ui-row-meta').textContent).toBe('2 notes');
    expect(row.querySelector('.ui-row-value').textContent).toBe('2');
    expect(row.querySelector('.ui-row-chev')).not.toBeNull();
    fireEvent.click(row); expect(go).toHaveBeenCalledTimes(1);
    expect(container.querySelector('h2.ui-label').textContent).toBe('Yours');
    expect(container.querySelector('.ui-group').getAttribute('aria-labelledby')).toBe(container.querySelector('h2.ui-label').id);
  });

  it('with a menu, the row tap and the menu are two sibling buttons (never nested) and there is no chevron', () => {
    const open = vi.fn(); const menu = vi.fn();
    const { container } = render(<ListRow title="Chosen by God" meta="Volume One · Letter 1" onClick={open} menu={{ label: 'Note options', onClick: menu }} />);
    const btns = container.querySelectorAll('button');
    expect(btns.length).toBe(2);
    expect(container.querySelector('button button')).toBeNull();
    expect(container.querySelector('.ui-row-chev')).toBeNull();
    fireEvent.click(container.querySelector('.ui-row-menu')); expect(menu).toHaveBeenCalled(); expect(open).not.toHaveBeenCalled();
    expect(container.querySelector('.ui-row-menu').getAttribute('aria-label')).toBe('Note options');
  });

  it('a state is a mark, not a button; a tick mark is named', () => {
    const { container, rerender } = render(<ListRow icon="dl" title="Volume One" mark={{ label: 'On this phone', icon: 'check' }} />);
    expect(container.querySelector('.ui-row-mark').textContent).toBe('On this phone');
    expect(container.querySelector('button')).toBeNull();
    rerender(<ListRow icon="dl" title="Volume One" mark={{ tick: true, label: 'Read' }} />);
    expect(container.querySelector('.ui-row-mark.is-tick').getAttribute('aria-label')).toBe('Read');
  });

  it('"None yet" greys; a row without a lead says so for the hairline; a play lead is the one other button', () => {
    const play = vi.fn(); const open = vi.fn();
    const { container } = render(<>
      <ListRow noLead title="Journal" value="None yet" valueNone />
      <ListRow lead={<RowPlay label="Play Chosen by God" onClick={play} />} title="Chosen by God" onClick={open} chevron={false} />
    </>);
    expect(container.querySelector('.ui-row-value.is-none').textContent).toBe('None yet');
    expect(container.querySelector('.ui-row.no-lead')).not.toBeNull();
    fireEvent.click(container.querySelector('.ui-row-lead.is-play'));
    expect(play).toHaveBeenCalled(); expect(open).not.toHaveBeenCalled();
  });

  /* Fix list 28: a row with a Play lead was a <button> holding the RowPlay <button> (invalid HTML; a screen reader
     may not reach the inner Play). The row's main part and its Play are sibling buttons, in both row forms. */
  it('a Play lead is never a button inside the row\'s button (fix list 28)', () => {
    const play = vi.fn(); const open = vi.fn(); const more = vi.fn();
    const { container } = render(<>
      <ListRow lead={<RowPlay label="Play A" onClick={play} />} title="A" onClick={open} chevron />
      <ListRow lead={<RowPlay label="Play B" onClick={play} />} title="B" onClick={open} menu={{ label: 'More for B', onClick: more }} />
    </>);
    expect(container.querySelectorAll('button button')).toHaveLength(0);
    const rows = container.querySelectorAll('.ui-row');
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.tagName).toBe('DIV');
      expect(row.querySelector(':scope > .ui-row-lead.is-play')).not.toBeNull();
      expect(row.querySelector(':scope > button.ui-row-main')).not.toBeNull();
    }
    fireEvent.click(rows[0].querySelector('.ui-row-main'));
    expect(open).toHaveBeenCalledTimes(1); expect(play).not.toHaveBeenCalled();
    fireEvent.click(rows[0].querySelector('.ui-row-lead'));
    expect(play).toHaveBeenCalledTimes(1); expect(open).toHaveBeenCalledTimes(1);
  });

  it('a section label aside is a muted count, or a gold link with a handler', () => {
    const all = vi.fn();
    const { container } = render(<><SectionLabel aside="3">Saved</SectionLabel><SectionLabel aside="See all" onAside={all}>History</SectionLabel></>);
    expect(container.querySelector('.ui-label-aside').textContent).toBe('3');
    fireEvent.click(container.querySelector('button.ui-link')); expect(all).toHaveBeenCalled();
  });
});

describe('buttons, chips and the segmented control', () => {
  it('the three buttons and a destructive one', () => {
    const { container } = render(<><UiButton kind="primary" icon="play">Play all</UiButton><UiButton>Back up</UiButton><UiButton kind="text">Not now</UiButton><UiButton danger small>Delete note</UiButton></>);
    const [p, s, t, d] = container.querySelectorAll('button');
    expect(p.className).toContain('is-primary'); expect(p.querySelector('svg')).not.toBeNull();
    expect(s.className).toBe('ui-btn');
    expect(t.className).toContain('is-text');
    expect(d.className).toContain('is-danger'); expect(d.className).toContain('is-small');
  });

  it('a chip announces its state', () => {
    const { container } = render(<Chip on onClick={() => {}}>Beatitudes</Chip>);
    // lw-check-7: TalkBack speaks an aria-pressed button as "Green, Switch" with no on or off; a switch says "On, Green, Switch"
    expect(container.querySelector('.ui-chip').getAttribute('role')).toBe('switch');
    expect(container.querySelector('.ui-chip').getAttribute('aria-checked')).toBe('true');
    expect(container.querySelector('.ui-chip').hasAttribute('aria-pressed')).toBe(false);
  });

  it('the segmented control is one radio group; arrows move and pick', () => {
    const pick = vi.fn();
    const { container } = render(<Segmented label="Look" options={[{ id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }]} value="dark" onChange={pick} />);
    const group = container.querySelector('[role="radiogroup"]');
    expect(group.getAttribute('aria-label')).toBe('Look');
    const radios = container.querySelectorAll('[role="radio"]');
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    expect(radios[1].getAttribute('tabindex')).toBe('-1');
    fireEvent.keyDown(group, { key: 'ArrowRight' }); expect(pick).toHaveBeenCalledWith('light');
    fireEvent.click(radios[1]); expect(pick).toHaveBeenLastCalledWith('light');
  });
});

describe('a tool shows its value (rule 14)', () => {
  it('names itself "name: value" in every variant', () => {
    const { container } = render(<ToolRow label="Player tools">
      <ValueTool icon="clock" name="Speed" value="1×" onClick={() => {}} />
      <ValueTool icon="moon" name="Sleep" value="Off" variant="chip" onClick={() => {}} />
      <ValueTool name="Sort" value="Newest first" variant="link" onClick={() => {}} />
    </ToolRow>);
    const tools = [...container.querySelectorAll('.ui-tool')];
    expect(tools.map((t) => t.getAttribute('aria-label'))).toEqual(['Speed: 1×', 'Sleep: Off', 'Sort: Newest first']);
    expect(tools[0].querySelector('.ui-tool-value').textContent).toBe('1×');
    expect(tools[1].className).toContain('is-chip');
    expect(tools[2].className).toContain('is-link');
  });
});

describe('the empty state (rule 15) and the notice', () => {
  it('one sentence and one button that goes there', () => {
    const go = vi.fn();
    const { container } = render(<EmptyState icon="mark" title="No bookmarks yet" text="Tap the bookmark on any page to keep your place." action={{ label: 'Open the letters', onClick: go }} />);
    expect(container.querySelector('.ui-empty-title').textContent).toBe('No bookmarks yet');
    expect(container.querySelectorAll('button').length).toBe(1);
    fireEvent.click(container.querySelector('button')); expect(go).toHaveBeenCalled();
  });

  it('a failed save is announced at once; a plain notice is a status; dismiss only when given', () => {
    const back = vi.fn(); const x = vi.fn();
    const { container } = render(<>
      <Notice tone="danger" title="Your last change wasn’t saved" text="Storage is full." actions={[{ label: 'Back up now', onClick: back }]} />
      <Notice title="Offline library incomplete" text="3 files did not download." inline actions={[{ label: 'Try again', onClick: () => {} }]} onDismiss={x} dismissLabel="Hide" />
    </>);
    const [danger, info] = container.querySelectorAll('.ui-notice');
    expect(danger.getAttribute('role')).toBe('alert');
    expect(danger.className).toContain('is-danger');
    expect(danger.querySelector('.ui-btn.is-primary').textContent).toBe('Back up now');
    expect(danger.querySelector('.ui-notice-x')).toBeNull();
    expect(info.getAttribute('role')).toBe('status');
    fireEvent.click(info.querySelector('.ui-notice-x')); expect(x).toHaveBeenCalled();
    fireEvent.click(danger.querySelector('.ui-btn')); expect(back).toHaveBeenCalled();
  });
});

describe('the icon set', () => {
  it('draws every mock icon and falls back to info', () => {
    expect(Object.keys(UI_ICONS).length).toBeGreaterThanOrEqual(60);
    const { container } = render(<><UiIcon name="search" /><UiIcon name="nope-not-an-icon" size="sm" /></>);
    const svgs = container.querySelectorAll('svg.ui-i');
    expect(svgs.length).toBe(2);
    expect(svgs[0].getAttribute('aria-hidden')).toBe('true');
    expect(svgs[1].getAttribute('class')).toContain('ui-i-sm');
    expect(svgs[1].children.length).toBe(UI_ICONS.info.length);
  });
});

/* intuit-fix #64: a row that opens a list under itself (a study's Part) wore the › that every other row uses for
   "goes to a page", so it read as a door. It wears ⌄, turned up while open. */
describe('ListRow: a row that expands in place (intuit-fix #64)', () => {
  it('shows ⌄ (down), not ›, and says it is shut or open', () => {
    const { container, rerender } = render(<ListRow title="Part 1" expanded={false} onClick={() => {}} />);
    const ic = () => container.querySelector('.ui-row-chev');
    expect(ic().getAttribute('data-icon')).toBe('down');
    expect(ic().classList.contains('is-expander')).toBe(true);
    expect(container.querySelector('[aria-expanded="false"]')).not.toBeNull();
    rerender(<ListRow title="Part 1" expanded={true} onClick={() => {}} />);
    expect(ic().getAttribute('data-icon')).toBe('down');
    expect(container.querySelector('[aria-expanded="true"]')).not.toBeNull();
  });
  it('a row that goes somewhere keeps ›', () => {
    const { container } = render(<ListRow title="Chapter 1" onClick={() => {}} />);
    expect(container.querySelector('.ui-row-chev').getAttribute('data-icon')).toBe('chev');
  });
});
