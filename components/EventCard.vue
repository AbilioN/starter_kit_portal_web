<script setup lang="ts">
import type { PortalEventRow } from '~/types/portal';
import { formatDateTime, formatEventDates } from '~/utils/format';

/** One of the client's events: dates, place, state and how seating is going. */
const props = defineProps<{ event: PortalEventRow; tenant: string }>();

const { t, locale } = useI18n();

const title = computed(() => props.event.title || props.event.resource?.name || t('event.untitled'));
const dates = computed(() => formatEventDates(props.event.starts_at, props.event.ends_at, locale.value));
</script>

<template>
  <v-card
    :to="`/b/${encodeURIComponent(tenant)}/events/${encodeURIComponent(event.id)}`"
    elevation="0"
    border
    class="h-100"
    :data-testid="`event-card-${event.id}`"
  >
    <v-card-item>
      <template #prepend>
        <v-avatar color="primary" variant="tonal" rounded="lg"><v-icon>mdi-calendar-star</v-icon></v-avatar>
      </template>
      <v-card-title class="text-subtitle-1 font-weight-bold">{{ title }}</v-card-title>
      <v-card-subtitle>{{ dates }}</v-card-subtitle>
      <template #append>
        <v-chip v-if="event.state === 'held'" size="small" color="warning" variant="tonal">{{ t('event.state.held') }}</v-chip>
        <v-chip v-else-if="event.state === 'confirmed'" size="small" color="success" variant="tonal">{{ t('event.state.confirmed') }}</v-chip>
      </template>
    </v-card-item>
    <v-card-text class="d-flex flex-wrap ga-4 text-body-2 text-medium-emphasis pt-0">
      <span v-if="event.resource?.name"><v-icon size="16">mdi-map-marker-outline</v-icon> {{ event.resource.name }}</span>
      <span><v-icon size="16">mdi-account-group-outline</v-icon> {{ t('event.guestCount', { n: event.guest_count ?? 0 }, event.guest_count ?? 0) }}</span>
      <span><v-icon size="16">mdi-seat-outline</v-icon> {{ t('event.seatedOf', { seated: event.seated_count ?? 0, capacity: event.capacity_seated ?? 0 }) }}</span>
    </v-card-text>
    <v-card-text v-if="event.state === 'held' && event.hold_expires_at" class="pt-0 text-caption text-warning">
      {{ t('event.holdUntil', { at: formatDateTime(event.hold_expires_at, locale) }) }}
    </v-card-text>
  </v-card>
</template>
