/**
 * The one place a JSON request is sent and its answer read, for both
 * services the portal talks to. Pure TypeScript with `fetch` passed in, so
 * the token logic built on top can be tested without a browser or Nuxt.
 *
 * Both services refuse with `{ message, code }` (root docs/29 §3.1); the CRM
 * adds `data` to a 409 (who saved in between, which guests lose a seat) and
 * `errors` to a 422 (Laravel's per-field map). All of it is kept.
 */

export type FetchFn = typeof fetch;

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export class ApiError extends Error {
  constructor(
    message: string,
    /** 0 when the request never got an answer (offline, timeout). */
    public readonly status: number,
    /** A machine-readable reason: `email_not_verified`, `unseat_required`, … */
    public readonly code: string | null = null,
    /** A 422's field map: field -> messages. */
    public readonly errors: Record<string, string[]> = {},
    /** A refusal's `data`, when it carries one. */
    public readonly data: unknown = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }
}

export interface SendOptions {
  method: HttpMethod;
  url: string;
  body?: unknown;
  token?: string | null;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 20_000;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

/** Sends one request and returns its parsed JSON; a 204 or an empty body is `undefined`. */
export async function sendJson<T>(fetchFn: FetchFn, options: SendOptions): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await send(fetchFn, options, headers, options.body !== undefined ? JSON.stringify(options.body) : undefined);

  const text = response.status === 204 ? '' : await response.text();
  const body = parseJson(text);
  if (!response.ok) throw refusal(response.status, body);
  return body as T;
}

/**
 * Sends a GET for a file (a proposal's PDF, root docs/32 §5.2) and returns
 * its bytes. A refusal is read as JSON, like any other, so it carries the
 * same `code`.
 */
export async function sendForBlob(fetchFn: FetchFn, options: Omit<SendOptions, 'method' | 'body'> & { accept?: string }): Promise<Blob> {
  const headers: Record<string, string> = { Accept: `${options.accept ?? 'application/octet-stream'}, application/json`, ...options.headers };
  const response = await send(fetchFn, { ...options, method: 'GET' }, headers, undefined);
  if (!response.ok) throw refusal(response.status, parseJson(await response.text()));
  return response.blob();
}

async function send(fetchFn: FetchFn, options: SendOptions, headers: Record<string, string>, body: string | undefined): Promise<Response> {
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    return await fetchFn(options.url, { method: options.method, headers, body, signal: controller.signal });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === 'AbortError';
    throw new ApiError(timedOut ? 'Request timed out.' : 'Network error.', 0, timedOut ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
}

const parseJson = (text: string): unknown => {
  if (text === '') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const refusal = (status: number, body: unknown): ApiError => {
  const record = asRecord(body) ?? {};
  const code = typeof record.code === 'string' ? record.code : typeof record.error === 'string' ? record.error : null;
  const message = typeof record.message === 'string' && record.message !== '' ? record.message : `HTTP ${status}`;
  const errors = (asRecord(record.errors) ?? {}) as Record<string, string[]>;
  return new ApiError(message, status, code, errors, record.data ?? null);
};

/**
 * The CRM wraps answers as `{ success, data }` (root CLAUDE.md); the
 * platform answers bare. A reader takes `data` out of the CRM's envelope and
 * leaves anything else as it came.
 */
export function unwrapEnvelope<T>(body: unknown): T {
  const record = asRecord(body);
  if (record && 'data' in record) {
    const keys = Object.keys(record);
    if ('success' in record || keys.length === 1) return record.data as T;
  }
  return body as T;
}

/**
 * Appends `?tenant=<subdomain>` to a CRM URL whose host carries no tenant
 * subdomain — how a local CRM finds the tenant (docs/29 §2). Never twice,
 * and never when the host already names the tenant.
 */
export function withTenantQuery(url: string, tenant: string, enabled: boolean): string {
  if (!enabled || !tenant) return url;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (parsed.hostname.startsWith(`${tenant}.`) || parsed.searchParams.has('tenant')) return url;
  parsed.searchParams.set('tenant', tenant);
  return parsed.toString();
}
