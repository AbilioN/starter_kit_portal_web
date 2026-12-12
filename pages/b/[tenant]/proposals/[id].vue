<script setup lang="ts">
import NotYetClient from '~/components/NotYetClient.vue';
import AcceptProposalDialog from '~/components/proposals/AcceptProposalDialog.vue';
import DeclineProposalDialog from '~/components/proposals/DeclineProposalDialog.vue';
import ProposalStateChip from '~/components/proposals/ProposalStateChip.vue';
import type { AcceptResult } from '~/types/proposals';
import { formatDateTime, formatMoney, formatYmd } from '~/utils/format';
import { canAnswer, formatQuantity, formatRate, hasDiscount, hasTax, isProposalRefusal, termsParagraphs } from '~/utils/proposals';

/**
 * One proposal (root docs/32 §8): what is included, the totals, the event,
 * the payment schedule and the terms, the PDF the business sent, and the
 * person's answer: "Accept and sign" or "Decline". Accepting can make a
 * prospect a client; then the business is reloaded and the person is
 * pointed to their portal, where the event now appears.
 */
const { t, locale } = useI18n();
const route = useRoute();
const business = useBusiness();
const session = useSession();
const toast = useToast();
const store = useProposal();
const pdf = usePdfWindow();

const tenant = computed(() => String(route.params.tenant));
const id = computed(() => String(route.params.id));
const name = computed(() => business.brand.value?.name || tenant.value);

watch([tenant, id], ([business, proposal]) => store.load(business, proposal), { immediate: true });
// The business's words (titles, lines, terms) in the app's language (docs/31 §2.3).
useOnLocaleChange(() => store.reload());

const detail = computed(() => store.detail.value);
const answer = computed(() => (detail.value ? canAnswer(detail.value) : { accept: false, decline: false }));
/* A prospect asking for what only clients reach sees why; a client whose access ended, the business screen's notice. */
const gate = ref(false);
watch(() => store.failure.value, (failure) => {
  gate.value = !store.detail.value && business.refusedAsNotClient(failure) === 'gate';
});

const money = (amount: string | null | undefined) => formatMoney(amount, detail.value?.currency, locale.value);
const day = (ymd: string | null | undefined) => formatYmd(ymd, locale.value);
const negative = (amount: string) => money(String(-Math.abs(Number(amount))));

const eventDates = computed(() => {
  const e = detail.value?.event;
  if (!e?.starts_on) return '';
  return !e.ends_on || e.ends_on === e.starts_on ? day(e.starts_on) : `${day(e.starts_on)} – ${day(e.ends_on)}`;
});

const terms = computed(() => termsParagraphs(detail.value?.terms));

/* ── the answer ───────────────────────────────────────────────────────── */

const accepting = ref(false);
const declining = ref(false);
/** Set when this acceptance made the person a client. */
const nowClient = ref(false);

const accountName = computed(() => session.account.value?.name ?? business.me.value?.contact?.name ?? '');

const onAccepted = (result: AcceptResult) => {
  toast.success(t('proposals.accept.done'));
  const before = business.relationship.value;
  if (result.relationship === 'client' && before !== 'client') {
    nowClient.value = true;
    // The CRM already says client; the platform's link follows by webhook.
    void business.becameClient(tenant.value);
  }
};

const onDeclined = () => toast.success(t('proposals.decline.done'));

/* ── the documents ────────────────────────────────────────────────────── */

const fileName = (signed: boolean) => {
  const d = detail.value!;
  return `${d.number || 'proposal'}-v${d.version}${signed ? '-signed' : ''}.pdf`;
};

const openPdf = (signed: boolean) => {
  if (!detail.value) return;
  const proposalId = detail.value.id;
  void pdf.open(signed ? 'signed' : 'pdf', () => store.fetchPdf(proposalId, signed), fileName(signed));
};

const base = computed(() => `/b/${encodeURIComponent(tenant.value)}`);
</script>

