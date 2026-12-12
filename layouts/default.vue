<script setup lang="ts">
import { useDisplay } from 'vuetify';
import BusinessAvatar from '~/components/BusinessAvatar.vue';
import LanguageMenu from '~/components/LanguageMenu.vue';

/**
 * The app shell: a bar on top, the page, and on a phone a bottom
 * navigation once signed in (customers open the portal from e-mail links on
 * their phones). Inside a business the bar wears the business's name, logo
 * and colour.
 */
const { t } = useI18n();
const route = useRoute();
const { mdAndUp, smAndDown } = useDisplay();
const session = useSession();
const { account, signedIn, verified } = session;
const business = useBusiness();
const { toast } = useToast();

const toastOpen = ref(false);
watch(toast, (value) => { toastOpen.value = !!value; });

const inBusiness = computed(() => route.path.startsWith('/b/'));
const brand = computed(() => (inBusiness.value ? business.brand.value : null));

const nav = [
  { to: '/directory', icon: 'mdi-compass-outline', label: 'nav.directory', id: 'directory' },
  { to: '/businesses', icon: 'mdi-briefcase-outline', label: 'nav.myBusinesses', id: 'businesses' },
  { to: '/account', icon: 'mdi-account-circle-outline', label: 'nav.account', id: 'account' },
];

const signOut = async () => {
  await session.signOut();
  await navigateTo('/directory');
};

const verifyLink = computed(() => ({ path: '/auth/verify', query: { email: account.value?.email ?? '', redirect: route.fullPath } }));
</script>

<template>
  <v-app-bar color="primary" flat density="comfortable" data-testid="app-bar">
    <template #prepend>
      <v-btn v-if="inBusiness" icon="mdi-arrow-left" :aria-label="t('nav.myBusinesses')" to="/businesses" data-testid="back-to-businesses" />
      <NuxtLink v-else to="/" class="app-home" :aria-label="t('app.name')">
        <v-icon size="28" class="ml-2">mdi-calendar-heart</v-icon>
      </NuxtLink>
    </template>

    <v-app-bar-title>
      <span v-if="brand" class="d-inline-flex align-center ga-2" data-testid="app-bar-business">
        <BusinessAvatar :name="brand.name" :logo-url="brand.logoUrl" :color="brand.color" :size="30" />
        <span class="text-truncate">{{ brand.name }}</span>
      </span>
      <span v-else>{{ t('app.name') }}</span>
    </v-app-bar-title>

    <template #append>
      <template v-if="mdAndUp">
        <v-btn v-for="item in nav.slice(0, signedIn ? 2 : 1)" :key="item.to" :to="item.to" variant="text" :data-testid="`nav-${item.id}`">
          {{ t(item.label) }}
        </v-btn>
      </template>

      <!-- Signed in too: the language is the account's, and the screen reloads in it (docs/31 §6). -->
      <LanguageMenu v-if="signedIn" />
      <v-menu v-if="signedIn">
        <template #activator="{ props: menu }">
          <v-btn v-bind="menu" icon :aria-label="t('nav.account')" data-testid="account-menu">
            <v-avatar size="32" color="white" class="text-primary font-weight-bold">{{ (account?.name ?? '?').slice(0, 1).toUpperCase() }}</v-avatar>
          </v-btn>
        </template>
        <v-list density="compact" min-width="220">
          <v-list-item :title="account?.name" :subtitle="account?.email" />
          <v-divider />
          <v-list-item prepend-icon="mdi-account-circle-outline" :title="t('nav.account')" to="/account" />
          <v-list-item prepend-icon="mdi-logout" :title="t('auth.signOut')" data-testid="sign-out" @click="signOut" />
        </v-list>
      </v-menu>
      <template v-else>
        <LanguageMenu />
        <v-btn variant="tonal" class="ml-1 mr-2" :to="{ path: '/auth/sign-in', query: { redirect: route.fullPath } }" data-testid="nav-sign-in">
          {{ t('auth.signIn') }}
        </v-btn>
      </template>
    </template>
  </v-app-bar>

  <v-main>
    <v-alert
      v-if="signedIn && !verified"
      type="warning"
      variant="tonal"
      density="compact"
      rounded="0"
      class="verify-banner"
      data-testid="verify-banner"
    >
      <div class="d-flex align-center flex-wrap ga-2">
        <span>{{ t('auth.verify.banner') }}</span>
        <v-btn size="small" variant="flat" color="warning" :to="verifyLink">{{ t('auth.verify.bannerAction') }}</v-btn>
      </div>
    </v-alert>
    <div class="page" :class="{ 'page--with-bottom-nav': signedIn && smAndDown }">
      <slot />
    </div>
  </v-main>

  <v-bottom-navigation v-if="signedIn && smAndDown" grow color="primary" data-testid="bottom-nav">
    <v-btn v-for="item in nav" :key="item.to" :to="item.to" :value="item.to">
      <v-icon>{{ item.icon }}</v-icon>
      <span>{{ t(item.label) }}</span>
    </v-btn>
  </v-bottom-navigation>

  <v-snackbar :key="toast?.id" v-model="toastOpen" :color="toast?.color" timeout="3000" location="top" data-testid="toast">
    {{ toast?.text }}
  </v-snackbar>
</template>

<style scoped>
.app-home {
  color: inherit;
  display: inline-flex;
}

.page {
  max-width: 1100px;
  margin: 0 auto;
  padding: 16px 12px 32px;
}

.page--with-bottom-nav {
  padding-bottom: 88px;
}

@media (min-width: 600px) {
  .page {
    padding: 24px 24px 40px;
  }
}
</style>
