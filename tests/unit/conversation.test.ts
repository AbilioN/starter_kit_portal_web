import { describe, expect, it } from 'vitest';
import { mergeMessages, normaliseMessages } from '../../utils/conversation';
import type { ConversationMessage } from '../../types/conversation';

const message = (id: string, sentAt: string, extra: Partial<ConversationMessage> = {}): ConversationMessage => ({
  id, body: id, mine: true, author_name: null, sent_at: sentAt, read_at: null, ...extra,
});

describe('mergeMessages', () => {
  it('keeps the thread in time order, with ids settling a tie', () => {
    const merged = mergeMessages(
      [message('01b', '2026-12-15T10:00:00+00:00'), message('03', '2026-12-15T10:05:00+00:00')],
      [message('01a', '2026-12-15T10:00:00+00:00'), message('02', '2026-12-15T10:01:00+00:00')],
    );
    expect(merged.map(m => m.id)).toEqual(['01a', '01b', '02', '03']);
  });

  it('replaces a message with its newer copy instead of repeating it', () => {
    const merged = mergeMessages(
      [message('a', '2026-12-15T10:00:00+00:00')],
      [message('a', '2026-12-15T10:00:00+00:00', { read_at: '2026-12-15T10:02:00+00:00' })],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].read_at).toBe('2026-12-15T10:02:00+00:00');
  });
});

describe('normaliseMessages', () => {
  it('keeps only rows with an id, and fills what is missing', () => {
    expect(normaliseMessages([{ id: 'x', body: 'Hi', mine: false, author_name: 'Ana' }, { body: 'no id' }, null, 'text'])).toEqual([
      { id: 'x', body: 'Hi', mine: false, author_name: 'Ana', sent_at: null, read_at: null },
    ]);
    expect(normaliseMessages(undefined)).toEqual([]);
  });
});
