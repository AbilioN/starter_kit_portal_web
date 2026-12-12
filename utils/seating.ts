import type { PlanDocument, SeatState } from '~/types/plans';
import type { PortalSeat } from '~/types/portal';

/*
 * Seats by label, copied from starter_kit_nuxt_admin/utils/events.ts
 * (seatIndex, parseSeatInput). The labels are the ones the CRM prints on a
 * ticket and the panel shows staff (docs/28 §15.6), so a client and the
 * venue's coordinator name a seat the same way: "C12" in a row, "7 · 4" at
 * table 7.
 */

export interface EventSeat {
  id: string;
  label: string;
  section: string;
  elementId: string;
}

export interface SeatIndex {
  seats: Map<string, EventSeat>;
  /** Normalised label → seat id; null when two seats answer to it. */
  byLabel: Map<string, string | null>;
}

/** Case, spacing and the separator do not matter when a person types a label. */
export const normaliseSeatLabel = (text: string): string =>
  text.trim().toUpperCase().replace(/\s*[·•]\s*/g, ' · ').replace(/\s+/g, ' ');

/**
 * Every seat of an event's plan, by id and by the label a person types:
 *
 * - a row (an element with a `row_label`): the seat's own label, "C12";
 * - any other element with a label: "<element> · <seat>", so table 1's
 *   seat 10 is "1 · 10" and never "10", which is table 10's name;
 * - otherwise the seat's own label.
 *
 * A label two seats share is refused, not guessed.
 */
export const seatIndex = (doc: PlanDocument | null | undefined): SeatIndex => {
  const seats = new Map<string, EventSeat>();
  const byLabel = new Map<string, string | null>();

  for (const element of doc?.elements ?? []) {
    const elementLabel = element.label ? String(element.label) : '';
    const isRow = typeof element.props?.row_label === 'string' && element.props.row_label !== '';

    for (const seat of element.seats ?? []) {
      const own = String(seat.label ?? '');
      const label = (!isRow && elementLabel !== '' ? `${elementLabel} · ${own}` : own).slice(0, 60);

      seats.set(seat.id, { id: seat.id, label: label || seat.id, section: String(seat.section ?? ''), elementId: element.id });

      const key = normaliseSeatLabel(label);
      if (!key) continue;
      const existing = byLabel.get(key);
      if (existing === undefined) byLabel.set(key, seat.id);
      else if (existing !== seat.id) byLabel.set(key, null);
    }
  }

  return { seats, byLabel };
};

export interface ParsedSeats {
  ids: string[];
  /** Tokens no seat answers to. */
  unknown: string[];
  /** Tokens two seats answer to. */
  ambiguous: string[];
}

/**
 * Seats from what a person typed: labels and ranges, separated by commas —
 * "A1-A4, B7", "C1-12", "7 · 1-7 · 4". The portal seats one guest at a
 * time and asks for exactly one seat; the parser is the panel's all the same.
 */
export const parseSeatInput = (text: string, index: SeatIndex): ParsedSeats => {
  const ids: string[] = [];
  const unknown: string[] = [];
  const ambiguous: string[] = [];
  const push = (id: string) => { if (!ids.includes(id)) ids.push(id); };

  for (const token of text.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean)) {
    const key = normaliseSeatLabel(token);
    const hit = index.byLabel.get(key);
    if (hit) { push(hit); continue; }
    if (hit === null) { ambiguous.push(token); continue; }

    const range = /^(.*?)(\d+)\s*-\s*(.*?)(\d+)$/.exec(key);
    const prefix = range?.[1] ?? '';
    if (!range || (range[3] !== '' && range[3] !== prefix)) { unknown.push(token); continue; }

    let from = Number(range[2]);
    let to = Number(range[4]);
    if (from > to) [from, to] = [to, from];
    if (to - from > 500) { unknown.push(token); continue; }

    for (let n = from; n <= to; n++) {
      const id = index.byLabel.get(normaliseSeatLabel(`${prefix}${n}`));
      if (id) push(id);
      else if (id === null) ambiguous.push(`${prefix}${n}`);
      else unknown.push(`${prefix}${n}`);
    }
  }

  return { ids, unknown, ambiguous };
};

/** The seat map's colours; the legend under it uses the same. */
export const SEAT_FILL: Record<SeatState, string> = {
  free: '#FFFFFF',
  mine: '#16A34A',
  taken: '#94A3B8',
  selected: '#2563EB',
};

/**
 * Seat colours as the client sees them: free, one of their guests, or
 * taken. A seat sold at the box office arrives as `{ taken: true }` and is
 * never named. Highlighted seats (a search, the seat being chosen) win.
 */
export const portalSeatStates = (seats: Record<string, PortalSeat>, highlighted: string[] = []): Record<string, SeatState> => {
  const states: Record<string, SeatState> = {};
  for (const [id, seat] of Object.entries(seats)) {
    if (seat.guest_id) states[id] = 'mine';
    else if (seat.taken) states[id] = 'taken';
  }
  for (const id of highlighted) states[id] = 'selected';
  return states;
};
