<script setup lang="ts">
import { useDisplay } from 'vuetify';
import type { MenuPhoto } from '~/types/menu';

/**
 * A dish's photos, one at a time (root docs/31 §6): the dish's name, the
 * photo, "2 of 4", arrows (the keyboard's too), swipe on a touch screen,
 * and Esc to close (the dialog's own).
 */
const props = defineProps<{ modelValue: boolean; name: string; photos: MenuPhoto[]; start?: number }>();
const emit = defineEmits<{ 'update:modelValue': [open: boolean] }>();

const { t } = useI18n();
const { smAndDown } = useDisplay();

const index = ref(0);
const count = computed(() => props.photos.length);

const go = (step: number) => {
  if (count.value < 2) return;
  index.value = (index.value + step + count.value) % count.value;
};

const onKey = (event: KeyboardEvent) => {
  if (event.key === 'ArrowRight') go(1);
  else if (event.key === 'ArrowLeft') go(-1);
};

watch(() => props.modelValue, (open) => {
  if (open) index.value = Math.min(Math.max(props.start ?? 0, 0), Math.max(count.value - 1, 0));
  if (open) window.addEventListener('keydown', onKey);
  else window.removeEventListener('keydown', onKey);
}, { immediate: true });

onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    :fullscreen="smAndDown"
    max-width="960"
    @update:model-value="(open: boolean) => emit('update:modelValue', open)"
  >
    <v-card class="dish-gallery" data-testid="dish-gallery" color="grey-darken-4" theme="dark">
      <v-card-title class="d-flex align-center ga-2">
        <span class="text-wrap" data-testid="dish-gallery-title">{{ name }}</span>
        <v-spacer />
        <span v-if="count > 1" class="text-body-2 text-medium-emphasis" data-testid="dish-gallery-counter">{{ t('menu.gallery.counter', { n: index + 1, total: count }) }}</span>
        <v-btn icon="mdi-close" variant="text" :aria-label="t('common.close')" data-testid="dish-gallery-close" @click="emit('update:modelValue', false)" />
      </v-card-title>

      <div class="dish-gallery__stage">
        <v-window v-model="index" class="h-100" :touch="count > 1" continuous>
          <v-window-item v-for="(photo, i) in photos" :key="photo.id || i" :value="i" class="h-100">
            <v-img :src="photo.url" :alt="t('menu.gallery.alt', { name, n: i + 1 })" class="h-100" data-testid="dish-gallery-image" :data-index="i" />
          </v-window-item>
        </v-window>
        <template v-if="count > 1">
          <v-btn
            class="dish-gallery__arrow dish-gallery__arrow--prev"
            icon="mdi-chevron-left"
            variant="flat"
            color="black"
            :aria-label="t('menu.gallery.previous')"
            data-testid="dish-gallery-prev"
            @click="go(-1)"
          />
          <v-btn
            class="dish-gallery__arrow dish-gallery__arrow--next"
            icon="mdi-chevron-right"
            variant="flat"
            color="black"
            :aria-label="t('menu.gallery.next')"
            data-testid="dish-gallery-next"
            @click="go(1)"
          />
        </template>
      </div>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.dish-gallery__stage {
  position: relative;
  height: min(70vh, 640px);
}

.v-dialog--fullscreen .dish-gallery__stage {
  height: calc(100vh - 64px);
}

.dish-gallery__arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  opacity: 0.75;
}

.dish-gallery__arrow--prev {
  left: 12px;
}

.dish-gallery__arrow--next {
  right: 12px;
}
</style>
