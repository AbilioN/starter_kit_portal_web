<script setup lang="ts">
import type { ProposalStore } from '~/composables/useProposal';
import type { AcceptResult } from '~/types/proposals';
import { formatMoney } from '~/utils/format';
import { isProposalRefusal, shortHash, SIGNER_NAME_MAX, signReady } from '~/utils/proposals';

/**
 * "Accept and sign" (root docs/32 §1, §8): a simple electronic signature.
 * The person types their full name (prefilled with the account's), ticks
 * "I have read and accept", and signs. The SHA-256 of the document is
 * taken when the dialog opens and sent as it was shown: if the business
 * changed the document in between, the CRM refuses (409
 * `proposal_changed`) rather than record a signature on a text nobody read.
 *
 * A refusal that reloads the proposal closes the dialog once the fresh one
 * is in, and the page says why; a 422 keeps it open on the field.
 */
const props = defineProps<{ modelValue: boolean; store: ProposalStore; accountName: string; business: string }>();
const emit = defineEmits<{ 'update:modelValue': [open: boolean]; accepted: [result: AcceptResult] }>();

const { t, locale } = useI18n();

const name = ref('');
const agreed = ref(false);
const shownSha = ref<string | null>(null);
const dialogError = ref<string | null>(null);

watch(() => props.modelValue, (open) => {
  if (!open) return;
  name.value = props.accountName;
  agreed.value = false;
  dialogError.value = null;
  shownSha.value = props.store.detail.value?.pdf_sha256 ?? null;
}, { immediate: true });

const proposal = computed(() => props.store.detail.value);
const busy = computed(() => props.store.busy.value);
const ready = computed(() => signReady(name.value, agreed.value) && !!shownSha.value);
const nameErrors = computed(() => props.store.fieldErrors.value.signer_name ?? []);

const close = () => {
  if (!busy.value) emit('update:modelValue', false);
};

const sign = async () => {
  if (!ready.value || busy.value || !shownSha.value) return;
  dialogError.value = null;
  const result = await props.store.accept(name.value, shownSha.value);
  if (result) {
    emit('accepted', result);
    emit('update:modelValue', false);
    return;
  }
  // The proposal on screen was replaced by the fresh one: the page tells why.
  if (isProposalRefusal(props.store.code.value) || props.store.missing.value) {
    emit('update:modelValue', false);
    return;
  }
  dialogError.value = nameErrors.value.length ? null : props.store.error.value;
};
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="520" :persistent="busy" @update:model-value="close">
    <v-card v-if="proposal" data-testid="accept-dialog">
      <v-card-title class="text-wrap">{{ t('proposals.accept.title') }}</v-card-title>
      <v-card-text>
        <div class="d-flex align-start ga-3 mb-3">
          <div class="flex-grow-1">
            <div class="text-body-1 font-weight-medium" data-testid="accept-proposal-title">{{ proposal.title || proposal.number }}</div>
            <div class="text-caption text-medium-emphasis">{{ t('proposals.numberVersion', { number: proposal.number, version: proposal.version }) }}</div>
          </div>
          <span class="text-h6" data-testid="accept-total">{{ formatMoney(proposal.total, proposal.currency, locale) }}</span>
        </div>
        <p class="text-body-2 mb-4">{{ t('proposals.accept.lead', { name: business }) }}</p>

        <v-text-field
          v-model="name"
          :label="t('proposals.accept.name')"
          :counter="SIGNER_NAME_MAX"
          :maxlength="SIGNER_NAME_MAX"
          :error-messages="nameErrors"
          autocomplete="name"
          :disabled="busy"
          data-testid="accept-name"
        />
        <v-checkbox
          v-model="agreed"
          :label="t('proposals.accept.agree')"
          :disabled="busy"
          hide-details
          density="comfortable"
          data-testid="accept-agree"
        />

        <div v-if="shownSha" class="text-caption text-medium-emphasis mt-2" :title="shownSha" data-testid="accept-fingerprint" :data-sha="shownSha">
          {{ t('proposals.accept.fingerprint', { hash: shortHash(shownSha) }) }}
        </div>
        <v-alert v-else type="warning" variant="tonal" density="compact" class="mt-2">{{ t('proposals.accept.noDocument') }}</v-alert>

        <v-alert v-if="dialogError" type="error" variant="tonal" class="mt-3" data-testid="accept-error">{{ dialogError }}</v-alert>
      </v-card-text>
      <v-card-actions class="px-4 pb-4">
        <v-spacer />
        <v-btn variant="text" :disabled="busy" data-testid="accept-cancel" @click="close">{{ t('common.cancel') }}</v-btn>
        <v-btn
          color="primary"
          variant="flat"
          prepend-icon="mdi-draw-pen"
          :loading="busy"
          :disabled="!ready"
          data-testid="accept-sign"
          @click="sign"
        >{{ t('proposals.accept.action') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
