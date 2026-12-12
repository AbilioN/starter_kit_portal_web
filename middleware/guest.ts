import { safeRedirect } from '~/utils/redirect';

/** Signing in or creating an account while signed in goes where the person was headed. */
export default defineNuxtRouteMiddleware((to) => {
  const { $services } = useNuxtApp();
  if (!$services.session.hasSession()) return;
  return navigateTo(safeRedirect(to.query.redirect));
});
