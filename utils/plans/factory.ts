import type { PlanDocument, PlanElement, PlanElementType } from '~/types/plans';
import { newElementId, round1, takenIds } from '~/utils/plans/geometry';
import { reseat, rowLetter } from '~/utils/plans/seats';

/*
 * New elements from the business's catalogue, copied from
 * starter_kit_nuxt_admin/utils/plans/factory.ts. The client places every
 * type with one tap: a line or a free polygon gets a default shape, which it
 * can then move, rotate and resize (the panel also draws those point by
 * point; the portal does not).
 */

/** The next free table number in a document: one more than the highest. */
export const nextTableNumber = (doc: PlanDocument): number => {
  let max = 0;
  for (const el of doc.elements) {
    const n = Number(el.props?.table_number);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
};

/** The next row letter: A for the first row in the document, then B, … */
export const nextRowLabel = (doc: PlanDocument, typesByKey: Map<string, PlanElementType>): string => {
  const rows = doc.elements.filter(el => el.type && typesByKey.get(el.type)?.category === 'row').length;
  return rowLetter(rows);
};

/** Copies a type's icon into the document, so the document stays self-contained (docs/28 §4.2). */
export const embedIcon = (doc: PlanDocument, type: PlanElementType): string | null => {
  if (!type.icon) return null;
  doc.icons[type.key] = type.icon;
  return type.key;
};

/** A polygon type placed whole (a triangle) names its points in `defaults.points`. */
export const defaultPoints = (type: PlanElementType): [number, number][] | null => {
  const points = type.defaults?.points;
  if (!Array.isArray(points) || points.length < 3) return null;
  return points.map(([x, y]) => [round1(Number(x)), round1(Number(y))] as [number, number]);
};

const applyDefaults = (el: PlanElement, type: PlanElementType): void => {
  const d = type.defaults ?? {};
  if (d.thickness !== undefined) el.thickness = d.thickness;
  if (d.angle !== undefined) el.angle = d.angle;
  if (d.leaves !== undefined) el.leaves = d.leaves;
  if (d.zone) el.zone = { standing_per_m2: d.zone.standing_per_m2 };
  if (d.text !== undefined) el.text = d.text;
  if (d.font_size !== undefined) el.font_size = d.font_size;
  if (type.kind === 'polyline' && el.thickness === undefined) el.thickness = 4;
};

/**
 * A new element of a catalogue type, centred on (x, y): the type's size,
 * style, icon and kind-specific defaults, a table number or a row letter,
 * and its seats from the type's rule.
 */
export const elementFromType = (
  type: PlanElementType,
  x: number,
  y: number,
  doc: PlanDocument,
  typesByKey: Map<string, PlanElementType>,
): PlanElement => {
  const w = type.default_w || 100;
  const h = type.default_h || 100;
  const el: PlanElement = {
    id: newElementId(takenIds(doc)),
    kind: type.kind,
    layer: type.layer ?? 'furniture',
    type: type.key,
    label: null,
    x: round1(x),
    y: round1(y),
    w,
    h,
    rotation: 0,
    style: {
      fill: type.style?.fill ?? null,
      stroke: type.style?.stroke ?? null,
      stroke_width: type.style?.stroke_width ?? null,
    },
  };

  applyDefaults(el, type);

  const icon = embedIcon(doc, type);
  if (icon) el.style = { ...el.style, icon };

  if (type.kind === 'polyline') {
    const thickness = el.thickness ?? 4;
    el.points = [[round1(-w / 2), 0], [round1(w / 2), 0]];
    el.h = Math.max(thickness, 1);
  } else if (type.kind === 'polygon') {
    el.points = defaultPoints(type)
      ?? [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([a, b]) => [round1(a), round1(b)]) as [number, number][];
  }

  if (type.category === 'table' && type.seat_rule) {
    const n = nextTableNumber(doc);
    el.label = String(n);
    el.props = { ...(el.props ?? {}), table_number: n };
  }
  if (type.category === 'row') {
    el.props = { ...(el.props ?? {}), row_label: nextRowLabel(doc, typesByKey) };
  }

  if (type.seat_rule) el.seats = reseat(el, type.seat_rule);

  return el;
};
