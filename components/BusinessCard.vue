<script setup lang="ts">
import BusinessAvatar from '~/components/BusinessAvatar.vue';
import type { DirectoryBusiness } from '~/types/platform';

/** One business in the directory. */
defineProps<{ business: DirectoryBusiness }>();

const kindLabel = useKindLabel();
</script>

<template>
  <v-card
    :to="`/directory/${encodeURIComponent(business.tenant)}`"
    elevation="0"
    border
    class="business-card h-100"
    :data-testid="`directory-card-${business.tenant}`"
  >
    <v-card-item>
      <template #prepend>
        <BusinessAvatar :name="business.name" :logo-url="business.logo_url" :color="business.primary_color" :size="52" />
      </template>
      <v-card-title class="text-subtitle-1 font-weight-bold">{{ business.name }}</v-card-title>
      <v-card-subtitle class="d-flex align-center flex-wrap ga-1">
        <span v-if="business.kind">{{ kindLabel(business.kind) }}</span>
        <span v-if="business.kind && business.city">·</span>
        <span v-if="business.city"><v-icon size="14">mdi-map-marker-outline</v-icon> {{ business.city }}</span>
      </v-card-subtitle>
    </v-card-item>
    <v-card-text v-if="business.description" class="business-card__description text-body-2 text-medium-emphasis">
      {{ business.description }}
    </v-card-text>
  </v-card>
</template>

<style scoped>
.business-card__description {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
