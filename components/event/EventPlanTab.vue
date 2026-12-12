<script setup lang="ts">
import PlanCanvas from '~/components/plans/PlanCanvas.vue';
import FurnitureEditor from '~/components/plans/FurnitureEditor.vue';
import type { PortalEventStore } from '~/composables/usePortalEvent';
import type { EditorSaveOutcome, PlanDocument, PlanVersion } from '~/types/plans';
import type { UnseatedGuest } from '~/types/portal';
import { formatMoney } from '~/utils/format';
import { seatIndex } from '~/utils/seating';

/**
 * The Plan tab (docs/29 §6 screen 4): the room's structure and this
 * event's furniture, read-only. When the business marked the space as
 * adaptable (`can.rearrange`), the client may switch to the furniture
 * editor.
 *
 * Saving can be refused the way the panel's is (docs/28 §15.6): a drawing
 * that removes a sold seat is refused outright and names the seats; one
 * that takes guests off their seats is sent again only once the person has
 * seen who loses theirs; and a version conflict offers a reload.
 */
/** `editable`: the plan module's (docs/30 §3.3); without it, `can.rearrange`. */
const props = defineProps<{ store: PortalEventStore; editable?: boolean }>();

const { t, locale } = useI18n();
const catalogue = useElementTypes();
// The palette's labels are the business's words, in the app's language (docs/31 §2.3).
useOnLocaleChange(() => (catalogue.types.value.length ? catalogue.load(props.store.tenant.value) : undefined));

const detail = computed(() => props.store.detail.value!);
const plan = computed(() => detail.value.plan);
const structure = computed(() => detail.value.structure?.document ?? null);
const canRearrange = computed(() => detail.value.can.rearrange && props.editable !== false);

const editing = ref(false);

const startEditing = async () => {
  editing.value = true;
  if (!catalogue.types.value.length) await catalogue.load(props.store.tenant.value);
};

const asVersion = (): PlanVersion => ({ version: plan.value!.version, document: plan.value!.document });
/** Read by the editor once, when it mounts. */
const initial = ref<PlanVersion | null>(null);
watch(editing, (on) => { if (on) initial.value = asVersion(); }, { immediate: true });

/* ── save ─────────────────────────────────────────────────────────────── */

const unseated = ref<UnseatedGuest[] | null>(null);
let answer: ((yes: boolean) => void) | null = null;

const askUnseat = (guests: UnseatedGuest[]) => new Promise<boolean>((resolve) => {
  unseated.value = guests;
  answer = resolve;
});

const decide = (yes: boolean) => {
  answer?.(yes);
  answer = null;
  unseated.value = null;
};

/** Labels of the saved plan: a seat the new drawing removes is still named by the old one. */
const savedSeats = computed(() => seatIndex(plan.value?.document));
const labelOf = (seatId: string) => savedSeats.value.seats.get(seatId)?.label ?? seatId;

const save = async (doc: PlanDocument, baseVersion: number): Promise<EditorSaveOutcome> => {
  const labels = savedSeats.value;
  let result = await props.store.savePlan(baseVersion, doc);
  if (!result.ok && result.kind === 'unseat') {
    if (!(await askUnseat(result.guests))) return { ok: false, message: t('plan.unseat.kept') };
    result = await props.store.savePlan(baseVersion, doc, true);
  }

  if (result.ok) return { ok: true, version: asVersion() };

  switch (result.kind) {
    case 'version':
      return { ok: false, conflict: result.conflict, message: result.message };
    case 'sold':
      return { ok: false, message: t('plan.soldSeat', { seats: result.seats.map(id => labels.seats.get(id)?.label ?? id).join(', ') }) };
    case 'refused':
      return { ok: false, message: result.code && ['released', 'not_adaptable'].includes(result.code) ? t(`errors.${result.code}`) : result.message };
    case 'invalid': {
      const lines = Object.entries(result.errors).slice(0, 3).map(([path, messages]) => `${path}: ${messages[0]}`);
      return { ok: false, message: lines.length ? lines.join(' · ') : result.message };
    }
    default:
      return { ok: false, message: result.message };
  }
};

