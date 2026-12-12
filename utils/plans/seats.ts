import type { PlanCategory, PlanElement, PlanElementType, PlanSeat, SeatRule } from '~/types/plans';

/*
 * Where a table's or a row's seats go (root docs/28 §15.2, §15.7), copied
 * from starter_kit_nuxt_admin/utils/plans/seats.ts. The client only needs it
 * to reseat a table it resizes or adds; readers draw the stored seats.
 *
 * Keep the formulas identical to the panel's: seat ids and labels follow
 * from them, and guests point at seat ids.
 */

/** Distance from a table's edge to the centre of its chairs, in cm. */
export const SEAT_OFFSET = 35;

/** How big a seat is drawn, in cm: a chair is about 45 cm across. */
export const SEAT_RADIUS = 20;

export interface SeatSpot {
  x: number;
  y: number;
  rotation: number;
}

/** One decimal, like the server. */
const r1 = (n: number): number => Math.round(n * 10) / 10;

export const seatSpots = (rule: SeatRule, w: number, h: number, countOverride?: number): SeatSpot[] => {
  switch (rule.type) {
    case 'around': {
      const n = Math.max(0, Math.floor(countOverride ?? rule.count));
      const r = Math.max(w, h) / 2 + SEAT_OFFSET;
      return Array.from({ length: n }, (_, i) => {
        const theta = (i * 2 * Math.PI) / n;
        return { x: r1(r * Math.sin(theta)), y: r1(-r * Math.cos(theta)), rotation: r1((theta * 180) / Math.PI) };
      });
    }
    case 'sides': {
      const along = alongX(w, rule.spacing);
      const top = -(h / 2 + SEAT_OFFSET);
      const bottom = h / 2 + SEAT_OFFSET;
      const end = w / 2 + SEAT_OFFSET;
      const spots: SeatSpot[] = along.map(x => ({ x, y: r1(top), rotation: 0 }));
      if (rule.ends) spots.push({ x: r1(end), y: 0, rotation: 90 });
      spots.push(...[...along].reverse().map(x => ({ x, y: r1(bottom), rotation: 180 })));
      if (rule.ends) spots.push({ x: r1(-end), y: 0, rotation: 270 });
      return spots;
    }
    case 'row':
      return alongX(w, rule.spacing).map(x => ({ x, y: 0, rotation: 0 }));
    case 'single':
      return [{ x: 0, y: 0, rotation: 0 }];
    default:
      return [];
  }
};

const alongX = (w: number, spacing: number): number[] => {
  if (!(spacing > 0)) return [];
  const n = Math.max(0, Math.floor(w / spacing));
  const offset = (w - n * spacing) / 2;
  return Array.from({ length: n }, (_, i) => r1(-w / 2 + offset + spacing / 2 + i * spacing));
};

/** "4" at a table; "C12" in a row whose `row_label` is "C". */
export const seatLabel = (element: PlanElement, index: number, rule: SeatRule): string =>
  rule.type === 'row' ? `${element.props?.row_label ?? ''}${index + 1}` : String(index + 1);

/**
 * Recomputes an element's seats from its rule, keeping what a person set on
 * them: a seat keeps its section and chair model by position.
 */
export const reseat = (element: PlanElement, rule: SeatRule | null, countOverride?: number): PlanSeat[] => {
  if (!rule) return element.seats ?? [];

  const old = element.seats ?? [];
  const count = rule.type === 'around' ? (countOverride ?? (old.length > 0 ? old.length : rule.count)) : undefined;
  const shared = (key: 'section' | 'chair'): string | undefined => {
    if (old.length === 0) return undefined;
    const first = old[0][key];
    return old.every(s => s[key] === first) ? first : undefined;
  };
  const sharedSection = shared('section');
  const sharedChair = shared('chair');

  return seatSpots(rule, element.w, element.h, count).map((spot, i) => {
    const seat: PlanSeat = {
      id: `${element.id}.s${i + 1}`,
      x: spot.x,
      y: spot.y,
      rotation: spot.rotation,
      label: seatLabel(element, i, rule),
    };
    const section = i < old.length ? old[i].section : sharedSection;
    const chair = i < old.length ? old[i].chair : sharedChair;
    if (section) seat.section = section;
    if (chair) seat.chair = chair;
    return seat;
  });
};

/* ── shapes (docs/28 §15.7) ───────────────────────────────────────────── */

export type ShapeSeatMode = 'none' | 'single' | 'around' | 'sides';

export const SHAPE_SEAT_MODES: ShapeSeatMode[] = ['none', 'single', 'around', 'sides'];

export const SHAPE_MAX_SEATS = 100;

export const shapeSeatModes = (kind: PlanElement['kind']): ShapeSeatMode[] => {
  switch (kind) {
    case 'circle':
    case 'ellipse':
      return ['none', 'single', 'around'];
    case 'rect':
      return ['none', 'single', 'around', 'sides'];
    case 'polygon':
      return ['none', 'single'];
    default:
      return [];
  }
};

export const shapeSeatMode = (element: PlanElement): ShapeSeatMode => {
  const mode = element.props?.seat_mode;
  return typeof mode === 'string' && (SHAPE_SEAT_MODES as string[]).includes(mode) ? mode as ShapeSeatMode : 'none';
};

