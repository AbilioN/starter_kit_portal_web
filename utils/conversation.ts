import type { ConversationMessage } from '~/types/conversation';

/** The longest message either side may send (root docs/36 §3.8). */
export const MESSAGE_MAX = 2000;

/** How often the screen reads the thread again when there is no real time. */
export const POLL_MS = 30_000;

/** Oldest first; ids are time-ordered, so they settle a tie within a second. */
export const byTime = (a: ConversationMessage, b: ConversationMessage): number =>
  (a.sent_at ?? '').localeCompare(b.sent_at ?? '') || a.id.localeCompare(b.id);

/**
 * The thread with `incoming` folded in: a message already there is replaced
 * by its newer copy (a read tick), a new one takes its place in time.
 */
export const mergeMessages = (current: ConversationMessage[], incoming: ConversationMessage[]): ConversationMessage[] => {
  const byId = new Map(current.map(m => [m.id, m]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(byTime);
};

/** A server answer as rows, whatever arrived. */
export const normaliseMessages = (raw: unknown): ConversationMessage[] =>
  (Array.isArray(raw) ? raw : [])
    .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object' && typeof (m as { id?: unknown }).id === 'string')
    .map(m => ({
      id: String(m.id),
      body: typeof m.body === 'string' ? m.body : '',
      mine: m.mine === true,
      author_name: typeof m.author_name === 'string' ? m.author_name : null,
      sent_at: typeof m.sent_at === 'string' ? m.sent_at : null,
      read_at: typeof m.read_at === 'string' ? m.read_at : null,
    }));
