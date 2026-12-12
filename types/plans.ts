/**
 * The floor-plan document (root docs/28 §4, §15): the contract every client
 * renders. The admin panel, this portal and the Flutter app share this
 * format, not code. Everything is in centimetres; a renderer applies one
 * scale factor.
 *
 * Copied from starter_kit_nuxt_admin/types/plans.ts and trimmed to what a
 * client reads and the restricted furniture editor writes.
 */

export type PlanKind = 'rect' | 'circle' | 'ellipse' | 'polyline' | 'polygon' | 'arc' | 'text' | 'icon';

export const PLAN_KINDS: PlanKind[] = ['rect', 'circle', 'ellipse', 'polyline', 'polygon', 'arc', 'text', 'icon'];

export type PlanLayer = 'structure' | 'furniture' | 'annotation';

export type PlanCategory =
  | 'table' | 'row' | 'seating' | 'shape' | 'structure' | 'zone' | 'service' | 'decor' | 'marker' | 'annotation';

/** In the server's order; the palette groups by it. */
export const PLAN_CATEGORIES: PlanCategory[] = [
  'table', 'row', 'seating', 'shape', 'structure', 'zone', 'service', 'decor', 'marker', 'annotation',
];

/** A seat, positioned relative to its element's centre and rotated with it. */
export interface PlanSeat {
  /** Always `<elementId>.s<n>`. Guest assignments and sales point at it. */
  id: string;
  x: number;
  y: number;
  rotation?: number;
  /** What a person reads: "4" at a table, "C12" in a row. */
  label?: string;
  section?: string;
  chair?: string;
}

export interface PlanElementStyle {
  fill?: string | null;
  stroke?: string | null;
  stroke_width?: number | null;
  /** A key of the document's `icons` dictionary. */
  icon?: string | null;
}

export type PlanPropValue = string | number | boolean | null;

export interface PlanElement {
  id: string;
  /** A known PlanKind; a reader draws anything else as its bounding box. */
  kind: PlanKind | string;
  layer: PlanLayer;
  type?: string | null;
  label?: string | null;
  /** Centre, size and rotation (degrees clockwise), whatever the kind. */
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  style?: PlanElementStyle;
  props?: Record<string, PlanPropValue>;
  seats?: PlanSeat[];
  /** polyline / polygon: relative to the centre, unrotated. */
  points?: [number, number][];
  thickness?: number;
  zone?: { standing_per_m2: number } | null;
  text?: string;
  font_size?: number;
  angle?: number;
  leaves?: number;
}

export interface PlanDocument {
  schema: 1;
  unit: 'cm';
  bounds: { w: number; h: number };
  /** SVG path data on a 24 × 24 viewbox, keyed by catalogue key. */
  icons: Record<string, string>;
  elements: PlanElement[];
}

export interface PlanExtra {
  type: string;
  label: string;
  count: number;
  unit_price: string;
  total: string;
}

/** Computed by the server on every save (docs/28 §15.3). */
export interface PlanSummary {
  element_count?: number;
  seats?: number;
  standing?: number;
  area_m2?: number;
  sections?: Record<string, number>;
  counts?: { type: string; count: number }[];
  extras?: PlanExtra[];
  extras_total?: string;
}

/** Where the editor puts a table's seats (docs/28 §15.2). */
export type SeatRule =
  | { type: 'around'; count: number }
  | { type: 'sides'; spacing: number; ends?: boolean }
  | { type: 'row'; spacing: number }
  | { type: 'single' };

export interface PlanElementDefaults {
  thickness?: number;
  angle?: number;
  leaves?: number;
  zone?: { standing_per_m2: number };
  text?: string;
  font_size?: number;
  /** A polygon placed whole (a triangle): its points, relative to the centre. */
  points?: [number, number][];
}

/**
 * One entry of the business's furniture catalogue, as the portal API gives
 * it (`GET /element-types`, docs/29 §5.7): the palette when rearranging.
 * `label` is already in the reader's language.
 */
export interface PlanElementType {
  key: string;
  label: string;
  category: PlanCategory;
  kind: PlanKind;
  /** Absent from the portal's answer: everything it lists is furniture. */
  layer?: PlanLayer;
  default_w: number;
  default_h: number;
  seat_rule: SeatRule | null;
  style: { fill?: string | null; stroke?: string | null; stroke_width?: number | null } | null;
  icon: string | null;
  defaults: PlanElementDefaults | null;
}

/** One saved version of a plan document. */
export interface PlanVersion {
  version: number;
  document: PlanDocument;
}

/** A version conflict's `data`: who saved in between, when the server says. */
export interface PlanConflict {
  version?: number;
  updated_by?: { id?: string; name: string } | null;
  updated_at?: string | null;
}

/** How a reader colours a seat. */
export type SeatState = 'free' | 'mine' | 'taken' | 'selected';

/** What the plan canvas reports about a pointer event on its stage. */
export interface StagePointer {
  evt: PointerEvent | MouseEvent | TouchEvent;
  /** Document coordinates, in cm. */
  pos: { x: number; y: number };
  /** True when the pointer hit no element: the background or the locked base. */
  onEmpty: boolean;
}

/** What the furniture editor's page answers to a save: the new version, a conflict, or why not. */
export type EditorSaveOutcome =
  | { ok: true; version: PlanVersion }
  | { ok: false; conflict?: PlanConflict | null; message: string };