export const shapeSeatSpots = (kind: PlanElement['kind'], mode: ShapeSeatMode, w: number, h: number, count: number): SeatSpot[] => {
  const n = Math.max(0, Math.min(SHAPE_MAX_SEATS, Math.floor(count)));
  if (mode === 'single') return [{ x: 0, y: 0, rotation: 0 }];
  if (n === 0 || mode === 'none') return [];

  if (mode === 'around' && (kind === 'circle' || kind === 'ellipse')) {
    const a = w / 2 + SEAT_OFFSET;
    const b = h / 2 + SEAT_OFFSET;
    return Array.from({ length: n }, (_, i) => {
      const theta = (i * 2 * Math.PI) / n;
      return { x: r1(a * Math.sin(theta)), y: r1(-b * Math.cos(theta)), rotation: r1((theta * 180) / Math.PI) };
    });
  }

  if (mode === 'around' && kind === 'rect') {
    const hw = w / 2 + SEAT_OFFSET;
    const hh = h / 2 + SEAT_OFFSET;
    const perimeter = 4 * (hw + hh);
    return Array.from({ length: n }, (_, i) => {
      let d = (i * perimeter) / n;
      if (d < hw) return { x: r1(d), y: r1(-hh), rotation: 0 };
      d -= hw;
      if (d < 2 * hh) return { x: r1(hw), y: r1(-hh + d), rotation: 90 };
      d -= 2 * hh;
      if (d < 2 * hw) return { x: r1(hw - d), y: r1(hh), rotation: 180 };
      d -= 2 * hw;
      if (d < 2 * hh) return { x: r1(-hw), y: r1(hh - d), rotation: 270 };
      d -= 2 * hh;
      return { x: r1(-hw + d), y: r1(-hh), rotation: 0 };
    });
  }

  if (mode === 'sides' && kind === 'rect') {
    const first = Math.ceil(n / 2);
    const second = n - first;
    const spread = (length: number, k: number) => Array.from({ length: k }, (_, i) => -length / 2 + ((i + 0.5) * length) / k);
    if (w >= h) {
      const top = spread(w, first).map(x => ({ x: r1(x), y: r1(-(h / 2 + SEAT_OFFSET)), rotation: 0 }));
      const bottom = spread(w, second).reverse().map(x => ({ x: r1(x), y: r1(h / 2 + SEAT_OFFSET), rotation: 180 }));
      return [...top, ...bottom];
    }
    const right = spread(h, first).map(y => ({ x: r1(w / 2 + SEAT_OFFSET), y: r1(y), rotation: 90 }));
    const left = spread(h, second).reverse().map(y => ({ x: r1(-(w / 2 + SEAT_OFFSET)), y: r1(y), rotation: 270 }));
    return [...right, ...left];
  }

  return [];
};

/** A shape's seats from its `seat_mode` and `seat_count`; a surviving seat keeps its section and chair. */
export const shapeSeats = (element: PlanElement): PlanSeat[] => {
  const mode = shapeSeatMode(element);
  if (!shapeSeatModes(element.kind).includes(mode)) return [];
  const count = mode === 'single' ? 1 : Math.floor(Number(element.props?.seat_count ?? 0));
  const old = new Map((element.seats ?? []).map(seat => [seat.id, seat]));
  const shared = (key: 'section' | 'chair'): string | undefined => {
    const values = new Set((element.seats ?? []).map(seat => seat[key]));
    return values.size === 1 ? [...values][0] : undefined;
  };
  const sharedSection = shared('section');
  const sharedChair = shared('chair');

  return shapeSeatSpots(element.kind, mode, element.w, element.h, count).map((spot, i) => {
    const id = `${element.id}.s${i + 1}`;
    const before = old.get(id);
    const seat: PlanSeat = { id, x: spot.x, y: spot.y, rotation: spot.rotation, label: String(i + 1) };
    const section = before ? before.section : sharedSection;
    const chair = before ? before.chair : sharedChair;
    if (section) seat.section = section;
    if (chair) seat.chair = chair;
    return seat;
  });
};

/**
 * An element's seats after its size changed: a shape from its seat choice,
 * a catalogue type from its rule, anything else as it was.
 */
export const reseatElement = (element: PlanElement, type: PlanElementType | null | undefined): PlanSeat[] | undefined => {
  if (type?.category === 'shape') {
    const seats = shapeSeats(element);
    return seats.length > 0 ? seats : undefined;
  }
  if (type?.seat_rule) return reseat(element, type.seat_rule);
  return element.seats;
};

/** Whether an element's seats count as chairs (tables, rows and shapes). */
export const seatsAreChairs = (category: PlanCategory | null | undefined): boolean =>
  category === 'table' || category === 'row' || category === 'shape';

/** "A", "B", … "Z", "AA", "AB", … for the n-th row (0-based). */
export const rowLetter = (n: number): string => {
  let s = '';
  let i = n;
  do {
    s = String.fromCharCode(65 + (i % 26)) + s;
    i = Math.floor(i / 26) - 1;
  } while (i >= 0);
  return s;
};
