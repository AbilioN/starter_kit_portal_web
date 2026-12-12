import { codeFor, mailbox } from './mailpit';
import { PLATFORM_URL, unique, until } from './env';

type Json = Record<string, any>;

/**
 * The platform's API, for preparing a person the browser then signs in as.
 * A person made here is verified the way the screen does it: the code comes
 * from Mailpit.
 */
export interface Person {
  name: string;
  email: string;
  password: string;
  accessToken: string;
}

const send = async (method: string, path: string, body?: Json, token?: string, headers: Record<string, string> = {}): Promise<any> => {
  const response = await fetch(`${PLATFORM_URL}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`platform ${method} ${path} -> ${response.status}: ${text}`);
  return text ? JSON.parse(text) : null;
};

export const registerVerified = async (name = `Client ${unique()}`): Promise<Person> => {
  const email = `client-${unique()}@example.test`;
  const password = 'correct horse battery';
  const before = await mailbox(email);
  await send('POST', '/v1/auth/register', { name, email, password, locale: 'en' });
  const session = await send('POST', '/v1/auth/verify', { email, code: await codeFor(email, before) });
  return { name, email, password, accessToken: session.access_token };
};

export const inquire = (person: Person, tenant: string, message: string): Promise<{ link: Json }> =>
  send('POST', `/v1/directory/${tenant}/inquiries`, { message }, person.accessToken, { 'Idempotency-Key': `e2e-${unique()}` });

export const links = (person: Person): Promise<Json[]> => send('GET', '/v1/businesses', undefined, person.accessToken);

/** Waits for the CRM's webhook to reach the platform (the outbox is delivered by a queue). */
export const listed = (tenant: string): Promise<Json> =>
  until(`${tenant} to be listed in the platform's directory`, async () => {
    const response = await fetch(`${PLATFORM_URL}/v1/directory/${tenant}`);
    return response.ok ? response.json() : null;
  });

export const becomesClient = (person: Person, tenant: string): Promise<Json> =>
  until(`${person.email} to become a client of ${tenant}`, async () =>
    (await links(person)).find(link => link.tenant === tenant && link.level === 'client'));
