<script setup lang="ts">
import { useDisplay } from 'vuetify';
import PlanCanvas from '~/components/plans/PlanCanvas.vue';
import type { PortalEventStore } from '~/composables/usePortalEvent';
import type { PortalGuest } from '~/types/portal';
import { parseSeatInput, portalSeatStates, SEAT_FILL, seatIndex } from '~/utils/seating';

/**
 * The Seating tab (docs/29 §6 screen 4): the plan with each seat free, one
 * of the client's guests, or taken (sold at the box office — never named).
 *
 * Two ways to seat someone, as in the panel's seating tab
 * (starter_kit_nuxt_admin/components/events/EventSeatingTab.vue):
 * - tap a seat, then pick a guest for it (or empty it);
 * - per guest, "Seat…" and type the seat's label ("7 · 4", "C12").
 */
/** `editable`: the seating module's (docs/30 §3.3); without it, `can.seat`. */
const props = defineProps<{ store: PortalEventStore; editable?: boolean }>();

const { t } = useI18n();
const { smAndDown } = useDisplay();
const toast = useToast();

const detail = computed(() => props.store.detail.value!);
const plan = computed(() => detail.value.plan);
const structure = computed(() => detail.value.structure?.document ?? null);
const index = computed(() => seatIndex(plan.value?.document));
const seats = computed(() => detail.value.seats);
const guests = computed(() => detail.value.guests);
const editable = computed(() => detail.value.can.seat && props.editable !== false);
const seatedCount = computed(() => guests.value.filter(g => g.seat_id).length);

const labelOf = (seatId: string | null | undefined) => (seatId ? index.value.seats.get(seatId)?.label ?? seatId : '');

/* ── search: highlights where the matching guests sit ─────────────────── */

const search = ref('');
const onlyUnseated = ref(false);
const matches = computed(() => {
  const q = search.value.trim().toLowerCase();
  return [...guests.value]
    .filter(g => !onlyUnseated.value || !g.seat_id)
    .filter(g => !q || g.name.toLowerCase().includes(q) || (g.group_label ?? '').toLowerCase().includes(q))
    .sort((a, b) => Number(!!a.seat_id) - Number(!!b.seat_id) || a.name.localeCompare(b.name));
});

/* ── the seat map ─────────────────────────────────────────────────────── */

const pickedSeat = ref<string | null>(null);
const pickedGuest = ref<string | null>(null);
const seatError = ref<string | null>(null);

const highlighted = computed(() => {
  const ids = search.value.trim() ? matches.value.map(g => g.seat_id).filter((id): id is string => !!id) : [];
  return pickedSeat.value ? [...ids, pickedSeat.value] : ids;
});
const states = computed(() => portalSeatStates(seats.value, highlighted.value));

const picked = computed(() => (pickedSeat.value ? seats.value[pickedSeat.value] ?? {} : null));
const pickedTaken = computed(() => !!picked.value?.taken && !picked.value?.guest_id);

const onSeatClick = (seatId: string) => {
  pickedSeat.value = seatId;
  pickedGuest.value = seats.value[seatId]?.guest_id ?? null;
  seatError.value = null;
};

const closeSeat = () => {
  pickedSeat.value = null;
  seatError.value = null;
};

/** Unseated guests first: they are the ones looking for a chair. */
const guestItems = computed(() => [...guests.value]
  .sort((a, b) => Number(!!a.seat_id) - Number(!!b.seat_id) || a.name.localeCompare(b.name))
  .map(g => ({ value: g.id, title: g.seat_id ? `${g.name} (${labelOf(g.seat_id)})` : g.name })));

const seatPicked = async () => {
  if (!pickedSeat.value || !pickedGuest.value) return;
  const name = guests.value.find(g => g.id === pickedGuest.value)?.name ?? '';
  const seat = labelOf(pickedSeat.value);
  if (await props.store.seat(pickedSeat.value, pickedGuest.value)) {
    toast.success(t('seating.seatedAt', { name, seat }));
    closeSeat();
  } else {
    seatError.value = props.store.error.value;
  }
};

const emptyPicked = async () => {
  if (!pickedSeat.value) return;
  if (await props.store.seat(pickedSeat.value, null)) {
    toast.success(t('seating.emptied'));
    closeSeat();
  } else {
    seatError.value = props.store.error.value;
  }
};

