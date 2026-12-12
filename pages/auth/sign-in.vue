<script setup lang="ts">
import { safeRedirect } from '~/utils/redirect';

definePageMeta({ layout: 'auth', middleware: 'guest' });

const { t } = useI18n();
const route = useRoute();
const session = useSession();
const describe = useErrorText();

const email = ref(String(route.query.email ?? ''));
const password = ref('');
const show = ref(false);
const busy = ref(false);
const error = ref<string | null>(null);

const expired = computed(() => route.query.expired === '1');
const redirect = computed(() => safeRedirect(route.query.redirect));
const carry = computed(() => (route.query.redirect ? { redirect: String(route.query.redirect) } : {}));

const submit = async () => {
  if (!email.value.trim() || !password.value) return;
  busy.value = true;
  error.value = null;
  try {
    await session.signIn(email.value, password.value);
    await navigateTo(redirect.value);
  } catch (e) {
    error.value = describe(e);
  } finally {
    busy.value = false;
  }
};
</script>

<template>
  <v-card-item>
    <v-card-title class="text-h5 font-weight-bold">{{ t('auth.signInTitle') }}</v-card-title>
    <v-card-subtitle class="text-wrap">{{ t('auth.signInSubtitle') }}</v-card-subtitle>
  </v-card-item>
  <v-card-text>
    <v-alert v-if="expired && !error" type="info" variant="tonal" density="compact" class="mb-4">{{ t('auth.sessionExpired') }}</v-alert>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4" data-testid="auth-error">{{ error }}</v-alert>
    <v-form @submit.prevent="submit">
      <v-text-field
        v-model="email"
        :label="t('auth.email')"
        type="email"
        autocomplete="email"
        prepend-inner-icon="mdi-email-outline"
        data-testid="sign-in-email"
      />
      <v-text-field
        v-model="password"
        :label="t('auth.password')"
        :type="show ? 'text' : 'password'"
        autocomplete="current-password"
        prepend-inner-icon="mdi-lock-outline"
        :append-inner-icon="show ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
        data-testid="sign-in-password"
        @click:append-inner="show = !show"
      />
      <div class="d-flex justify-end mb-4">
        <NuxtLink :to="{ path: '/auth/forgot', query: { email } }" class="text-body-2">{{ t('auth.forgotLink') }}</NuxtLink>
      </div>
      <v-btn type="submit" color="primary" size="large" block :loading="busy" :disabled="!email.trim() || !password" data-testid="sign-in-submit">
        {{ t('auth.signIn') }}
      </v-btn>
    </v-form>
  </v-card-text>
  <v-divider />
  <v-card-text class="text-center text-body-2">
    {{ t('auth.noAccount') }}
    <NuxtLink :to="{ path: '/auth/register', query: carry }" data-testid="go-register">{{ t('auth.createAccount') }}</NuxtLink>
  </v-card-text>
</template>
