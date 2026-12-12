<script setup lang="ts">
import EventCard from '~/components/EventCard.vue';
import type { PortalEventRow } from '~/types/portal';

/** All of the client's events with this business, held and confirmed. */
const { t } = useI18n();
const route = useRoute();
const { $services } = useNuxtApp();
const describe = useErrorText();

const tenant = computed(() => String(route.params.tenant));
const events = ref<PortalEventRow[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);

const load = async () => {
  loading.value = true;
  error.value = null;
  try {
    events.value = await $services.portal.events(tenant.value);
  } catch (e) {
    error.value = describe(e);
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

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">
      {{ error }}
      <template #append><v-btn variant="text" @click="load">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <v-skeleton-loader v-if="loading" type="card, card" />
    <v-row v-else-if="events.length" dense>
      <v-col v-for="event in events" :key="event.id" cols="12" md="6">
        <EventCard :event="event" :tenant="tenant" />
      </v-col>
    </v-row>
    <v-card v-else-if="!error" elevation="0" border class="pa-6 text-center text-body-2 text-medium-emphasis" data-testid="events-empty">
      {{ t('home.noEvents') }}
    </v-card>
  </div>
</template>
