<script setup lang="ts">
import type { MenuView } from '~/types/menu';
import { plateSections } from '~/utils/menu';
import { formatMoney } from '~/utils/format';

/**
 * The totals (root docs/30 §4.5): who is counted (guests who have not
 * declined), the plates per dish, and the estimated total, always labelled
 * as an estimate: there is no payment and no invoice here.
 */
const props = defineProps<{ view: MenuView; business: string }>();

const { t, locale } = useI18n();

const sections = computed(() => plateSections(props.view));
const counted = computed(() => props.view.summary.adults + props.view.summary.children);
</script>

<template>
  <v-card elevation="0" border data-testid="menu-totals">
    <v-card-title class="text-subtitle-1 font-weight-bold">{{ t('menu.totals.title') }}</v-card-title>
    <v-card-text>
      <div class="d-flex flex-wrap ga-6 mb-2">
        <div>
          <div class="text-h6" data-testid="menu-totals-adults">{{ view.summary.adults }}</div>
          <div class="text-caption text-medium-emphasis">{{ t('menu.totals.adults') }}</div>
        </div>
        <div>
          <div class="text-h6" data-testid="menu-totals-children">{{ view.summary.children }}</div>
          <div class="text-caption text-medium-emphasis">{{ t('menu.totals.children') }}</div>
        </div>
      </div>
      <p class="text-caption text-medium-emphasis">{{ counted ? t('menu.totals.counted') : t('menu.totals.none') }}</p>

      <div v-for="section in sections" :key="section.menuId" class="mb-3">
        <div class="text-subtitle-2 font-weight-bold">{{ section.menuName }}</div>
        <div v-for="entry in section.groups" :key="entry.groupId" class="ml-2">
          <div class="text-caption text-medium-emphasis mt-1">{{ entry.groupName }}</div>
          <div
            v-for="plate in entry.plates"
            :key="plate.optionId"
            class="d-flex text-body-2"
            :class="{ 'text-medium-emphasis': plate.count === 0 }"
            data-testid="menu-plate"
            :data-dish="plate.name"
          >
            <span>{{ plate.name }}</span>
            <v-spacer />
            <span class="font-weight-medium" data-testid="menu-plate-count">{{ plate.count }}</span>
          </div>
        </div>
      </div>

      <template v-if="view.summary.estimated_total !== null">
        <v-divider class="my-2" />
        <div class="d-flex align-center">
          <span class="font-weight-medium">{{ t('menu.totals.total') }}</span>
          <v-spacer />
          <span class="text-h6" data-testid="menu-totals-estimate">{{ formatMoney(view.summary.estimated_total, view.currency, locale) }}</span>
        </div>
        <p class="text-caption text-medium-emphasis mb-0">{{ t('menu.totals.estimateNote', { business }) }}</p>
      </template>
    </v-card-text>
  </v-card>
</template>
