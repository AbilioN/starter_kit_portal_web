<script setup lang="ts">
import MenuBadges from '~/components/menu/MenuBadges.vue';
import type { MenuGroup, MenuOption, MenuSelection } from '~/types/menu';
import { canPick, chooseRule, hasPrice, isPicked } from '~/utils/menu';
import { formatMoney } from '~/utils/format';

/**
 * One course of a menu (a group, root docs/30 §4.1): how many to pick, and
 * its dishes. In a one-choice course the dishes behave as radio buttons,
 * otherwise as checkboxes that stop at the maximum.
 */
const props = defineProps<{
  group: MenuGroup;
  selection: MenuSelection;
  editable: boolean;
  currency: string | null;
  /** Show the rule in red: a refused send said this course is not right (too few, too many, or a retired dish). */
  flagged?: boolean;
}>();

const emit = defineEmits<{ toggle: [group: MenuGroup, option: MenuOption] }>();

const { t, locale } = useI18n();

const rule = computed(() => chooseRule(props.group));
const count = computed(() => (props.selection.options[props.group.id] ?? []).length);
const satisfied = computed(() => count.value >= props.group.min_choices && count.value <= props.group.max_choices);
const radio = computed(() => props.group.max_choices === 1);

const icon = (option: MenuOption) => {
  const on = isPicked(props.selection, props.group, option);
  if (radio.value) return on ? 'mdi-radiobox-marked' : 'mdi-radiobox-blank';
  return on ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline';
};

const money = (value: string | null) => formatMoney(value, props.currency, locale.value);

/** While the client may choose, every dish; once read-only, only those picked. */
const shown = computed(() => (props.editable ? props.group.options : props.group.options.filter(option => isPicked(props.selection, props.group, option))));
</script>

<template>
  <div class="menu-course" :data-testid="`menu-course-${group.id}`" :data-course="group.name">
    <div class="d-flex align-center flex-wrap ga-2 mb-1">
      <span class="text-subtitle-2 font-weight-bold">{{ group.name }}</span>
      <v-chip v-if="!group.is_active" size="x-small" color="warning" variant="tonal" data-testid="menu-course-retired">{{ t('menu.retired') }}</v-chip>
      <v-chip
        v-else-if="editable"
        size="x-small"
        :color="flagged ? 'error' : satisfied ? 'success' : undefined"
        variant="tonal"
        data-testid="menu-course-rule"
      >{{ t(rule.key, rule.params ?? {}) }}</v-chip>
      <span class="text-caption text-medium-emphasis" data-testid="menu-course-count">{{ t('menu.picked', { n: count }, count) }}</span>
    </div>
    <p v-if="editable && group.per_guest && group.max_choices > 1" class="text-caption text-medium-emphasis mb-1">{{ t('menu.perGuestHint') }}</p>

    <v-list density="compact" class="py-0" :disabled="!editable">
      <v-list-item
        v-for="option in shown"
        :key="option.id"
        :disabled="!editable || !canPick(selection, group, option)"
        :active="isPicked(selection, group, option)"
        color="primary"
        rounded="lg"
        class="menu-course__dish"
        :data-testid="`menu-option-${option.id}`"
        :data-dish="option.name"
        :data-picked="isPicked(selection, group, option) ? 'true' : 'false'"
        @click="emit('toggle', group, option)"
      >
        <template #prepend>
          <v-icon :color="isPicked(selection, group, option) ? 'primary' : undefined">{{ icon(option) }}</v-icon>
        </template>
        <v-list-item-title class="text-wrap">
          {{ option.name }}
          <span v-if="hasPrice(option.extra_price)" class="text-caption text-medium-emphasis ml-1">{{ t('menu.extraPrice', { price: money(option.extra_price) }) }}</span>
          <v-chip v-if="!option.is_active" size="x-small" color="warning" variant="tonal" class="ml-1" data-testid="dish-retired">{{ t('menu.retired') }}</v-chip>
        </v-list-item-title>
        <div v-if="option.description" class="text-body-2 text-medium-emphasis text-wrap">{{ option.description }}</div>
        <MenuBadges :tags="option.tags" :allergens="option.allergens" />
      </v-list-item>
    </v-list>
  </div>
</template>

<style scoped>
.menu-course + .menu-course {
  margin-top: 16px;
}

.menu-course__dish {
  min-height: 48px;
}
</style>
