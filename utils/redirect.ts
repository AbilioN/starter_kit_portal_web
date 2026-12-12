/**
 * Where to go after signing in, from a `redirect` query: only a path inside
 * the portal, never another site (`//evil.example`, `https://…`).
 */
export const safeRedirect = (value: unknown, fallback = '/businesses'): string => {
  const path = Array.isArray(value) ? value[0] : value;
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return fallback;
  return path;
};
