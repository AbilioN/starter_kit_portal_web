<script setup lang="ts">
import NotYetClient from '~/components/NotYetClient.vue';
import ProposalListItem from '~/components/proposals/ProposalListItem.vue';
import type { ProposalRow } from '~/types/proposals';

/**
 * Every proposal the business sent the person (root docs/32 §5.2, §8),
 * newest first, each with its state: Waiting for you, Accepted, Declined
 * or Expired. Prospects and clients alike reach it.
 */
const { t } = useI18n();
const route = useRoute();
const { $services } = useNuxtApp();
const business = useBusiness();
const describe = useErrorText();

const tenant = computed(() => String(route.params.tenant));
const name = computed(() => business.brand.value?.name || tenant.value);
const proposals = ref<ProposalRow[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const gate = ref(false);

const load = async () => {
  loading.value = true;
  error.value = null;
  gate.value = false;
  try {
    proposals.value = await $services.portal.proposals(tenant.value);
  } catch (e) {
    if (business.refusedAsNotClient(e) === 'gate') gate.value = true;
    else error.value = describe(e);
  } finally {
    loading.value = false;
  }
};

onMounted(load);
// Titles are the business's words, in the app's language (docs/31 §2.3).
useOnLocaleChange(load);
</script>

<template>
  <div>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" class="mb-2 px-1" :to="`/b/${encodeURIComponent(tenant)}`">{{ t('home.back') }}</v-btn>
    <h1 class="text-h5 font-weight-bold mb-4">{{ t('proposals.title') }}</h1>

    <NotYetClient v-if="gate" :tenant="tenant" :name="name" />

    <v-alert v-else-if="error" type="error" variant="tonal" class="mb-4">
      {{ error }}
      <template #append><v-btn variant="text" @click="load">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <v-skeleton-loader v-if="loading" type="list-item-two-line@3" />
    <v-card v-else-if="proposals.length" elevation="0" border data-testid="proposals-list">
      <v-list>
        <ProposalListItem v-for="proposal in proposals" :key="proposal.id" :proposal="proposal" :tenant="tenant" />
      </v-list>
    </v-card>
    <v-card v-else-if="!error && !gate" elevation="0" border class="pa-6 text-center text-body-2 text-medium-emphasis" data-testid="proposals-empty">
      {{ t('proposals.none', { name }) }}
    </v-card>
  </div>
</template>
