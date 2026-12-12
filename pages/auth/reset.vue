<script setup lang="ts">
definePageMeta({ layout: 'auth' });

const { t } = useI18n();
const route = useRoute();
const session = useSession();
const toast = useToast();
const describe = useErrorText();

const email = ref(String(route.query.email ?? ''));
const code = ref('');
const password = ref('');
const show = ref(false);
const busy = ref(false);
const error = ref<string | null>(null);

const valid = computed(() => email.value.trim() !== '' && /^\d{6}$/.test(code.value.trim()) && password.value.length >= 8);
const passwordRule = (v: string) => (v ?? '').length >= 8 || t('auth.passwordMin');

const submit = async () => {
  if (!valid.value) return;
  busy.value = true;
  error.value = null;
  try {
    await session.reset(email.value, code.value, password.value);
    toast.success(t('auth.reset.done'));
    await navigateTo({ path: '/auth/sign-in', query: { email: email.value.trim() } });
  } catch (e) {
    error.value = describe(e);
  } finally {
    busy.value = false;
  }
};
</script>

<template>
  <v-card-item>
    <v-card-title class="text-h5 font-weight-bold">{{ t('auth.reset.title') }}</v-card-title>
    <v-card-subtitle class="text-wrap">{{ t('auth.reset.subtitle', { email }) }}</v-card-subtitle>
  </v-card-item>
  <v-card-text>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4" data-testid="auth-error">{{ error }}</v-alert>
    <v-form @submit.prevent="submit">
      <v-text-field v-model="email" :label="t('auth.email')" type="email" autocomplete="email" prepend-inner-icon="mdi-email-outline" data-testid="reset-email" />
      <v-text-field
        v-model="code"
        :label="t('auth.code')"
        inputmode="numeric"
        autocomplete="one-time-code"
        maxlength="6"
        prepend-inner-icon="mdi-numeric"
        data-testid="reset-code"
      />
      <v-text-field
        v-model="password"
        :label="t('auth.newPassword')"
        :type="show ? 'text' : 'password'"
        autocomplete="new-password"
        prepend-inner-icon="mdi-lock-outline"
        :append-inner-icon="show ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
        :rules="[passwordRule]"
        :hint="t('auth.passwordMin')"
        persistent-hint
        class="mb-4"
        data-testid="reset-password"
        @click:append-inner="show = !show"
      />
      <v-btn type="submit" color="primary" size="large" block :loading="busy" :disabled="!valid" data-testid="reset-submit">
        {{ t('auth.reset.submit') }}
      </v-btn>
    </v-form>
  </v-card-text>
  <v-divider />
  <v-card-text class="text-center text-body-2">
    <NuxtLink :to="{ path: '/auth/forgot', query: { email } }">{{ t('auth.reset.again') }}</NuxtLink>
  </v-card-text>
</template>