/* ── "Seat…" by label ─────────────────────────────────────────────────── */

const seating = ref<PortalGuest | null>(null);
const seatText = ref('');
const seatTextError = ref<string | null>(null);

const openSeat = (guest: PortalGuest) => {
  seating.value = guest;
  seatText.value = guest.seat_id ? labelOf(guest.seat_id) : '';
  seatTextError.value = null;
};

const seatByLabel = async () => {
  if (!seating.value || !seatText.value.trim()) return;
  const parsed = parseSeatInput(seatText.value, index.value);
  if (parsed.ambiguous.length) {
    seatTextError.value = t('seating.ambiguous', { labels: parsed.ambiguous.join(', ') });
    return;
  }
  if (parsed.ids.length !== 1 || parsed.unknown.length) {
    seatTextError.value = parsed.unknown.length && parsed.ids.length === 0
      ? t('seating.unknown', { labels: parsed.unknown.join(', ') })
      : t('seating.oneSeat');
    return;
  }
  const seatId = parsed.ids[0]!;
  const occupant = seats.value[seatId];
  if (occupant?.taken && !occupant.guest_id) {
    seatTextError.value = t('seating.takenSeat', { seat: labelOf(seatId) });
    return;
  }
  const name = seating.value.name;
  if (!(await props.store.seat(seatId, seating.value.id))) {
    seatTextError.value = props.store.error.value;
    return;
  }
  toast.success(t('seating.seatedAt', { name, seat: labelOf(seatId) }));
  seating.value = null;
};

const unseat = async (guest: PortalGuest) => {
  if (!guest.seat_id) return;
  if (await props.store.seat(guest.seat_id, null)) toast.success(t('seating.emptied'));
  else toast.error(props.store.error.value ?? t('errors.generic'));
};
</script>

