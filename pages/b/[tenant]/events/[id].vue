<script setup lang="ts">
import NotYetClient from '~/components/NotYetClient.vue';
import EventGuestsTab from '~/components/event/EventGuestsTab.vue';
import EventMenuTab from '~/components/event/EventMenuTab.vue';
import EventPaymentsTab from '~/components/event/EventPaymentsTab.vue';
import EventPlanTab from '~/components/event/EventPlanTab.vue';
import EventSeatingTab from '~/components/event/EventSeatingTab.vue';
import { formatDateTime, formatEventDates } from '~/utils/format';
import { eventTabs, tabSpec, type EventTab } from '~/utils/modules';

/**
 * One event (docs/29 §6 screen 4). Its tabs are the modules the business
 * switched on (root docs/30 §3.3, §6), in the server's order: Plan, Guests,
 * Seating, Menu, Payments (docs/31 §4.3). A server older than docs/30 sends no `modules`, and the
 * three tabs come from `can`. The tab is kept in the URL, so a reload or a
 * shared link lands on it. Visited tabs stay mounted underneath the others,
 * which keeps unsaved furniture while the person checks the guest list.
 */
const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const store = usePortalEvent();
const business = useBusiness();
const menu = useEventMenu({ onEventChanged: () => { void store.reload(); } });
const charges = useEventCharges({ onEventChanged: () => { void store.reload(); } });

const tenant = computed(() => String(route.params.tenant));
const id = computed(() => String(route.params.id));

watch([tenant, id], ([name, event]) => store.load(name, event), { immediate: true });

/* A prospect opening an event (an old link, a typed address) is told it opens once they are a client (docs/32 §5.1). */
const gate = ref(false);
watch(() => store.failure.value, (failure) => {
  gate.value = business.refusedAsNotClient(failure) === 'gate';
});

const detail = computed(() => store.detail.value);
const tabs = computed(() => (detail.value ? eventTabs(detail.value) : []));
const has = (type: EventTab) => !!tabSpec(tabs.value, type);
const editable = (type: EventTab) => tabSpec(tabs.value, type)?.editable ?? false;

const TAB_ICON: Record<EventTab, string> = {
  plan: 'mdi-floor-plan',
  guests: 'mdi-account-group-outline',
  seating: 'mdi-seat-outline',
  menu: 'mdi-silverware-fork-knife',
  payments: 'mdi-credit-card-clock-outline',
};

/** The tab in the URL when the event has it, else the first one. */
const tab = computed<EventTab | undefined>({
  get: () => tabs.value.find(spec => spec.type === route.query.tab)?.type ?? tabs.value[0]?.type,
  set: (value) => { if (value) void router.replace({ query: { ...route.query, tab: value } }); },
});

/*
 * The menu is loaded with the event when the menu module is on: the Guests
 * tab shows each guest's dish from it. It follows the guest list, since who
 * is invited and their tags change the dishes and the totals.
 */
const hasMenu = computed(() => has('menu'));
const guestsKey = computed(() => (detail.value?.guests ?? []).map(g => `${g.id}:${g.rsvp}:${[...g.tags].sort().join(',')}`).join('|'));

watch([hasMenu, () => detail.value?.id], ([on, eventId]) => {
  if (on && eventId && (menu.eventId.value !== eventId || !menu.view.value)) void menu.load(tenant.value, eventId);
}, { immediate: true });

watch(guestsKey, (now, before) => {
  if (hasMenu.value && menu.view.value && before !== undefined && now !== before) void menu.reload();
});

/* The charges, when the payments module is on (docs/31 §4.3). */
const hasPayments = computed(() => has('payments'));
watch([hasPayments, () => detail.value?.id], ([on, eventId]) => {
  if (on && eventId && (charges.eventId.value !== eventId || !charges.view.value)) void charges.load(tenant.value, eventId);
}, { immediate: true });

/*
 * After a language switch, everything the business wrote comes back in the
 * new language (docs/31 §2.3): the event, the menu (an unsaved draft is
 * kept; its ids do not change) and the charges' descriptions.
 */
useOnLocaleChange(async () => {
  if (!detail.value) return;
  await store.reload();
  if (hasMenu.value && menu.view.value) await menu.reload();
  if (hasPayments.value && charges.view.value) await charges.reload();
});

const brandName = computed(() => business.brand.value?.name || tenant.value);
const title = computed(() => detail.value?.title || detail.value?.resource?.name || t('event.untitled'));
const dates = computed(() => (detail.value ? formatEventDates(detail.value.starts_at, detail.value.ends_at, locale.value) : ''));
const closed = computed(() => detail.value?.state === 'released' || (!!detail.value && !detail.value.can.guests && !detail.value.can.seat && !tabs.value.some(spec => spec.editable)));
</script>

<template>
  <div>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" class="mb-2 px-1" :to="`/b/${encodeURIComponent(tenant)}/events`" data-testid="back-to-events">
      {{ t('home.events') }}
    </v-btn>

    <v-skeleton-loader v-if="store.loading.value && !detail" type="heading, image" />

    <NotYetClient v-else-if="gate" :tenant="tenant" :name="brandName" />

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

      <v-tabs v-if="tabs.length" v-model="tab" color="primary" grow class="mb-3 event-tabs">
        <v-tab v-for="spec in tabs" :key="spec.type" :value="spec.type" :prepend-icon="TAB_ICON[spec.type]" :data-testid="`tab-${spec.type}`">
          {{ t(`event.tabs.${spec.type}`) }}
        </v-tab>
      </v-tabs>
      <p v-else class="text-body-2 text-medium-emphasis" data-testid="event-no-tabs">{{ t('event.noModules') }}</p>

      <v-window v-model="tab" :touch="false">
        <v-window-item v-if="has('plan')" value="plan">
          <EventPlanTab :store="store" :editable="editable('plan')" />
        </v-window-item>
        <v-window-item v-if="has('guests')" value="guests">
          <EventGuestsTab :store="store" :editable="editable('guests')" :menu="hasMenu ? menu : null" :seats="has('seating') || !detail.modules" />
        </v-window-item>
        <v-window-item v-if="has('seating')" value="seating">
          <EventSeatingTab :store="store" :editable="editable('seating')" />
        </v-window-item>
        <v-window-item v-if="hasMenu" value="menu">
          <EventMenuTab :menu="menu" :event="store" :business="brandName" />
        </v-window-item>
        <v-window-item v-if="hasPayments" value="payments">
          <EventPaymentsTab :charges="charges" :editable="editable('payments')" :business="brandName" />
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
