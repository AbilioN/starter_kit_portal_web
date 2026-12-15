/** The conversation with a business (root docs/36 §5). */

export interface ConversationMessage {
  id: string;
  body: string;
  /** True for the person's own messages. */
  mine: boolean;
  /** The staff member's name on the business's messages; null on the person's. */
  author_name: string | null;
  sent_at: string | null;
  /** When the other side read it. */
  read_at: string | null;
}

export interface ConversationPage {
  data: ConversationMessage[];
  has_more: boolean;
  /** The business's messages the person has not read. */
  unread: number;
}

/** How to listen: the business's Pusher app and the person's own channel, or nothing (refresh on a timer). */
export type RealtimeConfig =
  | { driver: 'pusher'; key: string; cluster: string | null; channel: string; event: string }
  | { driver: null };

/** What the Pusher event says: only that something changed. */
export interface ConversationSignal {
  contact_id: string;
  message_id: string | null;
  reason: 'message' | 'read';
}
