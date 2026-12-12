import { MAILPIT_URL, until } from './env';

/**
 * Reads the codes the platform e-mails (verification, password reset) from
 * Mailpit. Text bodies use CRLF line endings, so the code is matched as a
 * line of six digits followed by any whitespace.
 */
interface Summary { ID: string; Created: string; To: { Address: string }[] }

const json = async <T>(path: string): Promise<T> => {
  const response = await fetch(`${MAILPIT_URL}${path}`);
  if (!response.ok) throw new Error(`Mailpit ${path} -> ${response.status}`);
  return response.json() as Promise<T>;
};

/** The first match of `pattern` in the newest e-mail to `address` (sent after `since`) that has one. */
export const findInMail = (what: string, address: string, pattern: RegExp, since = new Date(0), timeoutMs = 30_000): Promise<string> =>
  until(`${what} e-mailed to ${address}`, async () => {
    const { messages } = await json<{ messages: Summary[] }>('/api/v1/messages?limit=50');
    const mine = messages
      .filter(m => m.To.some(to => to.Address.toLowerCase() === address.toLowerCase()))
      .filter(m => new Date(m.Created) >= since)
      .sort((a, b) => b.Created.localeCompare(a.Created));
    for (const summary of mine) {
      const message = await json<{ Text: string }>(`/api/v1/message/${summary.ID}`);
      const found = pattern.exec(message.Text)?.[1];
      if (found) return found;
    }
    return null;
  }, timeoutMs);

/** The newest six-digit code sent to `address` after `since`. */
export const codeFor = (address: string, since = new Date(0)): Promise<string> =>
  findInMail('a code', address, /^(\d{6})\s*$/m, since);

/** The token of the newest invitation link sent to `address`. */
export const invitationFor = (address: string, since = new Date(0)): Promise<string> =>
  findInMail('an invitation', address, /\/invite\/([A-Za-z0-9_-]{20,100})/, since, 90_000);
