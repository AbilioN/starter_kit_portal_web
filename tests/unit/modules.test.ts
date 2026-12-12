import { describe, expect, it } from 'vitest';
import { eventTabs } from '~/utils/modules';

const can = { guests: true, seat: false, rearrange: true };

describe('eventTabs (root docs/30 §3.3, §6)', () => {
  it('draws one tab per known module, in the server order, with its editable flag', () => {
    const tabs = eventTabs({
      can,
      modules: [
        { type: 'menu', editable: true, state: 'draft', closes_at: null },
        { type: 'plan', editable: false },
        { type: 'guests', editable: true },
      ],
    });
    expect(tabs.map(t => [t.type, t.editable])).toEqual([['menu', true], ['plan', false], ['guests', true]]);
    expect(tabs[0]!.module?.state).toBe('draft');
  });

  it('skips unknown types and repeats, and reads a missing editable as false', () => {
    const tabs = eventTabs({
      can,
      modules: [
        { type: 'plan', editable: true },
        { type: 'timeline', editable: true },
        { type: 'plan', editable: false },
        { type: 'seating' } as never,
      ],
    });
    expect(tabs.map(t => [t.type, t.editable])).toEqual([['plan', true], ['seating', false]]);
  });

  it('knows the payments module (docs/31 §4.3), after the menu', () => {
    const tabs = eventTabs({
      can,
      modules: [{ type: 'menu', editable: true }, { type: 'payments', editable: false }],
    });
    expect(tabs.map(t => [t.type, t.editable])).toEqual([['menu', true], ['payments', false]]);
  });

  it('falls back to the three tabs from `can` when the server sends no modules', () => {
    const tabs = eventTabs({ can });
    expect(tabs.map(t => [t.type, t.editable])).toEqual([['plan', true], ['guests', true], ['seating', false]]);
    expect(tabs.every(t => t.module === null)).toBe(true);
  });

  it('draws no tabs when every module is off', () => {
    expect(eventTabs({ can, modules: [] })).toEqual([]);
  });
});
