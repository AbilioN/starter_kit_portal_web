<script setup lang="ts">
import BusinessAvatar from '~/components/BusinessAvatar.vue';
import { ApiError } from '~/infrastructure/http/request';
import type { DirectoryBusiness } from '~/types/platform';
import { opensPortal } from '~/utils/business';

/**
 * A business's page in the directory, with "Send a message" (docs/29 §6
 * screen 2). The platform hands the message to the business's CRM, where
 * it becomes a contact and a deal; the person's link starts at
 * `interested`.
 *
 * Sending needs a verified e-mail. The form says so before anyone types,
 * with a way to verify, rather than after a refusal.
 */
const { t } = useI18n();
const route = useRoute();
const { $services } = useNuxtApp();
const session = useSession();
const mine = useMyBusinesses();
const brand = useBrand();
const toast = useToast();
const describe = useErrorText();
const kindLabel = useKindLabel();

const tenant = computed(() => String(route.params.tenant));
const business = ref<DirectoryBusiness | null>(null);
const loading = ref(true);
const missing = ref(false);
const error = ref<string | null>(null);

const load = async () => {
  loading.value = true;
  error.value = null;
  missing.value = false;
  try {
    business.value = await $services.businesses.listed(tenant.value);
    brand.apply(business.value.primary_color);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) missing.value = true;
    else error.value = describe(e);
  } finally {
    loading.value = false;
  }
  if (session.signedIn.value) void mine.load();
};

onMounted(load);
onBeforeUnmount(() => brand.reset());

const link = computed(() => mine.find(tenant.value));

/* ── the message ──────────────────────────────────────────────────────── */

const message = ref('');
const phone = ref('');
const sending = ref(false);
const sendError = ref<string | null>(null);
const needsVerify = ref(false);
const sent = ref(false);

/**
 * One key per message: a retry after a dropped connection sends the same
 * key, so the business gets one inquiry, not two. Editing the text makes it
 * a new message.
 */
let idempotencyKey: string | null = null;
watch([message, phone], () => { idempotencyKey = null; });

const newKey = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const canSend = computed(() => {
  const length = message.value.trim().length;
  return length >= 1 && length <= 2000;
});

const here = computed(() => route.fullPath);
const verifyLink = computed(() => ({ path: '/auth/verify', query: { email: session.account.value?.email ?? '', redirect: here.value } }));

const send = async () => {
  if (!canSend.value || sending.value) return;
  sending.value = true;
  sendError.value = null;
  needsVerify.value = false;
  idempotencyKey ??= newKey();
  try {
    await $services.businesses.inquire(tenant.value, message.value, phone.value || null, idempotencyKey);
    sent.value = true;
    message.value = '';
    phone.value = '';
    idempotencyKey = null;
    toast.success(t('directory.inquiry.sentToast'));
    void mine.load(true);
  } catch (e) {
    if (e instanceof ApiError && e.code === 'email_not_verified') {
      needsVerify.value = true;
      // The account said verified, the platform says not: believe the platform.
      void session.refresh().catch(() => undefined);
    }
    sendError.value = describe(e);
  } finally {
    sending.value = false;
  }
};
</script>

