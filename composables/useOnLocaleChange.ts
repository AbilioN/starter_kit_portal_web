/**
 * Runs `reload` after the person switches the app's language (root docs/31
 * §6): the business's own words (menu names, furniture labels, event
 * titles) come back from the CRM in the language of `Accept-Language`,
 * which is the app's, so what is on screen is fetched again.
 *
 * Only registers a watcher; it never fetches when called.
 */
export const useOnLocaleChange = (reload: () => unknown) => {
  const { locale } = useI18n();
  watch(locale, (now, before) => {
    if (before !== undefined && now !== before) void reload();
  });
};
