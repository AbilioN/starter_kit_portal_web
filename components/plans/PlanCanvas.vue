<script setup lang="ts">
import type { KonvaEventObject } from 'konva/lib/Node';
import type { Context } from 'konva/lib/Context';
import type { Stage } from 'konva/lib/Stage';
import type { PlanDocument, PlanElement, PlanLayer, SeatState, StagePointer } from '~/types/plans';
import PlanElementNode from '~/components/plans/PlanElementNode.vue';
import PlanSeatsNode from '~/components/plans/PlanSeatsNode.vue';

/**
 * The plan renderer (root docs/28 §8.2, docs/29 §6), adapted from
 * starter_kit_nuxt_admin/components/plans/PlanCanvas.vue. One document in
 * centimetres, one scale factor: the stage carries the zoom and pan, every
 * shape stays in real units.
 *
 * Changes from the panel's copy, for a client on a phone:
 * - two-finger pinch zooms around the fingers, and one finger pans;
 * - `interactiveLayers` limits which layers answer the pointer, so a client
 *   rearranging furniture cannot grab an annotation;
 * - `stage-click` fires for a tap that did not pan, which is how the editor
 *   clears its selection without fighting the pan gesture;
 * - `viewCentre()` says where the middle of the screen is in the room,
 *   where a new piece of furniture is put.
 *
 * Layers draw in a fixed order: the base (the room's structure, never
 * answering the pointer), structure, furniture, annotation, seats.
 */
const props = withDefaults(defineProps<{
  document: PlanDocument;
  base?: PlanDocument | null;
  hiddenLayers?: PlanLayer[];
  /** Elements answer the pointer (selection, drag). */
  interactive?: boolean;
  /** Which of the document's layers answer when `interactive`. */
  interactiveLayers?: PlanLayer[];
  draggable?: boolean;
  seatStates?: Record<string, SeatState>;
  seatsInteractive?: boolean;
  chairColors?: Record<string, string>;
  showSeatLabels?: boolean;
  hiddenSeatsFor?: string[];
  panEnabled?: boolean;
  /** Small zoom buttons in a corner. */
  controls?: boolean;
}>(), {
  base: null,
  hiddenLayers: () => [],
  interactive: false,
  interactiveLayers: () => ['structure', 'furniture', 'annotation'],
  draggable: false,
  seatStates: () => ({}),
  seatsInteractive: false,
  chairColors: () => ({}),
  showSeatLabels: true,
  hiddenSeatsFor: () => [],
  panEnabled: true,
  controls: false,
});

const emit = defineEmits<{
  'element-pointerdown': [id: string, e: KonvaEventObject<PointerEvent>];
  'element-dragmove': [id: string, e: KonvaEventObject<DragEvent>];
  'element-dragend': [id: string, e: KonvaEventObject<DragEvent>];
  'seat-click': [seatId: string, elementId: string];
  'stage-click': [p: StagePointer];
}>();

const { t } = useI18n();
const host = ref<HTMLElement | null>(null);
const stageRef = ref<{ getNode: () => Stage } | null>(null);
const size = reactive({ w: 0, h: 0 });
const view = reactive({ x: 0, y: 0, scale: 1 });

const MIN_SCALE = 0.02;
const MAX_SCALE = 8;
const MARGIN_PX = 16;

const stage = (): Stage | null => stageRef.value?.getNode() ?? null;

const pinching = ref(false);

const stageConfig = computed(() => ({
  width: size.w,
  height: size.h,
  x: view.x,
  y: view.y,
  scaleX: view.scale,
  scaleY: view.scale,
  draggable: props.panEnabled && !pinching.value,
}));

const bounds = computed(() => props.base?.bounds ?? props.document.bounds ?? { w: 2000, h: 1500 });

const boundsRect = computed(() => ({
  name: 'plan-bounds',
  x: 0,
  y: 0,
  width: bounds.value.w,
  height: bounds.value.h,
  fill: '#FFFFFF',
  stroke: '#CBD5E1',
  strokeWidth: 1,
  strokeScaleEnabled: false,
}));

const visible = (el: PlanElement) => !props.hiddenLayers.includes(el.layer);
const listens = (layer: PlanLayer) => props.interactive && props.interactiveLayers.includes(layer);

