<script setup lang="ts">
import LanguageMenu from '~/components/LanguageMenu.vue';

/** Signing in, creating an account, codes: one card in the middle of the screen. */
const { t } = useI18n();
</script>

<template>
  <v-main class="auth-layout">
    <div class="auth-layout__top">
      <NuxtLink to="/directory" class="auth-layout__brand">
        <v-icon color="primary" size="28">mdi-calendar-heart</v-icon>
        <span class="text-h6 font-weight-bold">{{ t('app.name') }}</span>
      </NuxtLink>
      <LanguageMenu />
    </div>
    <div class="auth-layout__body">
      <v-card class="auth-layout__card" elevation="0" border>
        <slot />
      </v-card>
    </div>
  </v-main>
</template>

<style scoped>
.auth-layout {
  min-height: 100vh;
  background: linear-gradient(180deg, rgba(var(--v-theme-primary), 0.08) 0%, rgb(var(--v-theme-background)) 320px);
}

.auth-layout__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  max-width: 480px;
  margin: 0 auto;
  padding: 16px;
}

.auth-layout__brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: inherit;
  text-decoration: none;
}

.auth-layout__body {
  display: flex;
  justify-content: center;
  padding: 0 12px 48px;
}

.auth-layout__card {
  width: 100%;
  max-width: 440px;
  padding: 8px;
}
</style>
