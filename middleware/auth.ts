/** Screens that need a session send a signed-out person to sign in, and back afterwards. */
export default defineNuxtRouteMiddleware((to) => {
  const { $services } = useNuxtApp();
  if ($services.session.hasSession()) return;
  return navigateTo({ path: '/auth/sign-in', query: { redirect: to.fullPath } });
});