const byLayer = (doc: PlanDocument | null | undefined, layer: PlanLayer): PlanElement[] =>
  (doc?.elements ?? []).filter(el => el.layer === layer && visible(el));

const baseStructure = computed(() => byLayer(props.base, 'structure'));
const mainStructure = computed(() => byLayer(props.document, 'structure'));
const furniture = computed(() => byLayer(props.document, 'furniture'));
const annotation = computed(() => byLayer(props.document, 'annotation'));
const withSeats = computed(() => props.document.elements.filter(el => visible(el) && (el.seats?.length ?? 0) > 0));
const hiddenSeats = computed(() => new Set(props.hiddenSeatsFor));

const layers = computed(() => [
  { name: 'structure' as PlanLayer, elements: mainStructure.value },
  { name: 'furniture' as PlanLayer, elements: furniture.value },
  { name: 'annotation' as PlanLayer, elements: annotation.value },
]);

/* ── view ─────────────────────────────────────────────────────────────── */

/** Shows the whole room, centred. */
const fit = () => {
  if (size.w === 0 || size.h === 0) return;
  const { w, h } = bounds.value;
  const scale = Math.min((size.w - MARGIN_PX * 2) / w, (size.h - MARGIN_PX * 2) / h);
  view.scale = Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE);
  view.x = (size.w - w * view.scale) / 2;
  view.y = (size.h - h * view.scale) / 2;
};

/** Zooms around a screen point (the pointer, the fingers, or the centre). */
const zoomAt = (factor: number, at?: { x: number; y: number }) => {
  const point = at ?? { x: size.w / 2, y: size.h / 2 };
  const old = view.scale;
  const next = Math.min(Math.max(old * factor, MIN_SCALE), MAX_SCALE);
  const docX = (point.x - view.x) / old;
  const docY = (point.y - view.y) / old;
  view.scale = next;
  view.x = point.x - docX * next;
  view.y = point.y - docY * next;
};

/** The middle of what is on screen, in room coordinates (cm). */
const viewCentre = (): { x: number; y: number } => ({
  x: (size.w / 2 - view.x) / view.scale,
  y: (size.h / 2 - view.y) / view.scale,
});

const onWheel = (e: KonvaEventObject<WheelEvent>) => {
  e.evt.preventDefault();
  const pointer = stage()?.getPointerPosition() ?? undefined;
  zoomAt(e.evt.deltaY > 0 ? 1 / 1.1 : 1.1, pointer);
};

const onStageDrag = (e: KonvaEventObject<DragEvent>) => {
  const s = stage();
  // Element drags bubble up to the stage; only the stage's own drag pans.
  if (!s || e.target !== s) return;
  view.x = s.x();
  view.y = s.y();
};

/* ── pinch ────────────────────────────────────────────────────────────── */

let pinch: { distance: number; centre: { x: number; y: number } } | null = null;

const touchPoints = (evt: TouchEvent): [{ x: number; y: number }, { x: number; y: number }] | null => {
  const s = stage();
  if (!s || evt.touches.length < 2) return null;
  const box = s.container().getBoundingClientRect();
  const a = evt.touches[0]!;
  const b = evt.touches[1]!;
  return [
    { x: a.clientX - box.left, y: a.clientY - box.top },
    { x: b.clientX - box.left, y: b.clientY - box.top },
  ];
};

const onTouchMove = (e: KonvaEventObject<TouchEvent>) => {
  const points = touchPoints(e.evt);
  if (!points) return;
  e.evt.preventDefault();
  const s = stage();
  if (s?.isDragging()) s.stopDrag();
  pinching.value = true;
  const [a, b] = points;
  const centre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const distance = Math.hypot(a.x - b.x, a.y - b.y);
  if (pinch && pinch.distance > 0) {
    zoomAt(distance / pinch.distance, centre);
    view.x += centre.x - pinch.centre.x;
    view.y += centre.y - pinch.centre.y;
  }
  pinch = { distance, centre };
};

const onTouchEnd = (e: KonvaEventObject<TouchEvent>) => {
  if (e.evt.touches.length < 2) {
    pinch = null;
    pinching.value = false;
  }
};

