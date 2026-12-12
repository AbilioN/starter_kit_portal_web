<script setup lang="ts">
import EventCard from '~/components/EventCard.vue';
import NotYetClient from '~/components/NotYetClient.vue';
import type { PortalEventRow } from '~/types/portal';

/**
 * All of the client's events with this business, held and confirmed. A
 * prospect is refused them (403 `not_a_client`, root docs/32 §5.1) and is
 * told they open once they are a client.
 */
const { t } = useI18n();
const route = useRoute();
const { $services } = useNuxtApp();
const business = useBusiness();
const describe = useErrorText();

const tenant = computed(() => String(route.params.tenant));
const events = ref<PortalEventRow[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const gate = ref(false);

const load = async () => {
  loading.value = true;
  error.value = null;
  gate.value = false;
  try {
    events.value = await $services.portal.events(tenant.value);
  } catch (e) {
    if (business.refusedAsNotClient(e) === 'gate') gate.value = true;
    else error.value = describe(e);
  } finally {
    loading.value = false;
  }
};

onMounted(load);
// Titles and spaces are the business's words, in the app's language (docs/31 §2.3).
useOnLocaleChange(load);
</script>

<template>
  <div>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" class="mb-2 px-1" :to="`/b/${encodeURIComponent(tenant)}`">{{ t('home.back') }}</v-btn>
    <h1 class="text-h5 font-weight-bold mb-4">{{ t('home.events') }}</h1>

    <NotYetClient v-if="gate" :tenant="tenant" :name="business.brand.value?.name || tenant" />

    <v-alert v-else-if="error" type="error" variant="tonal" class="mb-4">
      {{ error }}
      <template #append><v-btn variant="text" @click="load">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <v-skeleton-loader v-if="loading" type="card, card" />
    <v-row v-else-if="events.length" dense>
      <v-col v-for="event in events" :key="event.id" cols="12" md="6">
        <EventCard :event="event" :tenant="tenant" />
      </v-col>
    </v-row>
    <v-card v-else-if="!error && !gate" elevation="0" border class="pa-6 text-center text-body-2 text-medium-emphasis" data-testid="events-empty">
      {{ t('home.noEvents') }}
    </v-card>
  </div>
</template>