<template>
  <div>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" class="mb-2 px-1" :to="`${base}/proposals`" data-testid="back-to-proposals">
      {{ t('proposals.back') }}
    </v-btn>

    <v-skeleton-loader v-if="store.loading.value && !detail" type="heading, table" />

    <v-card v-else-if="store.missing.value" elevation="0" border class="pa-6 text-center" data-testid="proposal-missing">
      <v-icon size="48" color="medium-emphasis">mdi-file-document-remove-outline</v-icon>
      <p class="text-body-1 mt-2">{{ t('proposals.missing', { name }) }}</p>
      <v-alert v-if="store.error.value && isProposalRefusal(store.code.value)" type="info" variant="tonal" density="compact" class="text-left mb-3" data-testid="proposal-error">{{ store.error.value }}</v-alert>
      <v-btn color="primary" :to="`${base}/proposals`">{{ t('proposals.title') }}</v-btn>
    </v-card>

    <NotYetClient v-else-if="gate" :tenant="tenant" :name="name" />

    <v-alert v-else-if="!detail && store.error.value" type="error" variant="tonal">
      {{ store.error.value }}
      <template #append><v-btn variant="text" @click="store.load(tenant, id)">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <template v-else-if="detail">
      <div class="mb-4">
        <div class="d-flex align-center flex-wrap ga-2">
          <h1 class="text-h5 font-weight-bold" data-testid="proposal-title">{{ detail.title || detail.number }}</h1>
          <ProposalStateChip :state="detail.state" />
        </div>
        <div class="text-body-2 text-medium-emphasis mt-1">
          <span data-testid="proposal-number">{{ t('proposals.numberVersion', { number: detail.number, version: detail.version }) }}</span>
          <span v-if="detail.sent_at"> · {{ t('proposals.sentOn', { date: day(detail.sent_at.slice(0, 10)) }) }}</span>
          <span v-if="detail.state === 'sent' && detail.valid_until"> · <span data-testid="proposal-valid-until">{{ t('proposals.validUntil', { date: day(detail.valid_until) }) }}</span></span>
        </div>
      </div>

      <v-alert v-if="nowClient" type="success" variant="tonal" class="mb-4" data-testid="proposal-now-client">
        {{ t('proposals.accept.nowClient', { name }) }}
        <template #append>
          <v-btn color="success" variant="flat" :to="base" data-testid="proposal-go-home">{{ t('proposals.accept.goHome') }}</v-btn>
        </template>
      </v-alert>

      <v-alert v-if="store.error.value" type="warning" variant="tonal" class="mb-4" data-testid="proposal-error">{{ store.error.value }}</v-alert>
      <v-alert v-if="pdf.error.value" type="error" variant="tonal" class="mb-4" data-testid="proposal-pdf-error">{{ pdf.error.value }}</v-alert>

      <v-alert v-if="detail.state === 'accepted' && detail.acceptance" type="success" variant="tonal" density="compact" class="mb-4" data-testid="proposal-accepted">
        {{ detail.acceptance.via === 'staff'
          ? t('proposals.status.acceptedStaff', { signer: detail.acceptance.signer_name, name, date: formatDateTime(detail.acceptance.accepted_at, locale) })
          : t('proposals.status.acceptedPortal', { signer: detail.acceptance.signer_name, date: formatDateTime(detail.acceptance.accepted_at, locale) }) }}
      </v-alert>
      <v-alert v-else-if="detail.state === 'declined'" type="info" variant="tonal" density="compact" class="mb-4" data-testid="proposal-declined">
        {{ t('proposals.status.declined') }}
        <div v-if="detail.decline_reason" class="mt-1 text-body-2" data-testid="proposal-decline-reason">{{ t('proposals.status.declineReason', { reason: detail.decline_reason }) }}</div>
      </v-alert>
      <v-alert v-else-if="detail.state === 'expired'" type="warning" variant="tonal" density="compact" class="mb-4" data-testid="proposal-expired">
        {{ t('proposals.status.expired', { name, date: day(detail.valid_until) }) }}
      </v-alert>

      <v-row>
        <v-col cols="12" md="8">
          <v-card v-if="detail.event" elevation="0" border class="mb-4" data-testid="proposal-event">
            <v-card-title class="text-subtitle-1 font-weight-bold">{{ t('proposals.event.title') }}</v-card-title>
            <v-card-text class="d-flex flex-wrap ga-6">
              <div v-if="detail.event.space">
                <div class="text-caption text-medium-emphasis">{{ t('proposals.event.space') }}</div>
                <div class="text-body-1" data-testid="proposal-event-space">{{ detail.event.space }}</div>
              </div>
              <div v-if="eventDates">
                <div class="text-caption text-medium-emphasis">{{ t('proposals.event.dates') }}</div>
                <div class="text-body-1" data-testid="proposal-event-dates">{{ eventDates }}</div>
              </div>
              <div v-if="detail.event.guests_estimate !== null">
                <div class="text-caption text-medium-emphasis">{{ t('proposals.event.guests') }}</div>
                <div class="text-body-1" data-testid="proposal-event-guests">{{ t('proposals.event.guestsCount', { n: detail.event.guests_estimate }) }}</div>
              </div>
            </v-card-text>
          </v-card>

          <v-card elevation="0" border class="mb-4" data-testid="proposal-lines">
            <v-card-title class="text-subtitle-1 font-weight-bold">{{ t('proposals.lines.title') }}</v-card-title>
            <v-table density="comfortable">
              <thead>
                <tr>
                  <th>{{ t('proposals.lines.description') }}</th>
                  <th class="text-right d-none d-sm-table-cell">{{ t('proposals.lines.quantity') }}</th>
                  <th class="text-right d-none d-sm-table-cell">{{ t('proposals.lines.unitPrice') }}</th>
                  <th class="text-right">{{ t('proposals.lines.total') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(line, i) in detail.lines" :key="i" data-testid="proposal-line" :data-kind="line.kind">
                  <td class="py-2">
                    <div class="text-wrap">{{ line.description }}</div>
                    <div class="text-caption text-medium-emphasis d-sm-none">{{ t('proposals.lines.times', { quantity: formatQuantity(line.quantity, locale), price: money(line.unit_price) }) }}</div>
                  </td>
                  <td class="text-right d-none d-sm-table-cell">{{ formatQuantity(line.quantity, locale) }}</td>
                  <td class="text-right d-none d-sm-table-cell text-no-wrap">{{ money(line.unit_price) }}</td>
                  <td class="text-right text-no-wrap" :class="{ 'text-success': Number(line.total) < 0 }" data-testid="proposal-line-total">{{ money(line.total) }}</td>
                </tr>
              </tbody>
            </v-table>
            <v-divider />
            <div class="pa-4 totals" data-testid="proposal-totals">
              <div class="d-flex">
                <span>{{ t('proposals.totals.subtotal') }}</span><v-spacer /><span data-testid="proposal-subtotal">{{ money(detail.subtotal) }}</span>
              </div>
              <div v-if="hasDiscount(detail)" class="d-flex text-success">
                <span>{{ t('proposals.totals.discount') }}</span><v-spacer /><span data-testid="proposal-discount">{{ negative(detail.discount_total) }}</span>
              </div>
              <div v-if="hasTax(detail)" class="d-flex">
                <span>{{ t('proposals.totals.tax', { rate: formatRate(detail.tax_rate, locale) }) }}</span><v-spacer /><span data-testid="proposal-tax">{{ money(detail.tax_total) }}</span>
              </div>
              <div class="d-flex text-h6 font-weight-bold mt-1">
                <span>{{ t('proposals.totals.total') }}</span><v-spacer /><span data-testid="proposal-total">{{ money(detail.total) }}</span>
              </div>
            </div>
          </v-card>

          <v-card v-if="detail.schedule.length" elevation="0" border class="mb-4" data-testid="proposal-schedule">
            <v-card-title class="text-subtitle-1 font-weight-bold">{{ t('proposals.schedule.title') }}</v-card-title>
            <v-card-subtitle class="text-wrap">{{ t('proposals.schedule.hint') }}</v-card-subtitle>
            <v-list density="comfortable">
              <v-list-item v-for="(item, i) in detail.schedule" :key="i" data-testid="proposal-schedule-row">
                <v-list-item-title class="text-wrap">{{ item.description }}</v-list-item-title>
                <v-list-item-subtitle>{{ item.due_on ? t('proposals.schedule.due', { date: day(item.due_on) }) : t('proposals.schedule.noDate') }}</v-list-item-subtitle>
                <template #append><span class="font-weight-medium text-no-wrap" data-testid="proposal-schedule-amount">{{ money(item.amount) }}</span></template>
              </v-list-item>
            </v-list>
          </v-card>

          <v-card elevation="0" border class="mb-4" data-testid="proposal-terms">
            <v-card-title class="text-subtitle-1 font-weight-bold">{{ t('proposals.terms.title') }}</v-card-title>
            <v-card-text>
              <p v-for="(paragraph, i) in terms" :key="i" class="terms__paragraph text-body-2">{{ paragraph }}</p>
              <p v-if="!terms.length" class="text-body-2 text-medium-emphasis mb-0">{{ t('proposals.terms.none') }}</p>
            </v-card-text>
          </v-card>
        </v-col>

        <v-col cols="12" md="4">
          <v-card elevation="0" border class="answer-card" data-testid="proposal-answer">
            <v-card-text>
              <div class="text-caption text-medium-emphasis">{{ t('proposals.totals.total') }}</div>
              <div class="text-h5 font-weight-bold mb-2">{{ money(detail.total) }}</div>
              <p v-if="answer.accept || answer.decline" class="text-body-2 text-medium-emphasis mb-4">{{ t('proposals.status.answerHint') }}</p>

              <v-btn
                v-if="answer.accept"
                block
                color="primary"
                variant="flat"
                size="large"
                prepend-icon="mdi-draw-pen"
                class="mb-2"
                :loading="store.busy.value"
                data-testid="proposal-accept"
                @click="accepting = true"
              >{{ t('proposals.accept.action') }}</v-btn>
              <v-btn
                v-if="answer.decline"
                block
                variant="text"
                color="error"
                class="mb-2"
                :disabled="store.busy.value"
                data-testid="proposal-decline"
                @click="declining = true"
              >{{ t('proposals.decline.action') }}</v-btn>

              <v-divider v-if="answer.accept || answer.decline" class="my-3" />

              <v-btn
                v-if="detail.pdf_url"
                block
                variant="outlined"
                prepend-icon="mdi-file-pdf-box"
                class="mb-2"
                :loading="pdf.opening.value === 'pdf'"
                data-testid="proposal-pdf"
                @click="openPdf(false)"
              >{{ t('proposals.pdf.open') }}</v-btn>
              <v-btn
                v-if="detail.signed_pdf_url"
                block
                variant="outlined"
                color="success"
                prepend-icon="mdi-file-certificate-outline"
                :loading="pdf.opening.value === 'signed'"
                data-testid="proposal-signed-pdf"
                @click="openPdf(true)"
              >{{ t('proposals.pdf.openSigned') }}</v-btn>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>

      <AcceptProposalDialog v-model="accepting" :store="store" :account-name="accountName" :business="name" @accepted="onAccepted" />
      <DeclineProposalDialog v-model="declining" :store="store" :business="name" @declined="onDeclined" />
    </template>
  </div>
</template>

<style scoped>
.terms__paragraph {
  white-space: pre-line;
  margin-bottom: 0.75em;
}

.terms__paragraph:last-child {
  margin-bottom: 0;
}

.totals > div + div {
  margin-top: 4px;
}

@media (min-width: 960px) {
  .answer-card {
    position: sticky;
    top: 80px;
  }
}
</style>
