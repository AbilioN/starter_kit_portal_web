import { describe, expect, it } from 'vitest';
import { formatDeadline } from '~/utils/format';

const now = new Date(2027, 0, 15);

describe('formatDeadline (the venue\'s wall-clock time)', () => {
  it('reads a deadline at 00:00 as the end of the day before', () => {
    expect(formatDeadline('2027-05-14T00:00:00+01:00', 'en-GB', now)).toBe('13 May');
    expect(formatDeadline('2027-03-01T00:00:00-03:00', 'en-GB', now)).toBe('28 February');
    expect(formatDeadline('2028-01-01T00:00:00+00:00', 'en-GB', now)).toBe('31 December');
  });

  it('shows any other deadline with its time, as written, whatever the offset', () => {
    expect(formatDeadline('2027-05-14T18:30:00+09:00', 'en-GB', now)).toBe('14 May at 18:30');
    expect(formatDeadline('2027-05-14T18:30:00-07:00', 'en-GB', now)).toBe('14 May at 18:30');
    // 02:30 on the day Europe moves its clocks forward still reads 02:30.
    expect(formatDeadline('2027-03-28T02:30:00+01:00', 'en-GB', now)).toBe('28 March at 02:30');
  });

  it('adds the year only when it is not the current one', () => {
    expect(formatDeadline('2028-06-10T12:00:00+01:00', 'en-GB', now)).toBe('10 June 2028 at 12:00');
  });

  it('follows the locale, and is empty without a deadline', () => {
    expect(formatDeadline('2027-05-14T00:00:00+01:00', 'pt-PT', now)).toBe('13 de maio');
    expect(formatDeadline(null, 'en', now)).toBe('');
  });
});
