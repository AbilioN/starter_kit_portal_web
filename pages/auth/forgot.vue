<script setup lang="ts">
definePageMeta({ layout: 'auth' });

const { t } = useI18n();
const route = useRoute();
const session = useSession();
const describe = useErrorText();

const email = ref(String(route.query.email ?? ''));
const busy = ref(false);
const error = ref<string | null>(null);

const submit = async () => {
  if (!email.value.trim()) return;
  busy.value = true;
  error.value = null;
  try {
    await session.forgot(email.value);
    await navigateTo({ path: '/auth/reset', query: { email: email.value.trim() } });
  } catch (e) {
    error.value = describe(e);
  } finally {
    busy.value = false;
  }
};
</script>

<template>
  <v-card-item>
    <v-card-title class="text-h5 font-weight-bold">{{ t('auth.forgot.title') }}</v-card-title>
    <v-card-subtitle class="text-wrap">{{ t('auth.forgot.subtitle') }}</v-card-subtitle>
  </v-card-item>
  <v-card-text>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4" data-testid="auth-error">{{ error }}</v-alert>
    <v-form @submit.prevent="submit">
      <v-text-field
        v-model="email"
        :label="t('auth.email')"
        type="email"
        autocomplete="email"
        prepend-inner-icon="mdi-email-outline"
        data-testid="forgot-email"
      />
      <v-btn type="submit" color="primary" size="large" block :loading="busy" :disabled="!email.trim()" data-testid="forgot-submit">
        {{ t('auth.forgot.submit') }}
      </v-btn>
    </v-form>
  </v-card-text>
  <v-divider />
  <v-card-text class="text-center text-body-2">
    <NuxtLink to="/auth/sign-in">{{ t('auth.backToSignIn') }}</NuxtLink>
  </v-card-text>
</template>
