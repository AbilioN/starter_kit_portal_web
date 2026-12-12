<script setup lang="ts">
import type { PlanElement, PlanSeat, SeatState } from '~/types/plans';
import { SEAT_RADIUS } from '~/utils/plans/seats';
import { SEAT_FILL } from '~/utils/seating';

/**
 * An element's seats, drawn in the seating layer above all furniture
 * (root docs/28 §4.2). Adapted from the panel's PlanSeatsNode.vue: the
 * states are the client's — free, one of my guests, taken (sold at the box
 * office, never named) and selected.
 *
 * The group follows the element's centre and rotation; labels are
 * counter-rotated so "C12" reads upright on a rotated row.
 */
const props = defineProps<{
  element: PlanElement;
  states?: Record<string, SeatState>;
  chairColors?: Record<string, string>;
  showLabels?: boolean;
  interactive?: boolean;
}>();

const emit = defineEmits<{
  'seat-click': [seatId: string, elementId: string];
}>();

const group = computed(() => ({
  x: props.element.x,
  y: props.element.y,
  rotation: props.element.rotation || 0,
  listening: !!props.interactive,
}));

const fillOf = (seat: PlanSeat): string => {
  const state = props.states?.[seat.id];
  if (state) return SEAT_FILL[state];
  return (seat.chair && props.chairColors?.[seat.chair]) || SEAT_FILL.free;
};

const seatConfig = (seat: PlanSeat) => ({
  name: 'plan-seat',
  // A plain attribute the browser tests find a seat by (window.Konva.stages).
  seatId: seat.id,
  seatState: props.states?.[seat.id] ?? 'free',
  x: seat.x,
  y: seat.y,
  radius: SEAT_RADIUS,
  fill: fillOf(seat),
  stroke: '#64748B',
  strokeWidth: 2,
  // A fingertip is bigger than a chair at this zoom: the hit area is wider than the dot.
  hitStrokeWidth: 16,
});

const labelConfig = (seat: PlanSeat) => {
  const state = props.states?.[seat.id];
  return {
    x: seat.x,
    y: seat.y,
    offsetX: SEAT_RADIUS,
    offsetY: 7,
    width: SEAT_RADIUS * 2,
    rotation: -(props.element.rotation || 0),
    text: seat.label ?? '',
    fontSize: 13,
    align: 'center',
    fill: state && state !== 'free' ? '#FFFFFF' : '#334155',
    listening: false,
  };
};
</script>

<template>
  <konva-group :config="group">
    <template v-for="seat in element.seats ?? []" :key="seat.id">
      <konva-circle
        :config="seatConfig(seat)"
        @click="emit('seat-click', seat.id, element.id)"
        @tap="emit('seat-click', seat.id, element.id)"
      />
      <konva-text v-if="showLabels && seat.label" :config="labelConfig(seat)" />
    </template>
  </konva-group>
</template>
