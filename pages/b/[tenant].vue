<script setup lang="ts">
/**
 * Inside a business (docs/29 §6 screen 4). This parent route checks that
 * the person is the business's client — a portal token is only minted for
 * a `client` — and dresses the portal in the business's colour while the
 * person is here. The pages under it render once access is settled.
 */
definePageMeta({ middleware: 'auth' });

const { t } = useI18n();
const route = useRoute();
const business = useBusiness();
const brand = useBrand();

const tenant = computed(() => String(route.params.tenant));

watch(tenant, name => business.open(name), { immediate: true });
watch(() => business.brand.value?.color, color => brand.apply(color), { immediate: true });
onBeforeUnmount(() => brand.reset());

const name = computed(() => business.brand.value?.name || tenant.value);
</script>

<template>
  <div>
    <div v-if="business.access.value === 'loading'" class="py-8">
      <v-skeleton-loader type="heading, card" />
    </div>

    <v-card v-else-if="business.access.value === 'not_client' || business.access.value === 'ended'" elevation="0" border class="pa-6 text-center" data-testid="business-no-access">
      <v-icon size="48" color="medium-emphasis">{{ business.access.value === 'ended' ? 'mdi-door-closed-lock' : 'mdi-timer-sand' }}</v-icon>
      <h1 class="text-h6 mt-2">{{ business.access.value === 'ended' ? t('business.endedTitle', { name }) : t('business.notClientTitle', { name }) }}</h1>
      <p class="text-body-2 text-medium-emphasis">{{ business.access.value === 'ended' ? t('business.endedBody') : t('business.notClientBody', { name }) }}</p>
      <v-btn color="primary" to="/businesses">{{ t('nav.myBusinesses') }}</v-btn>
    </v-card>

    <v-alert v-else-if="business.access.value === 'error'" type="error" variant="tonal">
      {{ business.error.value }}
      <template #append><v-btn variant="text" @click="business.open(tenant)">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <NuxtPage v-else />
  </div>
</template>
