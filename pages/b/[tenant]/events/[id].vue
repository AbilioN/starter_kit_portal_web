<script setup lang="ts">
import EventGuestsTab from '~/components/event/EventGuestsTab.vue';
import EventPlanTab from '~/components/event/EventPlanTab.vue';
import EventSeatingTab from '~/components/event/EventSeatingTab.vue';
import { formatDateTime, formatEventDates } from '~/utils/format';

/**
 * One event (docs/29 §6 screen 4), in three tabs: Plan, Guests, Seating.
 * The tab is kept in the URL, so a reload or a shared link lands on it.
 * Visited tabs stay mounted underneath the others, which keeps unsaved
 * furniture while the person checks the guest list.
 */
const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const store = usePortalEvent();

const tenant = computed(() => String(route.params.tenant));
const id = computed(() => String(route.params.id));

const TABS = ['plan', 'guests', 'seating'] as const;
type Tab = typeof TABS[number];
const tab = computed<Tab>({
  get: () => ((TABS as readonly string[]).includes(String(route.query.tab)) ? route.query.tab as Tab : 'plan'),
  set: (value) => { void router.replace({ query: { ...route.query, tab: value } }); },
});

watch([tenant, id], ([business, event]) => store.load(business, event), { immediate: true });

const detail = computed(() => store.detail.value);
const title = computed(() => detail.value?.title || detail.value?.resource?.name || t('event.untitled'));
const dates = computed(() => (detail.value ? formatEventDates(detail.value.starts_at, detail.value.ends_at, locale.value) : ''));
const closed = computed(() => !!detail.value && !detail.value.can.guests && !detail.value.can.seat);
</script>

<template>
  <div>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" class="mb-2 px-1" :to="`/b/${encodeURIComponent(tenant)}/events`" data-testid="back-to-events">
      {{ t('home.events') }}
    </v-btn>

    <v-skeleton-loader v-if="store.loading.value && !detail" type="heading, image" />

    <v-card v-else-if="store.missing.value" elevation="0" border class="pa-6 text-center" data-testid="event-missing">
      <v-icon size="48" color="medium-emphasis">mdi-calendar-remove-outline</v-icon>
      <p class="text-body-1 mt-2 mb-0">{{ t('event.missing') }}</p>
    </v-card>

    <v-alert v-else-if="!detail && store.error.value" type="error" variant="tonal">
      {{ store.error.value }}
      <template #append><v-btn variant="text" @click="store.load(tenant, id)">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <template v-else-if="detail">
      <div class="mb-3">
        <h1 class="text-h5 font-weight-bold" data-testid="event-title">{{ title }}</h1>
        <div class="d-flex align-center flex-wrap ga-3 text-body-2 text-medium-emphasis mt-1">
          <span><v-icon size="16">mdi-calendar-outline</v-icon> {{ dates }}</span>
          <span v-if="detail.resource?.name"><v-icon size="16">mdi-map-marker-outline</v-icon> {{ detail.resource.name }}</span>
          <v-chip v-if="detail.state === 'held'" size="small" color="warning" variant="tonal">{{ t('event.state.held') }}</v-chip>
          <v-chip v-else-if="detail.state === 'confirmed'" size="small" color="success" variant="tonal">{{ t('event.state.confirmed') }}</v-chip>
        </div>
        <div v-if="detail.state === 'held' && detail.hold_expires_at" class="text-caption text-warning mt-1">
          {{ t('event.holdUntil', { at: formatDateTime(detail.hold_expires_at, locale) }) }}
        </div>
      </div>

      <v-alert v-if="closed" type="info" variant="tonal" density="compact" class="mb-3" data-testid="event-closed">{{ t('event.closed') }}</v-alert>

      <v-tabs v-model="tab" color="primary" grow class="mb-3 event-tabs">
        <v-tab value="plan" prepend-icon="mdi-floor-plan" data-testid="tab-plan">{{ t('event.tabs.plan') }}</v-tab>
        <v-tab value="guests" prepend-icon="mdi-account-group-outline" data-testid="tab-guests">{{ t('event.tabs.guests') }}</v-tab>
        <v-tab value="seating" prepend-icon="mdi-seat-outline" data-testid="tab-seating">{{ t('event.tabs.seating') }}</v-tab>
      </v-tabs>

      <v-window v-model="tab" :touch="false">
        <v-window-item value="plan">
          <EventPlanTab :store="store" />
        </v-window-item>
        <v-window-item value="guests">
          <EventGuestsTab :store="store" />
        </v-window-item>
        <v-window-item value="seating">
          <EventSeatingTab :store="store" />
        </v-window-item>
      </v-window>
    </template>
  </div>
</template>

<style scoped>
.event-tabs {
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
</style>
