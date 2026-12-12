<script setup lang="ts">
/**
 * What a prospect sees on a screen that is for clients only (root docs/32
 * §5.1, §8): the CRM answered 403 `not_a_client`. Their way forward is the
 * business's proposals.
 */
const props = defineProps<{ tenant: string; name: string }>();

const { t } = useI18n();
const base = computed(() => `/b/${encodeURIComponent(props.tenant)}`);
</script>

<template>
  <v-card elevation="0" border class="pa-6 text-center" data-testid="not-yet-client">
    <v-icon size="48" color="medium-emphasis">mdi-lock-clock</v-icon>
    <h2 class="text-h6 mt-2">{{ t('prospect.gateTitle') }}</h2>
    <p class="text-body-2 text-medium-emphasis">{{ t('prospect.gateBody', { name }) }}</p>
    <div class="d-flex justify-center flex-wrap ga-2">
      <v-btn color="primary" variant="flat" :to="`${base}/proposals`" data-testid="not-yet-client-proposals">{{ t('proposals.title') }}</v-btn>
      <v-btn variant="text" :to="base">{{ t('home.back') }}</v-btn>
    </div>
  </v-card>
</template>
