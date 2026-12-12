import 'vuetify/styles';
import { createVuetify } from 'vuetify';
import { DEFAULT_PRIMARY, THEME_NAME } from '~/config/brand';

export default defineNuxtPlugin((nuxtApp) => {
  const vuetify = createVuetify({
    theme: {
      defaultTheme: THEME_NAME,
      themes: {
        [THEME_NAME]: {
          dark: false,
          colors: {
            primary: DEFAULT_PRIMARY,
            secondary: '#0F766E',
            background: '#F6F8FB',
            surface: '#FFFFFF',
            error: '#DC2626',
            success: '#16A34A',
            warning: '#D97706',
            info: '#0284C7',
          },
        },
      },
    },
    defaults: {
      VCard: { rounded: 'lg' },
      VBtn: { rounded: 'lg' },
      VTextField: { variant: 'outlined', density: 'comfortable', color: 'primary' },
      VTextarea: { variant: 'outlined', density: 'comfortable', color: 'primary' },
      VSelect: { variant: 'outlined', density: 'comfortable', color: 'primary' },
      VAutocomplete: { variant: 'outlined', density: 'comfortable', color: 'primary' },
      VTooltip: { location: 'top' },
    },
  });
  nuxtApp.vueApp.use(vuetify);
});
