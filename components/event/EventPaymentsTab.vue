<script setup lang="ts">
import type { EventChargesStore } from '~/composables/useEventCharges';
import type { Charge, PayResult, SimulatedOutcome } from '~/types/payments';
import { formatDateTime, formatMoney, formatYmd } from '~/utils/format';
import { canPay, chargeStatus, isPositive } from '~/utils/payments';

/**
 * The Payments tab (root docs/31 §6): what the business charges for this
 * event, the totals, and a simulated payment per pending charge.
 *
 * Simulated means it: no money moves and no card or bank data exists here.
 * The tab says so in a banner, the pay dialog says so again, and the only
 * inputs are two buttons choosing which outcome to simulate.
 */
const props = defineProps<{ charges: EventChargesStore; editable: boolean; business: string }>();

const { t, locale } = useI18n();
const toast = useToast();

const view = computed(() => props.charges.view.value);
const currency = computed(() => view.value?.currency ?? null);
const money = (amount: string | null | undefined, cur?: string | null) => formatMoney(amount, cur ?? currency.value, locale.value);

const STATE_COLOR = { paid: 'success', overdue: 'error', pending: undefined, cancelled: undefined } as const;

/* ── the pay dialog ───────────────────────────────────────────────────── */

const paying = ref<Charge | null>(null);
const result = ref<PayResult | null>(null);
const dialogError = ref<string | null>(null);

const open = (charge: Charge) => {
  paying.value = charge;
  result.value = null;
  dialogError.value = null;
};

const close = () => {
  paying.value = null;
  result.value = null;
  dialogError.value = null;
};

const simulate = async (outcome: SimulatedOutcome) => {
  if (!paying.value) return;
  dialogError.value = null;
  const answer = await props.charges.pay(paying.value.id, outcome);
  if (!answer) {
    dialogError.value = props.charges.error.value;
    return;
  }
  result.value = answer;
  paying.value = answer.charge;
  if (answer.outcome === 'succeeded') toast.success(t('payments.paidToast', { reference: answer.charge.reference ?? '' }));
};

const paidLine = (charge: Charge) => {
  const at = formatDateTime(charge.paid_at, locale.value);
  return charge.paid_via === 'manual'
    ? t('payments.paidManual', { business: props.business, date: at })
    : t('payments.paidSimulated', { date: at });
};
</script>

