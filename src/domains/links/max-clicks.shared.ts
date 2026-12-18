import { MAX_CLICKS_LIMIT } from '@/domains/links/links.schema';

/** Form text -> limit: null when empty, undefined when it is not a valid whole number. */
export function parseMaxClicksInput(raw: string): number | null | undefined {
  const text = raw.trim();
  if (text === '') return null;
  if (!/^\d+$/.test(text)) return undefined;
  const value = Number(text);
  return value >= 1 && value <= MAX_CLICKS_LIMIT ? value : undefined;
}
