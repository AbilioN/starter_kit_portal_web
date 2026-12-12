<script setup lang="ts">
import type { ProposalStore } from '~/composables/useProposal';
import { DECLINE_REASON_MAX, isProposalRefusal } from '~/utils/proposals';

/** Declining a proposal (root docs/32 §4.3), with an optional reason the business reads. */
const props = defineProps<{ modelValue: boolean; store: ProposalStore; business: string }>();
const emit = defineEmits<{ 'update:modelValue': [open: boolean]; declined: [] }>();

const { t } = useI18n();

const reason = ref('');
const dialogError = ref<string | null>(null);

watch(() => props.modelValue, (open) => {
  if (!open) return;
  reason.value = '';
  dialogError.value = null;
});

const busy = computed(() => props.store.busy.value);
const reasonErrors = computed(() => props.store.fieldErrors.value.reason ?? []);

const close = () => {
  if (!busy.value) emit('update:modelValue', false);
};

const confirm = async () => {
  if (busy.value) return;
  dialogError.value = null;
  if (await props.store.decline(reason.value)) {
    emit('declined');
    emit('update:modelValue', false);
    return;
  }
  if (isProposalRefusal(props.store.code.value) || props.store.missing.value) {
    emit('update:modelValue', false);
    return;
  }
  dialogError.value = reasonErrors.value.length ? null : props.store.error.value;
};
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="480" :persistent="busy" @update:model-value="close">
    <v-card data-testid="decline-dialog">
      <v-card-title class="text-wrap">{{ t('proposals.decline.title') }}</v-card-title>
      <v-card-text>
        <p class="text-body-2 mb-4">{{ t('proposals.decline.lead', { name: business }) }}</p>
        <v-textarea
          v-model="reason"
          :label="t('proposals.decline.reason')"
          :counter="DECLINE_REASON_MAX"
          :maxlength="DECLINE_REASON_MAX"
          :error-messages="reasonErrors"
          :disabled="busy"
          rows="3"
          auto-grow
          data-testid="decline-reason"
        />
        <v-alert v-if="dialogError" type="error" variant="tonal" class="mt-2" data-testid="decline-error">{{ dialogError }}</v-alert>
      </v-card-text>
      <v-card-actions class="px-4 pb-4">
        <v-spacer />
        <v-btn variant="text" :disabled="busy" data-testid="decline-cancel" @click="close">{{ t('common.cancel') }}</v-btn>
        <v-btn color="error" variant="flat" :loading="busy" data-testid="decline-confirm" @click="confirm">{{ t('proposals.decline.confirm') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
