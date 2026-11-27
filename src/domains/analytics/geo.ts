import { lookup } from 'geoip-lite';

export interface GeoInfo {
  /** ISO 3166-1 alpha-2 */
  country: string | null;
  city: string | null;
}

/**
 * Offline geo-IP (bundled MaxMind GeoLite data, loaded in memory on first import, so only the
 * worker imports this). Never calls an external service.
 */
export function lookupGeo(ip: string | null): GeoInfo {
  if (!ip) return { country: null, city: null };
  const result = lookup(ip);
  return { country: result?.country || null, city: result?.city || null };
}
