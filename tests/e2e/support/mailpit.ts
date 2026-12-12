import { MAILPIT_URL, until } from './env';

/**
 * Reads the codes the platform e-mails (verification, password reset) from
 * Mailpit. Text bodies use CRLF line endings, so the code is matched as a
 * line of six digits followed by any whitespace.
 *
 * "Sent after an action" is told by the messages that were already there
 * before it (`mailbox`), never by comparing timestamps: the test runner,
 * the platform and Mailpit each read the clock, and this machine's clock
 * steps backwards by a second or two every half a minute (WSL2 syncing it),
 * so a reset code can be stamped earlier than the moment the test asked
 * for it and be skipped as old.
 */
interface Summary { ID: string; Created: string; To: { Address: string }[] }

const json = async <T>(path: string): Promise<T> => {
  const response = await fetch(`${MAILPIT_URL}${path}`);
  if (!response.ok) throw new Error(`Mailpit ${path} -> ${response.status}`);
  return response.json() as Promise<T>;
};

/** Every message to `address`, newest first. */
const messagesTo = async (address: string): Promise<Summary[]> => {
  const { messages } = await json<{ messages: Summary[] }>(`/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}&limit=50`);
  return messages
    .filter(m => m.To.some(to => to.Address.toLowerCase() === address.toLowerCase()))
    .sort((a, b) => b.Created.localeCompare(a.Created));
};

/** The ids of the messages `address` has already received: take it before the action that sends the one to read. */
export const mailbox = async (address: string): Promise<Set<string>> =>
  new Set((await messagesTo(address)).map(m => m.ID));

/** The first match of `pattern` in the newest e-mail to `address` that is not in `before` and has one. */
export const findInMail = (what: string, address: string, pattern: RegExp, before = new Set<string>(), timeoutMs = 30_000): Promise<string> =>
  until(`${what} e-mailed to ${address}`, async () => {
    for (const summary of (await messagesTo(address)).filter(m => !before.has(m.ID))) {
      const message = await json<{ Text: string }>(`/api/v1/message/${summary.ID}`);
      const found = pattern.exec(message.Text)?.[1];
      if (found) return found;
    }
    return null;
  }, timeoutMs);

/** The newest six-digit code sent to `address` since `before` was taken. */
export const codeFor = (address: string, before = new Set<string>()): Promise<string> =>
  findInMail('a code', address, /^(\d{6})\s*$/m, before);

/** The token of the newest invitation link sent to `address` since `before` was taken. */
export const invitationFor = (address: string, before = new Set<string>()): Promise<string> =>
  findInMail('an invitation', address, /\/invite\/([A-Za-z0-9_-]{20,100})/, before, 90_000);
