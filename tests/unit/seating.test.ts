import { describe, expect, it } from 'vitest';
import type { PlanDocument } from '~/types/plans';
import { parseSeatInput, portalSeatStates, seatIndex } from '~/utils/seating';

const doc: PlanDocument = {
  schema: 1,
  unit: 'cm',
  bounds: { w: 2000, h: 1500 },
  icons: {},
  elements: [
    {
      id: 'rowC', kind: 'rect', layer: 'furniture', type: 'seat_row', x: 1000, y: 400, w: 150, h: 50, rotation: 0,
      label: 'C', props: { row_label: 'C' },
      seats: [1, 2, 3].map(n => ({ id: `rowC.s${n}`, x: 0, y: 0, label: `C${n}` })),
    },
    {
      id: 't7', kind: 'circle', layer: 'furniture', type: 'round_table_10', x: 500, y: 500, w: 180, h: 180, rotation: 0,
      label: '7',
      seats: [1, 2, 3, 4].map(n => ({ id: `t7.s${n}`, x: 0, y: 0, label: String(n) })),
    },
  ],
};

describe('seat labels', () => {
  const index = seatIndex(doc);

  it('names a row seat by its own label and a table seat after its table', () => {
    expect(index.seats.get('rowC.s2')?.label).toBe('C2');
    expect(index.seats.get('t7.s4')?.label).toBe('7 · 4');
  });

  it('reads what a person types, whatever the case and the separator', () => {
    expect(parseSeatInput('c12', index).unknown).toEqual(['c12']);
    expect(parseSeatInput('c2', index).ids).toEqual(['rowC.s2']);
    expect(parseSeatInput('7 · 4', index).ids).toEqual(['t7.s4']);
    expect(parseSeatInput('7·4', index).ids).toEqual(['t7.s4']);
    expect(parseSeatInput('C1-C3', index).ids).toEqual(['rowC.s1', 'rowC.s2', 'rowC.s3']);
  });
});

describe('portal seat states', () => {
  it('colours my guests and taken seats, and highlights win', () => {
    const states = portalSeatStates({
      'rowC.s1': { guest_id: 'g1', guest_name: 'Ana' },
      'rowC.s2': { taken: true },
    }, ['rowC.s3']);
    expect(states).toEqual({ 'rowC.s1': 'mine', 'rowC.s2': 'taken', 'rowC.s3': 'selected' });
  });
});
