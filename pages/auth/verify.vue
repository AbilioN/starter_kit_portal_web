<script setup lang="ts">
import { safeRedirect } from '~/utils/redirect';

definePageMeta({ layout: 'auth' });

const { t } = useI18n();
const route = useRoute();
const session = useSession();
const toast = useToast();
const describe = useErrorText();

const email = ref(String(route.query.email ?? session.account.value?.email ?? ''));
const code = ref('');
const busy = ref(false);
const resending = ref(false);
const cooldown = ref(0);
const error = ref<string | null>(null);
const sent = ref(route.query.sent === '1');

let timer: ReturnType<typeof setInterval> | null = null;
onBeforeUnmount(() => { if (timer) clearInterval(timer); });

const redirect = computed(() => safeRedirect(route.query.redirect));
const codeOk = computed(() => /^\d{6}$/.test(code.value.trim()));

const submit = async () => {
  if (!email.value.trim() || !codeOk.value) return;
  busy.value = true;
  error.value = null;
  try {
    await session.verify(email.value, code.value);
    toast.success(t('auth.verify.done'));
    await navigateTo(redirect.value);
  } catch (e) {
    error.value = describe(e);
  } finally {
    busy.value = false;
  }
};

/** Always "sent", whether or not the address has an account: the platform never says. */
const resend = async () => {
  if (!email.value.trim() || cooldown.value > 0) return;
  resending.value = true;
  error.value = null;
  try {
    await session.resend(email.value);
    sent.value = true;
    // The platform sends at most one code a minute and answers 204 either way.
    cooldown.value = 60;
    timer = setInterval(() => {
      cooldown.value -= 1;
      if (cooldown.value <= 0 && timer) {
        clearInterval(timer);
        timer = null;
      }
    }, 1000);
  } catch (e) {
    error.value = describe(e);
  } finally {
    resending.value = false;
  }
};
</script>

<template>
  <v-card-item>
    <v-card-title class="text-h5 font-weight-bold">{{ t('auth.verify.title') }}</v-card-title>
    <v-card-subtitle class="text-wrap">{{ t('auth.verify.subtitle') }}</v-card-subtitle>
  </v-card-item>
  <v-card-text>
    <v-alert v-if="sent && !error" type="info" variant="tonal" density="compact" class="mb-4" data-testid="verify-sent">
      {{ t('auth.verify.sent', { email }) }}
    </v-alert>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4" data-testid="auth-error">{{ error }}</v-alert>
    <v-form @submit.prevent="submit">
      <v-text-field
        v-model="email"
        :label="t('auth.email')"
        type="email"
        autocomplete="email"
        prepend-inner-icon="mdi-email-outline"
        data-testid="verify-email"
      />
      <v-text-field
        v-model="code"
        :label="t('auth.code')"
        inputmode="numeric"
        autocomplete="one-time-code"
        maxlength="6"
        prepend-inner-icon="mdi-numeric"
        :hint="t('auth.codeHint')"
        persistent-hint
        class="mb-4 code-field"
        data-testid="verify-code"
      />
      <v-btn type="submit" color="primary" size="large" block :loading="busy" :disabled="!email.trim() || !codeOk" data-testid="verify-submit">
        {{ t('auth.verify.submit') }}
      </v-btn>
    </v-form>
  </v-card-text>
  <v-card-text class="text-center pt-0">
    <v-btn variant="text" :loading="resending" :disabled="!email.trim() || cooldown > 0" data-testid="verify-resend" @click="resend">
      {{ cooldown > 0 ? t('auth.verify.resendIn', { s: cooldown }) : t('auth.verify.resend') }}
    </v-btn>
  </v-card-text>
</template>

<style scoped>
.code-field :deep(input) {
  letter-spacing: 0.3em;
  font-size: 1.2rem;
}
</style>