const reload = async (): Promise<PlanVersion> => {
  await props.store.reload();
  return asVersion();
};

/* ── summary ──────────────────────────────────────────────────────────── */

const extras = computed(() => plan.value?.summary?.extras ?? []);
const money = (value: string | number | null | undefined) => formatMoney(value, plan.value?.currency, locale.value);
</script>

<template>
  <div>
    <v-alert v-if="!plan" type="info" variant="tonal" data-testid="plan-none">{{ t('event.noPlan') }}</v-alert>

    <template v-else>
      <v-card v-if="editing && initial" elevation="0" border class="plan-tab__editor">
        <FurnitureEditor
          :initial="initial"
          :base="structure"
          :types="catalogue.types.value"
          :types-loading="catalogue.loading.value"
          :chair-colors="catalogue.chairColors.value"
          :save="save"
          :reload="reload"
          @close="editing = false"
        />
        <v-alert v-if="catalogue.error.value" type="error" variant="tonal" density="compact" class="ma-2">{{ catalogue.error.value }}</v-alert>
      </v-card>

      <template v-else>
        <div class="d-flex align-center flex-wrap ga-2 mb-2">
          <span class="text-body-2 text-medium-emphasis">
            <v-icon size="18">mdi-seat-outline</v-icon> {{ t('event.capacity', { n: detail.capacity_seated }) }}
          </span>
          <v-spacer />
          <v-btn
            v-if="canRearrange"
            color="primary"
            variant="tonal"
            prepend-icon="mdi-pencil-ruler"
            data-testid="plan-edit"
            @click="startEditing"
          >{{ t('plan.rearrange') }}</v-btn>
          <span v-else class="text-caption text-medium-emphasis" data-testid="plan-readonly">{{ t('plan.readonly') }}</span>
        </div>

        <v-card elevation="0" border class="plan-tab__canvas">
          <PlanCanvas :document="plan.document" :base="structure" controls />
        </v-card>

        <v-card v-if="extras.length" elevation="0" border class="mt-4" data-testid="plan-extras">
          <v-card-title class="text-subtitle-1">{{ t('plan.extras.title') }}</v-card-title>
          <v-list density="compact">
            <v-list-item v-for="line in extras" :key="line.type">
              <v-list-item-title>{{ line.count }} × {{ line.label }}</v-list-item-title>
              <template #append><span class="text-no-wrap">{{ money(line.total) }}</span></template>
            </v-list-item>
            <v-divider />
            <v-list-item>
              <v-list-item-title class="font-weight-medium">{{ t('plan.extras.total') }}</v-list-item-title>
              <template #append><span class="font-weight-medium text-no-wrap">{{ money(plan.extras_total) }}</span></template>
            </v-list-item>
          </v-list>
          <v-card-text class="text-caption text-medium-emphasis pt-0">{{ t('plan.extras.hint') }}</v-card-text>
        </v-card>
      </template>
    </template>

    <v-dialog :model-value="!!unseated" max-width="480" persistent>
      <v-card data-testid="unseat-dialog">
        <v-card-title>{{ t('plan.unseat.title') }}</v-card-title>
        <v-card-text>
          <p class="mb-2">{{ t('plan.unseat.body', unseated?.length ?? 0) }}</p>
          <v-list density="compact" class="py-0">
            <v-list-item v-for="guest in unseated ?? []" :key="guest.guest_id" prepend-icon="mdi-account-outline">
              <v-list-item-title>{{ guest.name ?? '—' }}</v-list-item-title>
              <v-list-item-subtitle>{{ t('seating.seatLabel', { seat: labelOf(guest.seat_id) }) }}</v-list-item-subtitle>
            </v-list-item>
          </v-list>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" data-testid="unseat-cancel" @click="decide(false)">{{ t('plan.unseat.keep') }}</v-btn>
          <v-btn color="warning" variant="flat" data-testid="unseat-confirm" @click="decide(true)">{{ t('plan.unseat.confirm') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.plan-tab__canvas {
  height: min(68vh, 640px);
  min-height: 320px;
  overflow: hidden;
}

.plan-tab__editor {
  height: calc(100vh - 210px);
  min-height: 460px;
  overflow: hidden;
}
</style>
