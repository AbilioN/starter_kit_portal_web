<script setup lang="ts">
import { LOCALES, type Locale } from '~/types/platform';

/** The person's account (docs/29 §4.2 `PATCH /v1/me`): name and language. */
definePageMeta({ middleware: 'auth' });

const { t } = useI18n();
const session = useSession();
const toast = useToast();
const describe = useErrorText();

const names: Record<Locale, string> = { en: 'English', pt: 'Português', es: 'Español', fr: 'Français' };
const localeItems = LOCALES.map(code => ({ value: code, title: names[code] }));

const name = ref(session.account.value?.name ?? '');
const locale = ref<Locale>(session.account.value?.locale ?? session.uiLocale());
const saving = ref(false);
const error = ref<string | null>(null);

const syncFromAccount = () => {
  name.value = session.account.value?.name ?? '';
  locale.value = session.account.value?.locale ?? session.uiLocale();
};

onMounted(async () => {
  try {
    await session.refresh();
    syncFromAccount();
  } catch (e) {
    error.value = describe(e);
  }
});

const changed = computed(() => name.value.trim() !== (session.account.value?.name ?? '') || locale.value !== session.account.value?.locale);

const save = async () => {
  if (!name.value.trim()) return;
  saving.value = true;
  error.value = null;
  try {
    await session.update({ name: name.value.trim(), locale: locale.value });
    syncFromAccount();
    toast.success(t('common.saved'));
  } catch (e) {
    error.value = describe(e);
  } finally {
    saving.value = false;
  }
};

const signOut = async () => {
  await session.signOut();
  await navigateTo('/directory');
};
</script>

<template>
  <div class="account">
    <h1 class="text-h5 font-weight-bold mb-4">{{ t('account.title') }}</h1>

    <v-card elevation="0" border class="mb-4">
      <v-card-text>
        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ error }}</v-alert>
        <div class="d-flex align-center flex-wrap ga-2 mb-4">
          <v-icon>mdi-email-outline</v-icon>
          <span data-testid="account-email">{{ session.account.value?.email }}</span>
          <v-chip v-if="session.verified.value" size="small" color="success" variant="tonal" prepend-icon="mdi-check-decagram-outline">{{ t('account.verified') }}</v-chip>
          <v-chip
            v-else
            size="small"
            color="warning"
            variant="tonal"
            :to="{ path: '/auth/verify', query: { email: session.account.value?.email ?? '', redirect: '/account' } }"
          >{{ t('account.notVerified') }}</v-chip>
        </div>
        <v-form @submit.prevent="save">
          <v-text-field v-model="name" :label="t('auth.name')" maxlength="120" data-testid="account-name" />
          <v-select v-model="locale" :items="localeItems" :label="t('account.language')" :hint="t('account.languageHint')" persistent-hint class="mb-4" data-testid="account-locale" />
          <v-btn type="submit" color="primary" :loading="saving" :disabled="!changed || !name.trim()" data-testid="account-save">{{ t('common.save') }}</v-btn>
        </v-form>
      </v-card-text>
    </v-card>

    <v-card elevation="0" border>
      <v-list>
        <v-list-item prepend-icon="mdi-lock-reset" :title="t('account.changePassword')" :to="{ path: '/auth/forgot', query: { email: session.account.value?.email ?? '' } }" />
        <v-list-item prepend-icon="mdi-logout" :title="t('auth.signOut')" base-color="error" data-testid="account-sign-out" @click="signOut" />
      </v-list>
    </v-card>
  </div>
</template>

<style scoped>
.account {
  max-width: 560px;
  margin: 0 auto;
}
</style>
