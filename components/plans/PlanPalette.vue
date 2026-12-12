<script setup lang="ts">
import type { PlanCategory, PlanElementType } from '~/types/plans';
import { PLAN_CATEGORIES } from '~/types/plans';
import { defaultPoints } from '~/utils/plans/factory';

/**
 * The business's furniture, grouped by category, as large tap targets.
 * Adapted from starter_kit_nuxt_admin/components/plans/PlanPalette.vue: a
 * tap picks the type (the editor puts it in the middle of the screen)
 * instead of arming a tool, which a finger cannot aim.
 */
const props = defineProps<{ types: PlanElementType[] }>();

const emit = defineEmits<{ pick: [type: PlanElementType] }>();

const { t, te } = useI18n();
const filter = ref('');

const groups = computed(() => {
  const term = filter.value.trim().toLowerCase();
  const matches = props.types.filter(type => !term || (type.label ?? '').toLowerCase().includes(term) || type.key.includes(term));
  const known = PLAN_CATEGORIES
    .map((category: PlanCategory) => ({ category: category as string, items: matches.filter(type => type.category === category) }));
  const other = matches.filter(type => !(PLAN_CATEGORIES as string[]).includes(type.category));
  return [...known, { category: 'other', items: other }].filter(g => g.items.length > 0);
});

const categoryLabel = (category: string) => (te(`plan.categories.${category}`) ? t(`plan.categories.${category}`) : category);

/** A small swatch drawn from the type's own style and icon. */
const swatch = (type: PlanElementType) => (glyph(type) || type.icon
  ? { background: 'transparent', borderColor: 'transparent' }
  : {
      background: type.style?.fill ?? '#FFFFFF',
      borderColor: type.style?.stroke ?? '#334155',
      borderRadius: type.kind === 'circle' || type.kind === 'ellipse' ? '50%' : '3px',
    });

/** Lines and polygons get their outline instead of a box, in a 14 × 14 view. */
const glyph = (type: PlanElementType): { points: string | null } | null => {
  if (type.kind === 'polyline') return { points: null };
  if (type.kind !== 'polygon') return null;
  const points = defaultPoints(type);
  if (!points) return { points: '7,1 13,5.5 11,13 3,13 1,5.5' };
  const w = type.default_w || 1;
  const h = type.default_h || 1;
  return { points: points.map(([x, y]) => `${(7 + (x / w) * 12).toFixed(1)},${(7 + (y / h) * 12).toFixed(1)}`).join(' ') };
};
</script>

<template>
  <div class="plan-palette">
    <v-text-field
      v-model="filter"
      :placeholder="t('plan.editor.paletteFilter')"
      prepend-inner-icon="mdi-magnify"
      density="compact"
      hide-details
      clearable
      class="mb-3"
      data-testid="palette-filter"
    />
    <div v-for="group in groups" :key="group.category" class="mb-3">
      <div class="text-caption text-medium-emphasis text-uppercase mb-1">{{ categoryLabel(group.category) }}</div>
      <div class="plan-palette__grid">
        <button
          v-for="type in group.items"
          :key="type.key"
          type="button"
          class="plan-palette__item"
          :data-testid="`palette-${type.key}`"
          @click="emit('pick', type)"
        >
          <span class="plan-palette__swatch" :style="swatch(type)">
            <svg v-if="type.icon" viewBox="0 0 24 24" width="18" height="18"><path :d="type.icon" :fill="type.style?.stroke ?? '#334155'" /></svg>
            <svg v-else-if="glyph(type)" viewBox="0 0 14 14" width="20" height="20">
              <line v-if="!glyph(type)?.points" x1="1" y1="12" x2="13" y2="2" :stroke="type.style?.stroke ?? '#334155'" stroke-width="2" />
              <polygon v-else :points="glyph(type)?.points ?? ''" :fill="type.style?.fill ?? '#FFFFFF'" :stroke="type.style?.stroke ?? '#334155'" stroke-width="1" />
            </svg>
          </span>
          <span class="text-body-2 text-left">{{ type.label || type.key }}</span>
        </button>
      </div>
    </div>
    <p v-if="groups.length === 0" class="text-body-2 text-medium-emphasis">{{ t('plan.editor.paletteEmpty') }}</p>
  </div>
</template>

<style scoped>
.plan-palette__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 6px;
}

.plan-palette__item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 48px;
  padding: 8px 10px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  cursor: pointer;
}

.plan-palette__item:hover,
.plan-palette__item:focus-visible {
  background: rgba(var(--v-theme-primary), 0.08);
  outline: none;
}

.plan-palette__swatch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  border: 1.5px solid;
}
</style>
