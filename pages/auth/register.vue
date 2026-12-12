<script setup lang="ts">
import { ApiError } from '~/infrastructure/http/request';

definePageMeta({ layout: 'auth', middleware: 'guest' });

const { t } = useI18n();
const route = useRoute();
const session = useSession();
const describe = useErrorText();

const name = ref(String(route.query.name ?? ''));
const email = ref(String(route.query.email ?? ''));
const password = ref('');
const show = ref(false);
const busy = ref(false);
const error = ref<string | null>(null);
const taken = ref(false);
const fieldErrors = ref<Record<string, string[]>>({});

const passwordRule = (v: string) => (v ?? '').length >= 8 || t('auth.passwordMin');
const valid = computed(() => name.value.trim() !== '' && /.+@.+\..+/.test(email.value.trim()) && password.value.length >= 8);
const carry = computed(() => (route.query.redirect ? { redirect: String(route.query.redirect) } : {}));

const submit = async () => {
  if (!valid.value) return;
  busy.value = true;
  error.value = null;
  taken.value = false;
  fieldErrors.value = {};
  try {
    await session.register(name.value, email.value, password.value);
    await navigateTo({ path: '/auth/verify', query: { email: email.value.trim(), ...carry.value, sent: '1' } });
  } catch (e) {
    taken.value = e instanceof ApiError && e.code === 'email_taken';
    fieldErrors.value = e instanceof ApiError ? e.errors : {};
    error.value = describe(e);
  } finally {
    busy.value = false;
  }
};
</script>

<template>
  <v-card-item>
    <v-card-title class="text-h5 font-weight-bold">{{ t('auth.registerTitle') }}</v-card-title>
    <v-card-subtitle class="text-wrap">{{ t('auth.registerSubtitle') }}</v-card-subtitle>
  </v-card-item>
  <v-card-text>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4" data-testid="auth-error">
      {{ error }}
      <div v-if="taken" class="mt-1">
        <NuxtLink :to="{ path: '/auth/sign-in', query: { email, ...carry } }">{{ t('auth.signInInstead') }}</NuxtLink>
      </div>
    </v-alert>
    <v-form @submit.prevent="submit">
      <v-text-field
        v-model="name"
        :label="t('auth.name')"
        autocomplete="name"
        prepend-inner-icon="mdi-account-outline"
        maxlength="120"
        :error-messages="fieldErrors.name"
        data-testid="register-name"
      />
      <v-text-field
        v-model="email"
        :label="t('auth.email')"
        type="email"
        autocomplete="email"
        prepend-inner-icon="mdi-email-outline"
        :error-messages="fieldErrors.email"
        data-testid="register-email"
      />
      <v-text-field
        v-model="password"
        :label="t('auth.password')"
        :type="show ? 'text' : 'password'"
        autocomplete="new-password"
        prepend-inner-icon="mdi-lock-outline"
        :append-inner-icon="show ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
        :hint="t('auth.passwordMin')"
        :rules="[passwordRule]"
        :error-messages="fieldErrors.password"
        persistent-hint
        class="mb-4"
        data-testid="register-password"
        @click:append-inner="show = !show"
      />
      <v-btn type="submit" color="primary" size="large" block :loading="busy" :disabled="!valid" data-testid="register-submit">
        {{ t('auth.createAccount') }}
      </v-btn>
    </v-form>
  </v-card-text>
  <v-divider />
  <v-card-text class="text-center text-body-2">
    {{ t('auth.haveAccount') }}
    <NuxtLink :to="{ path: '/auth/sign-in', query: carry }">{{ t('auth.signIn') }}</NuxtLink>
  </v-card-text>
</template>
