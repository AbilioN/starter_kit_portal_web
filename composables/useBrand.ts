import { useTheme } from 'vuetify';
import { DEFAULT_PRIMARY, THEME_NAME } from '~/config/brand';
import { safeColor } from '~/utils/format';

/**
 * Inside a business the portal wears its colour (docs/29 §6 screen 4): the
 * theme's primary becomes the business's, and goes back when the person
 * leaves. Only a plain hex colour is accepted — it reaches the theme's CSS.
 * Vuetify derives the text colour on top of it, so a pale brand still reads.
 */
export const useBrand = () => {
  const theme = useTheme();

  const apply = (color: string | null | undefined) => {
    const colors = theme.themes.value[THEME_NAME]?.colors;
    if (colors) colors.primary = safeColor(color) ?? DEFAULT_PRIMARY;
  };

  return { apply, reset: () => apply(null) };
};
