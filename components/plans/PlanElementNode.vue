<script setup lang="ts">
import type { KonvaEventObject } from 'konva/lib/Node';
import type { Context } from 'konva/lib/Context';
import type { Shape } from 'konva/lib/Shape';
import type { PlanElement } from '~/types/plans';
import { PLAN_KINDS } from '~/types/plans';

/**
 * One element of a plan, drawn by its kind (root docs/28 §4, §15.1).
 * Copied unchanged from starter_kit_nuxt_admin/components/plans/PlanElementNode.vue:
 * the panel and the portal must draw a document the same way.
 *
 * The group sits at the element's centre with its rotation; every child is
 * drawn relative to that centre, so a move or a rotation is three numbers.
 * A kind this reader does not know is drawn as its bounding box with its
 * label — never an error, because a newer document may reach an older app.
 * Seats are drawn elsewhere (PlanSeatsNode), in the seating layer above.
 */
const props = defineProps<{
  element: PlanElement;
  icons: Record<string, string>;
  draggable?: boolean;
  listening?: boolean;
}>();

const emit = defineEmits<{
  pointerdown: [e: KonvaEventObject<PointerEvent>];
  dragmove: [e: KonvaEventObject<DragEvent>];
  dragend: [e: KonvaEventObject<DragEvent>];
  dblclick: [e: KonvaEventObject<MouseEvent>];
}>();

const el = computed(() => props.element);
const known = computed(() => (PLAN_KINDS as string[]).includes(el.value.kind));
const fill = computed(() => el.value.style?.fill ?? '#FFFFFF');
const stroke = computed(() => el.value.style?.stroke ?? '#334155');
const strokeWidth = computed(() => el.value.style?.stroke_width ?? 2);
const iconPath = computed(() => (el.value.style?.icon ? props.icons[el.value.style.icon] ?? null : null));

const group = computed(() => ({
  id: el.value.id,
  name: 'plan-element',
  x: el.value.x,
  y: el.value.y,
  rotation: el.value.rotation || 0,
  draggable: !!props.draggable,
  listening: props.listening !== false,
}));

const box = computed(() => ({
  x: -el.value.w / 2,
  y: -el.value.h / 2,
  width: el.value.w,
  height: el.value.h,
}));

const rect = computed(() => ({ ...box.value, fill: fill.value, stroke: stroke.value, strokeWidth: strokeWidth.value }));

const ellipse = computed(() => ({
  radiusX: el.value.w / 2,
  radiusY: el.value.h / 2,
  fill: fill.value,
  stroke: stroke.value,
  strokeWidth: strokeWidth.value,
}));

const flatPoints = computed(() => (el.value.points ?? []).flat());

const polyline = computed(() => {
  const thickness = el.value.thickness ?? 10;
  return {
    points: flatPoints.value,
    stroke: el.value.style?.stroke ?? el.value.style?.fill ?? '#1F2937',
    strokeWidth: thickness,
    lineCap: 'butt',
    lineJoin: 'miter',
    hitStrokeWidth: Math.max(thickness, 20),
  };
});

const polygon = computed(() => ({
  points: flatPoints.value,
  closed: true,
  fill: el.value.style?.fill ?? 'rgba(148, 163, 184, 0.15)',
  stroke: el.value.style?.stroke ?? '#64748B',
  strokeWidth: el.value.style?.stroke_width ?? 2,
}));

/**
 * A door: the hinge at the box's bottom-left corner, radius w, opening
 * `angle` degrees upwards. With two leaves, hinges at both bottom corners,
 * radius w/2 each, meeting in the middle.
 */