/* ── pointer ──────────────────────────────────────────────────────────── */

const docPointer = (): { x: number; y: number } => {
  const p = stage()?.getRelativePointerPosition();
  return p ? { x: p.x, y: p.y } : { x: 0, y: 0 };
};

const onStageClick = (e: KonvaEventObject<MouseEvent | TouchEvent>) => {
  emit('stage-click', { evt: e.evt, pos: docPointer(), onEmpty: e.target === stage() || e.target.name() === 'plan-bounds' });
};

/* ── size ─────────────────────────────────────────────────────────────── */

let observer: ResizeObserver | null = null;
let fitted = false;

onMounted(() => {
  if (!host.value) return;
  observer = new ResizeObserver(([entry]) => {
    if (!entry) return;
    size.w = Math.floor(entry.contentRect.width);
    size.h = Math.floor(entry.contentRect.height);
    if (!fitted && size.w > 0 && size.h > 0) {
      fitted = true;
      fit();
    }
  });
  observer.observe(host.value);
});

onBeforeUnmount(() => observer?.disconnect());

defineExpose({ stage, fit, zoomAt, viewCentre, view });
</script>

<template>
  <div ref="host" class="plan-canvas" data-testid="plan-canvas">
    <konva-stage
      v-if="size.w > 0 && size.h > 0"
      ref="stageRef"
      :config="stageConfig"
      @wheel="onWheel"
      @dragmove="onStageDrag"
      @dragend="onStageDrag"
      @touchmove="onTouchMove"
      @touchend="onTouchEnd"
      @click="onStageClick"
      @tap="onStageClick"
    >
      <konva-layer :config="{ listening: true }">
        <konva-rect :config="boundsRect" />
      </konva-layer>

      <konva-layer>
        <konva-group :config="{ name: 'layer-base', listening: false }">
          <PlanElementNode
            v-for="el in baseStructure"
            :key="`base-${el.id}`"
            :element="el"
            :icons="base?.icons ?? {}"
            :listening="false"
          />
        </konva-group>

        <konva-group v-for="layer in layers" :key="layer.name" :config="{ name: `layer-${layer.name}`, listening: listens(layer.name) }">
          <PlanElementNode
            v-for="el in layer.elements"
            :key="el.id"
            :element="el"
            :icons="document.icons"
            :listening="listens(layer.name)"
            :draggable="draggable && listens(layer.name)"
            @pointerdown="(e) => emit('element-pointerdown', el.id, e)"
            @dragmove="(e) => emit('element-dragmove', el.id, e)"
            @dragend="(e) => emit('element-dragend', el.id, e)"
          />
        </konva-group>

        <konva-group :config="{ name: 'layer-seats', listening: seatsInteractive }">
          <template v-for="el in withSeats" :key="`seats-${el.id}`">
            <PlanSeatsNode
              v-if="!hiddenSeats.has(el.id)"
              :element="el"
              :states="seatStates"
              :chair-colors="chairColors"
              :show-labels="showSeatLabels"
              :interactive="seatsInteractive"
              @seat-click="(seatId, elementId) => emit('seat-click', seatId, elementId)"
            />
          </template>
        </konva-group>

        <slot name="overlay" />
      </konva-layer>
    </konva-stage>

    <div v-if="controls" class="plan-canvas__controls">
      <v-btn icon="mdi-plus" size="small" variant="tonal" :aria-label="t('plan.zoomIn')" @click="zoomAt(1.25)" />
      <v-btn icon="mdi-minus" size="small" variant="tonal" :aria-label="t('plan.zoomOut')" @click="zoomAt(0.8)" />
      <v-btn icon="mdi-fit-to-screen-outline" size="small" variant="tonal" :aria-label="t('plan.fit')" @click="fit" />
    </div>
  </div>
</template>

<style scoped>
.plan-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 240px;
  overflow: hidden;
  background: #F1F5F9;
  touch-action: none;
}

.plan-canvas__controls {
  position: absolute;
  right: 8px;
  bottom: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.plan-canvas__controls :deep(.v-btn) {
  background: rgba(var(--v-theme-surface), 0.92);
}
</style>
