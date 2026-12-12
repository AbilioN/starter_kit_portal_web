/**
 * Where the suite points, and who it prepares data as.
 *
 * scripts/e2e.sh sets the URLs. The CRM owner is created by the backend's
 * `php artisan e2e:reset-tenant` (ResetE2eTenantCommand), the same one the
 * admin panel's suite uses (starter_kit_nuxt_admin/tests/e2e/support/env.ts).
 */
export const TENANT = process.env.E2E_TENANT ?? 'e2e';

export const CRM_URL = process.env.E2E_CRM_URL ?? 'http://localhost:8006';
export const PLATFORM_URL = process.env.E2E_PLATFORM_URL ?? 'http://localhost:8010';
export const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025';

export const OWNER = { email: 'owner@e2e.test', password: 'password123' };

/** The CRM resolves the tenant from ?tenant= on plain localhost. */
export const withTenant = (path: string): string =>
  `${path}${path.includes('?') ? '&' : '?'}tenant=${encodeURIComponent(TENANT)}`;

/** A suffix that keeps names and addresses unique within one run. */
export const unique = (): string => `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** Waits until `probe` answers something truthy, or fails saying what it waited for. */
export const until = async <T>(what: string, probe: () => Promise<T | null | undefined | false>, timeoutMs = 90_000): Promise<T> => {
  const deadline = Date.now() + timeoutMs;
  let last: unknown = null;
  while (Date.now() < deadline) {
    try {
      const value = await probe();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error(`timed out waiting for ${what}${last ? `: ${String(last)}` : ''}`);
};