const arc = computed(() => {
  const { w, h } = el.value;
  const a = ((el.value.angle ?? 90) * Math.PI) / 180;
  const leaves = el.value.leaves === 2 ? 2 : 1;
  return {
    stroke: stroke.value,
    strokeWidth: el.value.style?.stroke_width ?? 3,
    fillEnabled: false,
    sceneFunc: (ctx: Context, shape: Shape) => {
      ctx.beginPath();
      if (leaves === 1) {
        const hx = -w / 2;
        const hy = h / 2;
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx + w * Math.cos(-a), hy + w * Math.sin(-a));
        ctx.arc(hx, hy, w, -a, 0, false);
      } else {
        const r = w / 2;
        const lx = -w / 2;
        const rx = w / 2;
        const hy = h / 2;
        ctx.moveTo(lx, hy);
        ctx.lineTo(lx + r * Math.cos(-a), hy + r * Math.sin(-a));
        ctx.arc(lx, hy, r, -a, 0, false);
        ctx.moveTo(rx, hy);
        ctx.lineTo(rx + r * Math.cos(Math.PI + a), hy + r * Math.sin(Math.PI + a));
        ctx.arc(rx, hy, r, Math.PI + a, Math.PI, true);
      }
      ctx.strokeShape(shape);
    },
    // The whole box answers a click, not only the thin arc.
    hitFunc: (ctx: Context, shape: Shape) => {
      ctx.beginPath();
      ctx.rect(-w / 2, -h / 2, w, h);
      ctx.closePath();
      ctx.fillStrokeShape(shape);
    },
  };
});

const text = computed(() => ({
  ...box.value,
  text: el.value.text ?? el.value.label ?? '',
  fontSize: el.value.font_size ?? 30,
  align: 'center',
  verticalAlign: 'middle',
  fill: el.value.style?.fill ?? '#111827',
  wrap: 'word',
}));

/** An icon on a 24 × 24 viewbox, scaled uniformly to `size` and centred. */
const iconConfig = (size: number, color: string) => {
  const s = size / 24;
  return {
    data: iconPath.value ?? '',
    x: -12 * s,
    y: -12 * s,
    scaleX: s,
    scaleY: s,
    fill: color,
    listening: false,
  };
};

const iconAlone = computed(() => iconConfig(Math.min(el.value.w, el.value.h), el.value.style?.fill ?? '#334155'));
const iconInside = computed(() => iconConfig(Math.min(el.value.w, el.value.h) * 0.6, el.value.style?.stroke ?? '#334155'));

/** A transparent box: what is clicked and selected when the visible shape is thin. */
const hitBox = computed(() => ({ ...box.value, fill: 'rgba(0,0,0,0.001)' }));

const unknownBox = computed(() => ({ ...box.value, stroke: '#94A3B8', strokeWidth: 2, dash: [10, 6], fill: 'rgba(148, 163, 184, 0.08)' }));

const label = computed(() => {
  const size = Math.min(Math.max(Math.min(el.value.w, el.value.h) * 0.3, 10), 60);
  return {
    ...box.value,
    text: el.value.label ?? '',
    fontSize: size,
    align: 'center',
    verticalAlign: 'middle',
    fill: '#1F2937',
    listening: false,
  };
});

const showLabel = computed(() => !!el.value.label && el.value.kind !== 'text' && !(iconPath.value && known.value));
const hasInsideIcon = computed(() => !!iconPath.value && ['rect', 'circle', 'ellipse'].includes(el.value.kind));
</script>

<template>
  <konva-group
    :config="group"
    @pointerdown="(e: KonvaEventObject<PointerEvent>) => emit('pointerdown', e)"
    @dragmove="(e: KonvaEventObject<DragEvent>) => emit('dragmove', e)"
    @dragend="(e: KonvaEventObject<DragEvent>) => emit('dragend', e)"
    @dblclick="(e: KonvaEventObject<MouseEvent>) => emit('dblclick', e)"
  >
    <template v-if="!known">
      <konva-rect :config="unknownBox" />
    </template>
    <konva-rect v-else-if="el.kind === 'rect'" :config="rect" />
    <konva-ellipse v-else-if="el.kind === 'circle' || el.kind === 'ellipse'" :config="ellipse" />
    <konva-line v-else-if="el.kind === 'polyline'" :config="polyline" />
    <konva-line v-else-if="el.kind === 'polygon'" :config="polygon" />
    <konva-shape v-else-if="el.kind === 'arc'" :config="arc" />
    <template v-else-if="el.kind === 'text'">
      <konva-rect :config="hitBox" />
      <konva-text :config="text" />
    </template>
    <template v-else-if="el.kind === 'icon'">
      <konva-rect :config="hitBox" />
      <konva-path v-if="iconPath" :config="iconAlone" />
      <konva-rect v-else :config="unknownBox" />
    </template>

    <konva-path v-if="hasInsideIcon" :config="iconInside" />
    <konva-text v-if="showLabel || !known" :config="label" />
  </konva-group>
</template>
