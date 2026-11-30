import { lookup } from 'geoip-lite';

export interface GeoInfo {
  /** ISO 3166-1 alpha-2 */
  country: string | null;
  city: string | null;
}

// Offline GeoLite data, loaded in memory on first import: only the worker imports this.
export function lookupGeo(ip: string | null): GeoInfo {
  if (!ip) return { country: null, city: null };
  const result = lookup(ip);
  return { country: result?.country || null, city: result?.city || null };
}
