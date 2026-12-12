import vuetify, { transformAssetUrls } from 'vite-plugin-vuetify';

/**
 * The customer web portal (root docs/29 §6): a single-page app, like the
 * admin panel. It talks to two services from the browser:
 *
 * - the platform (`platformUrl`), which owns the person's account, the
 *   directory and their links to businesses;
 * - each business's CRM portal API, at the `api_base_url` the platform hands
 *   out with a portal token. Locally the CRM resolves the tenant from
 *   `?tenant=<subdomain>` (`localTenantQuery`), since localhost has no
 *   tenant subdomain (docs/29 §2, §4.4).
 */
export default defineNuxtConfig({
  ssr: false,

  modules: [
    '@nuxtjs/i18n',
    // Vuetify's own Vite plugin imports only the components a template
    // uses: customers open the portal from an e-mail on a phone, so the
    // bundle should not carry the whole library.
    (_options, nuxt) => {
      nuxt.hooks.hook('vite:extendConfig', (config) => {
        config.plugins?.push(vuetify({ autoImport: true }));
      });
    },
  ],

  i18n: {
    locales: [
      { code: 'en', name: 'English', file: 'en.json' },
      { code: 'pt', name: 'Português', file: 'pt.json' },
      { code: 'es', name: 'Español', file: 'es.json' },
      { code: 'fr', name: 'Français', file: 'fr.json' },
    ],
    defaultLocale: 'en',
    langDir: 'locales/',
    strategy: 'no_prefix',
    // Before anyone signs in, the browser's language; afterwards the
    // account's own `locale` wins (plugins/session.client.ts).
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'portal_locale',
      alwaysRedirect: false,
    },
  },

  app: {
    head: {
      title: 'Portal',
      meta: [{ name: 'theme-color', content: '#2563EB' }],
    },
  },

  css: ['@mdi/font/css/materialdesignicons.css'],

  build: {
    transpile: ['vuetify'],
  },

  vite: {
    vue: {
      template: { transformAssetUrls },
    },
    server: {
      allowedHosts: true,
    },
  },

  // 3005 (docs/29 §2, the owner's choice): the platform's CORS_ORIGINS and PORTAL_WEB_URL name
  // this origin, so a browser on another port is refused by the platform.
  // PORT overrides it.
  devServer: {
    port: Number(process.env.PORT ?? 3005),
  },

  runtimeConfig: {
    public: {
      platformUrl: process.env.NUXT_PUBLIC_PLATFORM_URL ?? 'http://localhost:8010',
      // Append ?tenant=<subdomain> to CRM calls whose host carries no tenant
      // subdomain. The CRM honours it only in APP_ENV=local|testing.
      localTenantQuery: process.env.NODE_ENV !== 'production',
    },
  },

  typescript: {
    strict: true,
    shim: false,
  },

  sourcemap: { server: false, client: false },
  compatibilityDate: '2025-04-04',
});
