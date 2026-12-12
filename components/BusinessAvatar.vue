<script setup lang="ts">
import { initials, safeColor, safeImageUrl } from '~/utils/format';

/** A business's logo, or its initials on its colour when it has none. */
const props = withDefaults(defineProps<{
  name: string | null | undefined;
  logoUrl?: string | null;
  color?: string | null;
  size?: number;
}>(), { logoUrl: null, color: null, size: 48 });

const logo = computed(() => safeImageUrl(props.logoUrl));
const failed = ref(false);
watch(logo, () => { failed.value = false; });
</script>

<template>
  <v-avatar
    :size="size"
    rounded="lg"
    :color="logo && !failed ? 'white' : (safeColor(color) ?? 'primary')"
    class="business-avatar"
  >
    <v-img v-if="logo && !failed" :src="logo" :alt="name ?? ''" cover @error="failed = true" />
    <span v-else class="font-weight-bold" :style="{ fontSize: `${Math.round(size * 0.38)}px` }">{{ initials(name) }}</span>
  </v-avatar>
</template>

<style scoped>
.business-avatar {
  border: 1px solid rgba(0, 0, 0, 0.06);
}
</style>
