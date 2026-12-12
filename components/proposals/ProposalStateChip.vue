<script setup lang="ts">
import type { ProposalState } from '~/types/proposals';
import { PROPOSAL_CHIP } from '~/utils/proposals';

/** "Waiting for you", "Accepted", "Declined" or "Expired" (root docs/32 §8). */
defineProps<{ state: ProposalState; size?: string }>();

const { t } = useI18n();
</script>

<template>
  <v-chip
    :size="size ?? 'small'"
    :color="PROPOSAL_CHIP[state].color"
    :prepend-icon="PROPOSAL_CHIP[state].icon"
    variant="tonal"
    data-testid="proposal-state"
    :data-state="state"
  >
    {{ t(`proposals.state.${state}`) }}
  </v-chip>
</template>
