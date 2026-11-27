const LOCALE = 'es-ES';

const numberFormat = new Intl.NumberFormat(LOCALE);
const compactFormat = new Intl.NumberFormat(LOCALE, { notation: 'compact' });
const percentFormat = new Intl.NumberFormat(LOCALE, {
  style: 'percent',
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});
const dateFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium' });
const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
// Analytics days are UTC calendar days (YYYY-MM-DD): format them in UTC so they never shift.
const dayFormat = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const longDayFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'long', timeZone: 'UTC' });

export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

export function formatCompactNumber(value: number): string {
  return compactFormat.format(value);
}

/** `trend` comes from the API as a percentage with one decimal (12.5 means +12,5 %). */
export function formatTrend(trend: number): string {
  return percentFormat.format(trend / 100);
}

export function formatDate(value: string | Date): string {
  return dateFormat.format(new Date(value));
}

export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

/** Formats a `YYYY-MM-DD` UTC day as e.g. "5 nov". */
export function formatDay(day: string, style: 'short' | 'long' = 'short'): string {
  const date = new Date(`${day}T00:00:00Z`);
  return style === 'short' ? dayFormat.format(date) : longDayFormat.format(date);
}

/** Host of a URL without "www.", or the raw string if it does not parse. */
export function displayHost(url: string): string {
  if (!URL.canParse(url)) return url;
  return new URL(url).hostname.replace(/^www\./, '');
}

/** Short URL without the protocol, for compact display (the full URL is still what is copied). */
export function displayShortUrl(shortUrl: string): string {
  return shortUrl.replace(/^https?:\/\//, '');
}
