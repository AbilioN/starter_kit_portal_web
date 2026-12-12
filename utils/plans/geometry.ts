import type { PlanDocument, PlanElement } from '~/types/plans';

/*
 * Plan geometry, copied from starter_kit_nuxt_admin/utils/plans/geometry.ts
 * and trimmed to what a reader and the restricted furniture editor need.
 * The panel's copy also computes the live summary; here the server's
 * summary is shown as saved.
 */

/** A new room: 20 × 15 m, nothing in it. */
export const emptyDocument = (): PlanDocument => ({
  schema: 1,
  unit: 'cm',
  bounds: { w: 2000, h: 1500 },
  icons: {},
  elements: [],
});

/** A document from the wire with every part filled in, so a reader may rely on them. */
export const normaliseDocument = (doc: Partial<PlanDocument> | null | undefined): PlanDocument => ({
  ...emptyDocument(),
  ...(doc ?? {}),
  schema: 1,
  unit: 'cm',
  icons: { ...(doc?.icons ?? {}) },
  elements: Array.isArray(doc?.elements) ? doc!.elements : [],
  bounds: doc?.bounds ?? emptyDocument().bounds,
});

/** `e` + 8 random base36 characters: inside ^[A-Za-z0-9_-]{1,40}$. */
export const newElementId = (taken?: Set<string>): string => {
  for (;;) {
    let id = 'e';
    for (let i = 0; i < 8; i++) id += Math.floor(Math.random() * 36).toString(36);
    if (!taken?.has(id)) return id;
  }
};

export const round1 = (n: number): number => Math.round(n * 10) / 10;

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const pointsBox = (points: [number, number][]): Box => ({
  minX: Math.min(...points.map(p => p[0])),
  minY: Math.min(...points.map(p => p[1])),
  maxX: Math.max(...points.map(p => p[0])),
  maxY: Math.max(...points.map(p => p[1])),
});

/** Every element id in a document. */
export const takenIds = (doc: PlanDocument): Set<string> => new Set(doc.elements.map(e => e.id));

/**
 * Gives elements fresh ids when they collide with the document's, and
 * renumbers their seats to match.
 */
export const withFreshIds = (elements: PlanElement[], taken: Set<string>): PlanElement[] =>
  elements.map((el) => {
    const id = taken.has(el.id) || !/^[A-Za-z0-9_-]{1,40}$/.test(el.id) ? newElementId(taken) : el.id;
    taken.add(id);
    return {
      ...el,
      id,
      seats: el.seats?.map((seat, i) => ({ ...seat, id: `${id}.s${i + 1}` })),
    };
  });
