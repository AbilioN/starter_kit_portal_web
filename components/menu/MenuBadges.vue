<script setup lang="ts">
import { ALLERGENS, MENU_TAGS } from '~/types/menu';

/**
 * A dish's diet tags and allergens (root docs/30 §4.1), in the reader's
 * language. Keys this app does not know are left out rather than shown raw.
 */
const props = defineProps<{ tags: string[]; allergens: string[] }>();

const { t } = useI18n();

const tags = computed(() => props.tags.filter(tag => (MENU_TAGS as readonly string[]).includes(tag)));
const allergens = computed(() => props.allergens.filter(a => (ALLERGENS as readonly string[]).includes(a)));
</script>

<template>
  <div v-if="tags.length || allergens.length" class="d-flex flex-wrap align-center ga-1 mt-1">
    <v-chip
      v-for="tag in tags"
      :key="tag"
      size="x-small"
      color="success"
      variant="tonal"
      prepend-icon="mdi-leaf"
      :data-testid="`dish-tag-${tag}`"
    >{{ t(`menu.tags.${tag}`) }}</v-chip>
    <span v-if="allergens.length" class="text-caption text-medium-emphasis ml-1" data-testid="dish-allergens">
      <v-icon size="14" color="warning">mdi-alert-circle-outline</v-icon>
      {{ t('menu.allergensLabel') }}: {{ allergens.map(a => t(`menu.allergens.${a}`)).join(', ') }}
    </span>
  </div>
</template>
