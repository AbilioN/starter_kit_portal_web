/*
 * Dates and colours for the screens. Event days are read as the venue
 * writes them (copied from starter_kit_nuxt_admin/utils/events.ts): the date
 * part of the ISO string IS the day, and converting to the browser's zone
 * would move a Saturday to Friday for anyone west of the venue.
 */

const pad = (n: number) => String(n).padStart(2, '0');

const toYmd = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const fromYmd = (ymd: string): Date => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
};

const addDays = (ymd: string, n: number): string => {
  const d = fromYmd(ymd);
  d.setDate(d.getDate() + n);
  return toYmd(d);
};

/** The first and last day of an event. `ends_at` is the midnight after the last day. */
export const eventDays = (startsAt: string, endsAt: string): { first: string; last: string } => {
  const first = startsAt.slice(0, 10);
  const end = endsAt.slice(0, 10);
  const atMidnight = endsAt.slice(11, 19) === '00:00:00';
  const last = atMidnight && end > first ? addDays(end, -1) : end;
  return { first, last };
};

const formatDay = (ymd: string, locale: string): string =>
  fromYmd(ymd).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** A day as written (`YYYY-MM-DD`, a charge's due date), never moved by the reader's zone. */
export const formatYmd = (ymd: string | null | undefined, locale: string): string =>
  (ymd && /^\d{4}-\d{2}-\d{2}$/.test(ymd)
    ? fromYmd(ymd).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    : ymd ?? '');

export const formatEventDates = (startsAt: string, endsAt: string, locale: string): string => {
  if (!startsAt || !endsAt) return '';
  const { first, last } = eventDays(startsAt, endsAt);
  return first === last ? formatDay(first, locale) : `${formatDay(first, locale)} – ${formatDay(last, locale)}`;
};

/**
 * A deadline (the menu's `closes_at`, root docs/30) as the venue reads it:
 * the wall-clock date and time written in the ISO string, whatever the
 * reader's zone, like the event days. A deadline at exactly 00:00 is the
 * end of the day before ("until 13 May"); any other is a date and a time.
 * The year is shown only when it is not the current one. Same rule as the
 * Flutter app.
 */
export const formatDeadline = (iso: string | null | undefined, locale: string, now: Date = new Date()): string => {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(iso);
  if (!m) return formatDateTime(iso, locale);
  const [y, mo, d, h, mi, sec] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? '00'].map(Number) as [number, number, number, number, number, number];
  const midnight = h === 0 && mi === 0 && sec === 0;
  // Built and printed in UTC: the wall-clock parts come out exactly as written, with no zone or DST in between.
  const at = new Date(Date.UTC(y, mo - 1, midnight ? d - 1 : d, h, mi));
  const options: Intl.DateTimeFormatOptions = { timeZone: 'UTC', day: 'numeric', month: 'long' };
  if (at.getUTCFullYear() !== now.getFullYear()) options.year = 'numeric';
  if (!midnight) Object.assign(options, { hour: '2-digit', minute: '2-digit' });
  return at.toLocaleString(locale, options);
};

/** A moment (a hold's expiry, a save) in the reader's own zone. */
export const formatDateTime = (iso: string | null | undefined, locale: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
};

export const formatMoney = (value: string | number | null | undefined, currency: string | null | undefined, locale: string): string => {
  const n = Number(value ?? 0);
  if (!currency) return n.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  try {
    return n.toLocaleString(locale, { style: 'currency', currency });
  } catch {
    return `${n.toFixed(2)} ${currency}`;
  }
};

/** A business's colour, only when it is a plain hex colour: it reaches the theme and inline styles. */
export const safeColor = (value: string | null | undefined): string | null =>
  typeof value === 'string' && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value) ? value : null;

/** An image address, only when it is http(s). */
export const safeImageUrl = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string' || value === '') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
};

/** Initials for a business without a logo. */
export const initials = (name: string | null | undefined): string =>
  (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || '?';
