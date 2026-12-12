import type { Page } from '@playwright/test';

/**
 * The plan is a Konva canvas: read and clicked through window.Konva, where
 * every seat circle carries `seatId` and `seatState` (components/plans/
 * PlanSeatsNode.vue). Adapted from starter_kit_nuxt_admin/tests/e2e/
 * events.spec.ts.
 */

/** A row of ten seats, "A1"…"A10", as the rows generator draws one. */
export const seatRow = (id: string, letter: string, y: number) => ({
  id, kind: 'rect', layer: 'furniture', type: 'seat_row', x: 1000, y, w: 500, h: 50,
  label: letter, props: { row_label: letter },
  seats: Array.from({ length: 10 }, (_, i) => ({ id: `${id}.s${i + 1}`, x: -225 + 50 * i, y: 0, label: `${letter}${i + 1}` })),
});

/** A round table of ten, numbered like the banquet generator numbers them. */
export const table = (id: string, number: string, x: number, y: number) => ({
  id, kind: 'circle', layer: 'furniture', type: 'round_table_10', x, y, w: 180, h: 180, label: number,
  seats: Array.from({ length: 10 }, (_, i) => {
    const angle = (i * 2 * Math.PI) / 10;
    return {
      id: `${id}.s${i + 1}`,
      x: Math.round(125 * Math.sin(angle) * 10) / 10,
      y: Math.round(-125 * Math.cos(angle) * 10) / 10,
      rotation: Math.round((angle * 180) / Math.PI * 10) / 10,
      label: String(i + 1),
    };
  }),
});

/** Rows A and B, and table 7 behind them: 30 seats. */
export const BANQUET = {
  schema: 1, unit: 'cm', bounds: { w: 2000, h: 1500 }, icons: {},
  elements: [seatRow('rowA', 'A', 400), seatRow('rowB', 'B', 550), table('t7', '7', 1000, 1050)],
};

/** What the visible plan shows for one seat: `free`, `mine`, `taken` or `selected`. */
export const seatState = (page: Page, seatId: string) => page.evaluate((id) => {
  const konva = (window as unknown as { Konva: { stages: any[] } }).Konva;
  for (const stage of konva.stages) {
    if ((stage.container() as HTMLElement).offsetParent === null) continue;
    const seat = stage.find('.plan-seat').find((node: any) => node.getAttr('seatId') === id);
    if (seat) return { state: seat.getAttr('seatState') as string, fill: seat.fill() as string };
  }
  return null;
}, seatId);

/** Clicks one seat of the visible plan, where the canvas draws it. */
export const clickSeat = async (page: Page, seatId: string) => {
  const at = await page.evaluate((id) => {
    const konva = (window as unknown as { Konva: { stages: any[] } }).Konva;
    for (const stage of konva.stages) {
      const container = stage.container() as HTMLElement;
      if (container.offsetParent === null) continue;
      const seat = stage.find('.plan-seat').find((node: any) => node.getAttr('seatId') === id);
      if (!seat) continue;
      const box = seat.getClientRect();
      const origin = container.getBoundingClientRect();
      return { x: origin.x + box.x + box.width / 2, y: origin.y + box.y + box.height / 2 };
    }
    return null;
  }, seatId);
  if (!at) throw new Error(`seat ${seatId} is not on the visible plan`);
  await page.mouse.click(at.x, at.y);
};

/** Clicks the middle of one element of the visible plan (the editor selects it). */
export const clickElement = async (page: Page, elementId: string) => {
  const at = await page.evaluate((id) => {
    const konva = (window as unknown as { Konva: { stages: any[] } }).Konva;
    for (const stage of konva.stages) {
      const container = stage.container() as HTMLElement;
      if (container.offsetParent === null) continue;
      const node = stage.find('.plan-element').find((n: any) => n.id() === id);
      if (!node) continue;
      const box = node.getClientRect();
      const origin = container.getBoundingClientRect();
      return { x: origin.x + box.x + box.width / 2, y: origin.y + box.y + box.height / 2 };
    }
    return null;
  }, elementId);
  if (!at) throw new Error(`element ${elementId} is not on the visible plan`);
  await page.mouse.click(at.x, at.y);
};