<template>
  <div class="payments-tab">
    <v-alert type="info" variant="tonal" icon="mdi-test-tube" class="mb-4" data-testid="payments-banner">
      {{ t('payments.banner') }}
    </v-alert>

    <v-skeleton-loader v-if="charges.loading.value && !view" type="list-item-two-line@3" />

    <v-alert v-else-if="!view" type="error" variant="tonal" data-testid="payments-error">
      {{ charges.error.value ?? t('errors.generic') }}
      <template #append><v-btn variant="text" @click="charges.load(charges.tenant.value, charges.eventId.value)">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <template v-else>
      <v-card elevation="0" border class="mb-4" data-testid="payments-totals">
        <v-card-text class="d-flex flex-wrap ga-6">
          <div>
            <div class="text-h6" data-testid="payments-total">{{ money(view.totals.total) }}</div>
            <div class="text-caption text-medium-emphasis">{{ t('payments.totals.total') }}</div>
          </div>
          <div>
            <div class="text-h6 text-success" data-testid="payments-paid">{{ money(view.totals.paid) }}</div>
            <div class="text-caption text-medium-emphasis">{{ t('payments.totals.paid') }}</div>
          </div>
          <div>
            <div class="text-h6" data-testid="payments-outstanding">{{ money(view.totals.outstanding) }}</div>
            <div class="text-caption text-medium-emphasis">{{ t('payments.totals.outstanding') }}</div>
          </div>
          <div v-if="isPositive(view.totals.overdue)">
            <div class="text-h6 text-error" data-testid="payments-overdue">{{ money(view.totals.overdue) }}</div>
            <div class="text-caption text-medium-emphasis">{{ t('payments.totals.overdue') }}</div>
          </div>
        </v-card-text>
      </v-card>

      <v-alert v-if="charges.error.value && !paying" type="error" variant="tonal" class="mb-4" data-testid="payments-error">{{ charges.error.value }}</v-alert>

      <v-card elevation="0" border>
        <v-list lines="two">
          <v-list-item
            v-for="charge in view.charges"
            :key="charge.id"
            data-testid="charge-row"
            :data-charge="charge.description"
            :data-state="chargeStatus(charge)"
          >
            <v-list-item-title class="d-flex align-center flex-wrap ga-2">
              <span class="font-weight-medium text-wrap">{{ charge.description }}</span>
              <v-chip size="x-small" :color="STATE_COLOR[chargeStatus(charge)]" variant="tonal" data-testid="charge-state">
                {{ t(`payments.state.${chargeStatus(charge)}`) }}
              </v-chip>
            </v-list-item-title>
            <v-list-item-subtitle class="text-wrap">
              <span v-if="charge.due_on" data-testid="charge-due">{{ t('payments.due', { date: formatYmd(charge.due_on, locale) }) }}</span>
              <span v-else>{{ t('payments.noDueDate') }}</span>
              <template v-if="charge.state === 'paid'">
                <span> · </span>
                <span data-testid="charge-paid">{{ paidLine(charge) }}</span>
                <span v-if="charge.reference"> · <span data-testid="charge-reference">{{ t('payments.reference', { reference: charge.reference }) }}</span></span>
              </template>
            </v-list-item-subtitle>
            <template #append>
              <div class="d-flex align-center ga-3">
                <span class="text-subtitle-1 font-weight-bold" data-testid="charge-amount">{{ money(charge.amount, charge.currency) }}</span>
                <v-btn
                  v-if="canPay(charge, editable)"
                  color="primary"
                  variant="flat"
                  size="small"
                  data-testid="charge-pay"
                  @click="open(charge)"
                >{{ t('payments.pay') }}</v-btn>
              </div>
            </template>
          </v-list-item>
          <v-list-item v-if="!view.charges.length">
            <v-list-item-subtitle data-testid="payments-none">{{ t('payments.none', { business }) }}</v-list-item-subtitle>
          </v-list-item>
        </v-list>
      </v-card>
    </template>

    <v-dialog :model-value="!!paying" max-width="460" persistent @update:model-value="close">
      <v-card v-if="paying" data-testid="pay-dialog">
        <v-card-title class="text-wrap">{{ t('payments.dialog.title') }}</v-card-title>
        <v-card-text>
          <div class="d-flex align-center mb-1">
            <span class="text-body-1" data-testid="pay-description">{{ paying.description }}</span>
            <v-spacer />
            <span class="text-h6" data-testid="pay-amount">{{ money(paying.amount, paying.currency) }}</span>
          </div>
          <v-alert type="warning" variant="tonal" density="compact" icon="mdi-test-tube" class="my-3" data-testid="pay-simulated-note">
            {{ t('payments.dialog.simulated') }}
          </v-alert>

          <v-alert
            v-if="result?.outcome === 'succeeded'"
            type="success"
            variant="tonal"
            data-testid="pay-result"
            data-outcome="succeeded"
          >
            {{ t('payments.dialog.succeeded') }}
            <div class="mt-1">{{ t('payments.reference', { reference: result.charge.reference ?? '' }) }}</div>
          </v-alert>
          <v-alert
            v-else-if="result?.outcome === 'declined'"
            type="error"
            variant="tonal"
            data-testid="pay-result"
            data-outcome="declined"
          >
            {{ t('payments.dialog.declined') }}
            <!-- The provider's reason, already in the person's language (docs/31 §9). -->
            <div v-if="result.reason" class="text-caption mt-1" data-testid="pay-reason">{{ t('payments.dialog.reason', { reason: result.reason }) }}</div>
          </v-alert>
          <v-alert v-if="dialogError" type="error" variant="tonal" class="mt-2" data-testid="pay-error">{{ dialogError }}</v-alert>
        </v-card-text>
        <v-card-actions class="flex-wrap ga-2 px-4 pb-4">
          <template v-if="result?.outcome !== 'succeeded' && !dialogError">
            <v-btn
              block
              color="success"
              variant="flat"
              :loading="charges.paying.value"
              data-testid="pay-succeed"
              @click="simulate('succeed')"
            >{{ t('payments.dialog.succeed') }}</v-btn>
            <v-btn
              block
              color="error"
              variant="tonal"
              :disabled="charges.paying.value"
              class="ms-0"
              data-testid="pay-decline"
              @click="simulate('decline')"
            >{{ t('payments.dialog.decline') }}</v-btn>
          </template>
          <v-btn block variant="text" class="ms-0" :disabled="charges.paying.value" data-testid="pay-close" @click="close">{{ t('common.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
