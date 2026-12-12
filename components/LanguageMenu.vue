<script setup lang="ts">
import { LOCALES, type Locale } from '~/types/platform';

/**
 * The language switcher. Signed in, the choice is the account's (PATCH
 * /v1/me), so e-mails and the businesses' CRMs follow it; signed out it is
 * only this browser's.
 */
const { t, locale, setLocale } = useI18n();
const session = useSession();
const toast = useToast();
const describe = useErrorText();

const names: Record<Locale, string> = { en: 'English', pt: 'Português', es: 'Español', fr: 'Français' };

const choose = async (code: Locale) => {
  if (code === locale.value) return;
  if (session.signedIn.value) {
    try {
      await session.update({ locale: code });
    } catch (e) {
      toast.error(describe(e));
    }
    return;
  }
  await setLocale(code);
};
</script>

<template>
  <v-menu>
    <template #activator="{ props: menu }">
      <v-btn v-bind="menu" variant="text" :aria-label="t('nav.language')" data-testid="language-menu">
        <v-icon start>mdi-translate</v-icon>{{ locale.toUpperCase() }}
      </v-btn>
    </template>
    <v-list density="compact">
      <v-list-item
        v-for="code in LOCALES"
        :key="code"
        :active="code === locale"
        :title="names[code]"
        :data-testid="`language-${code}`"
        @click="choose(code)"
      />
    </v-list>
  </v-menu>
</template>
