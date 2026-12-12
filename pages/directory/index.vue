<script setup lang="ts">
import BusinessCard from '~/components/BusinessCard.vue';
import { KNOWN_KINDS, type DirectoryBusiness } from '~/types/platform';

/**
 * The directory (docs/29 §6 screen 2): listed businesses, searched by text
 * and filtered by kind. The search lives in the URL, so "back" from a
 * business returns to the same results.
 */
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const { $services } = useNuxtApp();
const describe = useErrorText();
const kindLabel = useKindLabel();

const items = ref<DirectoryBusiness[]>([]);
const total = ref(0);
const perPage = ref(20);
const loading = ref(false);
const error = ref<string | null>(null);

const q = ref(String(route.query.q ?? ''));
const kind = computed(() => String(route.query.kind ?? ''));
const page = computed(() => Math.max(1, Number(route.query.page ?? 1) || 1));
const pages = computed(() => Math.max(1, Math.ceil(total.value / perPage.value)));

const setQuery = (patch: Record<string, string | undefined>) => {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...route.query, ...patch })) {
    if (typeof value === 'string' && value !== '') next[key] = value;
  }
  void router.replace({ query: next });
};

let typing: ReturnType<typeof setTimeout> | null = null;
watch(q, (value) => {
  if (typing) clearTimeout(typing);
  typing = setTimeout(() => setQuery({ q: value.trim() || undefined, page: undefined }), 300);
});

const load = async () => {
  loading.value = true;
  error.value = null;
  try {
    const answer = await $services.businesses.search({ q: String(route.query.q ?? ''), kind: kind.value, page: page.value });
    items.value = answer.data;
    total.value = answer.meta.total;
    perPage.value = answer.meta.per_page || 20;
  } catch (e) {
    error.value = describe(e);
  } finally {
    loading.value = false;
  }
};

watch(() => [route.query.q, route.query.kind, route.query.page], load, { immediate: true });

// Cancelled the moment the person leaves, not at unmount: the next page can
// take a while to load, and a late `router.replace` would supersede the
// navigation and pull them back here (a tap on a result right after typing).
const stopTyping = () => { if (typing) clearTimeout(typing); typing = null; };
onBeforeRouteLeave(stopTyping);
onBeforeUnmount(stopTyping);
</script>

<template>
  <div>
    <div class="mb-4">
      <h1 class="text-h5 font-weight-bold">{{ t('directory.title') }}</h1>
      <p class="text-body-2 text-medium-emphasis mb-0">{{ t('directory.subtitle') }}</p>
    </div>

    <v-text-field
      v-model="q"
      :placeholder="t('directory.search')"
      prepend-inner-icon="mdi-magnify"
      clearable
      hide-details
      bg-color="surface"
      class="mb-3"
      data-testid="directory-search"
      @click:clear="q = ''"
    />

    <v-chip-group :model-value="kind" selected-class="text-primary" class="mb-2" data-testid="directory-kinds" @update:model-value="(v: string | undefined) => setQuery({ kind: v || undefined, page: undefined })">
      <v-chip value="" filter variant="outlined" data-testid="kind-all">{{ t('directory.allKinds') }}</v-chip>
      <v-chip v-for="k in KNOWN_KINDS" :key="k" :value="k" filter variant="outlined" :data-testid="`kind-${k}`">{{ kindLabel(k) }}</v-chip>
    </v-chip-group>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">
      {{ error }}
      <template #append><v-btn variant="text" @click="load">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-3" />

    <v-row v-if="items.length" dense>
      <v-col v-for="business in items" :key="business.tenant" cols="12" sm="6" md="4">
        <BusinessCard :business="business" />
      </v-col>
    </v-row>
    <v-card v-else-if="!loading && !error" elevation="0" border class="pa-8 text-center" data-testid="directory-empty">
      <v-icon size="48" color="medium-emphasis">mdi-store-search-outline</v-icon>
      <p class="text-body-1 mt-2 mb-0">{{ q || kind ? t('directory.noMatch') : t('directory.empty') }}</p>
    </v-card>

    <div v-if="pages > 1" class="d-flex justify-center mt-4">
      <v-pagination :model-value="page" :length="pages" :total-visible="5" density="comfortable" @update:model-value="(p: number) => setQuery({ page: p > 1 ? String(p) : undefined })" />
    </div>
  </div>
</template>
