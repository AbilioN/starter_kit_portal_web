<script setup lang="ts">
import BusinessAvatar from '~/components/BusinessAvatar.vue';
import { ApiError } from '~/infrastructure/http/request';
import type { Invitation } from '~/types/platform';
import { opensPortal } from '~/utils/business';

/**
 * Accepting an invitation (docs/29 §6 screen 5): the business that invited
 * the person, then — signed in — one button. Not signed in, the person
 * signs in or creates an account first and comes back here.
 *
 * Accepting links the account to the business's contact; the CRM says
 * whether that already makes the person a client or not yet (the link
 * waits at `interested`). Either way the business opens when the platform
 * gives the link a `portal`: since root docs/32 §5.1 a prospect sees the
 * proposals waiting there (an invitation is how a proposal reaches someone
 * without an account).
 */
const { t } = useI18n();
const route = useRoute();
const { $services } = useNuxtApp();
const session = useSession();
const mine = useMyBusinesses();
const brand = useBrand();
const toast = useToast();
const describe = useErrorText();

const token = computed(() => String(route.params.token));
const invitation = ref<Invitation | null>(null);
const loading = ref(true);
const missing = ref(false);
const error = ref<string | null>(null);

const load = async () => {
  loading.value = true;
  error.value = null;
  missing.value = false;
  try {
    invitation.value = await $services.businesses.invitation(token.value);
    brand.apply(invitation.value.business.primary_color);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) missing.value = true;
    else error.value = describe(e);
  } finally {
    loading.value = false;
  }
};

onMounted(load);
onBeforeUnmount(() => brand.reset());

const here = computed(() => route.fullPath);
const otherEmail = computed(() => {
  const mineEmail = session.account.value?.email?.toLowerCase();
  const invited = invitation.value?.email?.toLowerCase();
  return !!mineEmail && !!invited && mineEmail !== invited;
});

const accepting = ref(false);
const acceptError = ref<string | null>(null);
const outcome = ref<'expired' | 'used' | null>(null);

const accept = async () => {
  accepting.value = true;
  acceptError.value = null;
  try {
    const link = await $services.businesses.accept(token.value);
    const entry = (await mine.load(true)).find(b => b.tenant === link.tenant);
    if (link.level === 'client' || (entry && opensPortal(entry))) {
      toast.success(t('invite.acceptedClient', { name: invitation.value?.business.name ?? '' }));
      await navigateTo(`/b/${encodeURIComponent(link.tenant)}`);
    } else {
      toast.success(t('invite.accepted', { name: invitation.value?.business.name ?? '' }));
      await navigateTo('/businesses');
    }
  } catch (e) {
    if (e instanceof ApiError && e.code === 'invitation_expired') outcome.value = 'expired';
    else if (e instanceof ApiError && e.code === 'invitation_used') outcome.value = 'used';
    else acceptError.value = describe(e);
  } finally {
    accepting.value = false;
  }
};

const expired = computed(() => outcome.value === 'expired' || !!invitation.value?.expired);
const used = computed(() => outcome.value === 'used' || !!invitation.value?.accepted);
</script>

<template>
  <div class="invite">
    <v-skeleton-loader v-if="loading" type="card" />

    <v-card v-else-if="missing" elevation="0" border class="pa-8 text-center" data-testid="invite-missing">
      <v-icon size="48" color="medium-emphasis">mdi-email-remove-outline</v-icon>
      <p class="text-body-1 mt-2 mb-0">{{ t('invite.missing') }}</p>
    </v-card>

    <v-alert v-else-if="error" type="error" variant="tonal">
      {{ error }}
      <template #append><v-btn variant="text" @click="load">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <v-card v-else-if="invitation" elevation="0" border class="text-center pa-4" data-testid="invite-card">
      <BusinessAvatar :name="invitation.business.name" :logo-url="invitation.business.logo_url" :color="invitation.business.primary_color" :size="80" class="mb-3" />
      <h1 class="text-h5 font-weight-bold" data-testid="invite-business">{{ invitation.business.name }}</h1>
      <p class="text-body-1 mt-2">{{ t('invite.lead', { name: invitation.business.name }) }}</p>
      <p class="text-body-2 text-medium-emphasis">{{ t('invite.for', { email: invitation.email }) }}</p>

      <v-alert v-if="expired" type="error" variant="tonal" class="text-left mt-4" data-testid="invite-expired">
        {{ t('invite.expired', { name: invitation.business.name }) }}
      </v-alert>

      <v-alert v-else-if="used" type="info" variant="tonal" class="text-left mt-4" data-testid="invite-used">
        {{ t('invite.used') }}
        <div v-if="session.signedIn.value" class="mt-2"><NuxtLink to="/businesses">{{ t('nav.myBusinesses') }}</NuxtLink></div>
      </v-alert>

      <template v-else-if="!session.signedIn.value">
        <p class="text-body-2 mt-4">{{ t('invite.signInFirst') }}</p>
        <v-btn
          color="primary"
          size="large"
          block
          class="mb-2"
          :to="{ path: '/auth/register', query: { email: invitation.email, name: invitation.name ?? '', redirect: here } }"
          data-testid="invite-register"
        >{{ t('auth.createAccount') }}</v-btn>
        <v-btn variant="outlined" size="large" block :to="{ path: '/auth/sign-in', query: { email: invitation.email, redirect: here } }" data-testid="invite-sign-in">
          {{ t('invite.haveAccount') }}
        </v-btn>
      </template>

      <template v-else>
        <v-alert v-if="otherEmail" type="info" variant="tonal" density="compact" class="text-left mt-4">
          {{ t('invite.otherEmail', { email: session.account.value?.email ?? '' }) }}
        </v-alert>
        <v-alert v-if="acceptError" type="error" variant="tonal" density="compact" class="text-left mt-4" data-testid="invite-error">{{ acceptError }}</v-alert>
        <v-btn color="primary" size="large" block class="mt-4" :loading="accepting" data-testid="invite-accept" @click="accept">
          {{ t('invite.accept') }}
        </v-btn>
      </template>
    </v-card>
  </div>
</template>

<style scoped>
.invite {
  max-width: 520px;
  margin: 0 auto;
}
</style>