<template>
  <div>
    <v-alert v-if="!plan" type="info" variant="tonal" data-testid="seating-none">{{ t('event.noPlan') }}</v-alert>

    <v-row v-else>
      <v-col cols="12" md="7" lg="8">
        <v-card elevation="0" border class="seating__map">
          <PlanCanvas
            :document="plan.document"
            :base="structure"
            :seat-states="states"
            :seats-interactive="editable"
            controls
            @seat-click="onSeatClick"
          />
          <div class="seating__legend text-caption" data-testid="seat-legend">
            <span><i class="dot" :style="{ background: SEAT_FILL.free }" />{{ t('seating.legend.free') }}</span>
            <span><i class="dot" :style="{ background: SEAT_FILL.mine }" />{{ t('seating.legend.mine') }}</span>
            <span><i class="dot" :style="{ background: SEAT_FILL.taken }" />{{ t('seating.legend.taken') }}</span>
          </div>

          <!-- The chosen seat: a card in a corner, across the bottom on a phone. -->
          <div v-if="pickedSeat" class="seating__seat" :class="{ 'seating__seat--phone': smAndDown }">
            <v-card elevation="6" data-testid="seat-card">
              <v-card-title class="d-flex align-center text-subtitle-1">
                <span data-testid="seat-card-title">{{ t('seating.seatLabel', { seat: labelOf(pickedSeat) }) }}</span>
                <v-spacer />
                <v-btn icon="mdi-close" size="small" variant="text" :aria-label="t('common.close')" @click="closeSeat" />
              </v-card-title>
              <v-card-text class="pb-2">
                <v-alert v-if="seatError" type="error" variant="tonal" density="compact" class="mb-2" data-testid="seat-card-error">{{ seatError }}</v-alert>
                <p v-if="pickedTaken" class="text-body-2 mb-0" data-testid="seat-card-taken">{{ t('seating.takenHint') }}</p>
                <v-autocomplete
                  v-else
                  v-model="pickedGuest"
                  :items="guestItems"
                  :label="t('seating.guest')"
                  :no-data-text="t('guests.none')"
                  density="compact"
                  hide-details
                  data-testid="seat-card-guest"
                />
              </v-card-text>
              <v-card-actions v-if="!pickedTaken">
                <v-btn
                  v-if="picked?.guest_id"
                  variant="text"
                  color="error"
                  :loading="store.saving.value"
                  data-testid="seat-card-clear"
                  @click="emptyPicked"
                >{{ t('seating.empty') }}</v-btn>
                <v-spacer />
                <v-btn
                  color="primary"
                  variant="flat"
                  :disabled="!pickedGuest || pickedGuest === picked?.guest_id"
                  :loading="store.saving.value"
                  data-testid="seat-card-assign"
                  @click="seatPicked"
                >{{ t('seating.seatHere') }}</v-btn>
              </v-card-actions>
            </v-card>
          </div>
        </v-card>
        <p v-if="editable" class="text-caption text-medium-emphasis mt-1 mb-0">{{ t('seating.tapHint') }}</p>
      </v-col>

      <v-col cols="12" md="5" lg="4">
        <v-card elevation="0" border>
          <v-card-title class="d-flex align-center flex-wrap ga-2">
            <span class="text-subtitle-1 font-weight-bold">{{ t('guests.title') }}</span>
            <v-chip size="small" variant="tonal" data-testid="seating-counter">{{ t('guests.counter', { guests: guests.length, seated: seatedCount }) }}</v-chip>
          </v-card-title>
          <v-card-text class="pb-0">
            <v-text-field
              v-model="search"
              :placeholder="t('guests.search')"
              prepend-inner-icon="mdi-magnify"
              density="compact"
              hide-details
              clearable
              data-testid="seating-search"
            />
            <v-switch v-model="onlyUnseated" :label="t('seating.onlyUnseated')" color="primary" density="compact" hide-details class="mt-1" />
          </v-card-text>
          <v-list density="compact" class="seating__guests">
            <v-list-item v-for="guest in matches" :key="guest.id" data-testid="seating-row" :data-guest="guest.name">
              <v-list-item-title class="font-weight-medium">{{ guest.name }}</v-list-item-title>
              <v-list-item-subtitle>
                <span v-if="guest.seat_id" data-testid="seating-row-seat">{{ t('seating.seatLabel', { seat: labelOf(guest.seat_id) }) }}</span>
                <span v-else class="text-warning">{{ t('seating.notSeated') }}</span>
              </v-list-item-subtitle>
              <template v-if="editable" #append>
                <v-btn size="small" variant="tonal" data-testid="guest-seat" @click="openSeat(guest)">{{ t('seating.seatAction') }}</v-btn>
                <v-btn
                  v-if="guest.seat_id"
                  icon="mdi-seat-outline"
                  size="small"
                  variant="text"
                  :aria-label="t('seating.empty')"
                  :title="t('seating.empty')"
                  data-testid="guest-unseat"
                  @click="unseat(guest)"
                />
              </template>
            </v-list-item>
            <v-list-item v-if="!matches.length">
              <v-list-item-subtitle>{{ guests.length ? t('guests.noMatch') : t('seating.noGuests') }}</v-list-item-subtitle>
            </v-list-item>
          </v-list>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog :model-value="!!seating" max-width="420" @update:model-value="seating = null">
      <v-card data-testid="seat-label-form">
        <v-card-title>{{ t('seating.seatTitle', { name: seating?.name ?? '' }) }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="seatText"
            :label="t('seating.seatLabelField')"
            :hint="t('seating.seatLabelHint')"
            persistent-hint
            autofocus
            autocapitalize="characters"
            data-testid="seat-label-input"
            @keydown.enter="seatByLabel"
          />
          <v-alert v-if="seatTextError" type="error" variant="tonal" density="compact" class="mt-3" data-testid="seat-label-error">{{ seatTextError }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="seating = null">{{ t('common.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :disabled="!seatText.trim()" :loading="store.saving.value" data-testid="seat-label-save" @click="seatByLabel">{{ t('seating.seatHere') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.seating__map {
  position: relative;
  height: min(62vh, 620px);
  min-height: 320px;
  overflow: hidden;
}

.seating__legend {
  position: absolute;
  left: 8px;
  bottom: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding: 4px 8px;
  border-radius: 6px;
  background: rgba(var(--v-theme-surface), 0.92);
  pointer-events: none;
}

.seating__seat {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 300px;
  z-index: 2;
}

.seating__seat--phone {
  top: auto;
  left: 8px;
  bottom: 8px;
  width: auto;
}

.seating__guests {
  max-height: min(56vh, 560px);
  overflow-y: auto;
}

.dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-right: 4px;
  border-radius: 50%;
  border: 1px solid #64748B;
  vertical-align: middle;
}
</style>