<template>
  <div>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" class="mb-2 px-1" to="/directory" data-testid="back-to-directory">{{ t('directory.back') }}</v-btn>

    <v-skeleton-loader v-if="loading" type="card, article" />

    <v-card v-else-if="missing" elevation="0" border class="pa-8 text-center" data-testid="business-missing">
      <v-icon size="48" color="medium-emphasis">mdi-store-off-outline</v-icon>
      <p class="text-body-1 mt-2 mb-0">{{ t('directory.notListed') }}</p>
    </v-card>

    <v-alert v-else-if="error" type="error" variant="tonal">
      {{ error }}
      <template #append><v-btn variant="text" @click="load">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <v-row v-else-if="business">
      <v-col cols="12" md="7">
        <v-card elevation="0" border class="business-hero" data-testid="business-profile">
          <div class="business-hero__band" />
          <v-card-item class="pt-0">
            <BusinessAvatar :name="business.name" :logo-url="business.logo_url" :color="business.primary_color" :size="84" class="business-hero__logo" />
            <h1 class="text-h5 font-weight-bold mt-3" data-testid="business-name">{{ business.name }}</h1>
            <div class="d-flex align-center flex-wrap ga-2 mt-1 text-medium-emphasis">
              <v-chip v-if="business.kind" size="small" color="primary" variant="tonal">{{ kindLabel(business.kind) }}</v-chip>
              <span v-if="business.city"><v-icon size="16">mdi-map-marker-outline</v-icon> {{ business.city }}</span>
            </div>
          </v-card-item>
          <v-card-text v-if="business.description" class="text-body-1 business-hero__description">{{ business.description }}</v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" md="5">
        <v-card elevation="0" border data-testid="inquiry-card">
          <v-card-title class="text-subtitle-1 font-weight-bold">{{ t('directory.inquiry.title') }}</v-card-title>

          <v-card-text v-if="link?.level === 'client'">
            <v-alert type="success" variant="tonal" density="compact" class="mb-3">{{ t('directory.inquiry.alreadyClient', { name: business.name }) }}</v-alert>
            <v-btn color="primary" block :to="`/b/${encodeURIComponent(business.tenant)}`">{{ t('businesses.open') }}</v-btn>
          </v-card-text>

          <v-card-text v-else-if="!session.signedIn.value" data-testid="inquiry-signed-out">
            <p class="text-body-2 mb-4">{{ t('directory.inquiry.signInFirst', { name: business.name }) }}</p>
            <v-btn color="primary" block class="mb-2" :to="{ path: '/auth/register', query: { redirect: here } }" data-testid="inquiry-register">{{ t('auth.createAccount') }}</v-btn>
            <v-btn variant="outlined" block :to="{ path: '/auth/sign-in', query: { redirect: here } }" data-testid="inquiry-sign-in">{{ t('auth.signIn') }}</v-btn>
          </v-card-text>

          <v-card-text v-else-if="!session.verified.value || needsVerify" data-testid="inquiry-unverified">
            <v-alert type="warning" variant="tonal" density="compact" class="mb-4">{{ t('directory.inquiry.verifyFirst', { email: session.account.value?.email ?? '' }) }}</v-alert>
            <v-btn color="primary" block :to="verifyLink" data-testid="inquiry-verify">{{ t('auth.verify.bannerAction') }}</v-btn>
          </v-card-text>

          <v-card-text v-else>
            <v-alert v-if="sent" type="success" variant="tonal" density="compact" class="mb-4" data-testid="inquiry-sent">
              {{ t('directory.inquiry.sent', { name: business.name }) }}
              <div class="mt-1"><NuxtLink to="/businesses">{{ t('nav.myBusinesses') }}</NuxtLink></div>
            </v-alert>
            <v-alert v-else-if="link?.level === 'interested'" type="info" variant="tonal" density="compact" class="mb-4">
              {{ t('directory.inquiry.alreadySent') }}
              <!-- Prospect mode (root docs/32 §5.1): what the business sent is inside. -->
              <div v-if="opensPortal(link)" class="mt-1"><NuxtLink :to="`/b/${encodeURIComponent(business.tenant)}`" data-testid="directory-open-prospect">{{ t('directory.inquiry.openProspect', { name: business.name }) }}</NuxtLink></div>
            </v-alert>
            <v-alert v-if="sendError" type="error" variant="tonal" density="compact" class="mb-4" data-testid="inquiry-error">{{ sendError }}</v-alert>
            <v-form @submit.prevent="send">
              <v-textarea
                v-model="message"
                :label="t('directory.inquiry.message')"
                :placeholder="t('directory.inquiry.placeholder')"
                rows="5"
                auto-grow
                counter="2000"
                maxlength="2000"
                data-testid="inquiry-message"
              />
              <v-text-field
                v-model="phone"
                :label="t('directory.inquiry.phone')"
                type="tel"
                autocomplete="tel"
                prepend-inner-icon="mdi-phone-outline"
                maxlength="40"
                class="mt-2"
                data-testid="inquiry-phone"
              />
              <v-btn type="submit" color="primary" size="large" block :loading="sending" :disabled="!canSend" prepend-icon="mdi-send-outline" data-testid="inquiry-send">
                {{ t('directory.inquiry.send') }}
              </v-btn>
            </v-form>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<style scoped>
.business-hero__band {
  height: 72px;
  background: linear-gradient(135deg, rgb(var(--v-theme-primary)) 0%, rgba(var(--v-theme-primary), 0.6) 100%);
}

.business-hero__logo {
  margin-top: -42px;
  border: 3px solid rgb(var(--v-theme-surface));
}

.business-hero__description {
  white-space: pre-line;
}
</style>
