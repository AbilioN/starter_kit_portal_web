<script setup lang="ts">
import ProposalStateChip from '~/components/proposals/ProposalStateChip.vue';
import type { ProposalRow } from '~/types/proposals';
import { formatMoney, formatYmd } from '~/utils/format';

/** One proposal in a list: title, number and version, the state, the total and what the date means for it. */
const props = defineProps<{ proposal: ProposalRow; tenant: string }>();

const { t, locale } = useI18n();

const when = computed(() => {
  const p = props.proposal;
  if (p.state === 'sent' && p.valid_until) return t('proposals.validUntil', { date: formatYmd(p.valid_until, locale.value) });
  if (p.state === 'expired' && p.valid_until) return t('proposals.expiredOn', { date: formatYmd(p.valid_until, locale.value) });
  if (p.state === 'accepted' && p.accepted_at) return t('proposals.acceptedOn', { date: formatYmd(p.accepted_at.slice(0, 10), locale.value) });
  return '';
});
</script>

<template>
  <v-list-item
    :to="`/b/${encodeURIComponent(tenant)}/proposals/${encodeURIComponent(proposal.id)}`"
    lines="two"
    data-testid="proposal-row"
    :data-proposal="proposal.id"
    :data-state="proposal.state"
  >
    <v-list-item-title class="d-flex align-center flex-wrap ga-2">
      <span class="font-weight-medium text-wrap">{{ proposal.title || proposal.number }}</span>
      <ProposalStateChip :state="proposal.state" size="x-small" />
    </v-list-item-title>
    <v-list-item-subtitle class="text-wrap">
      <span>{{ t('proposals.numberVersion', { number: proposal.number, version: proposal.version }) }}</span>
      <span v-if="when"> · {{ when }}</span>
    </v-list-item-subtitle>
    <template #append>
      <span class="text-subtitle-1 font-weight-bold ml-3" data-testid="proposal-row-total">{{ formatMoney(proposal.total, proposal.currency, locale) }}</span>
    </template>
  </v-list-item>
</template>
