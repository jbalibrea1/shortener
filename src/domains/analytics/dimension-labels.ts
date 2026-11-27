import type { LinkDimension } from '@/domains/analytics/dimensions.shared';

// Mirrors UNKNOWN_DIM_VALUE / DIRECT_REFERRER in dimensions.shared.ts (kept as literals here to
// avoid importing server-shared values for two strings; the types pin the dimension names).
const UNKNOWN = 'unknown';
const DIRECT = 'direct';

const regionNames = new Intl.DisplayNames(['es'], { type: 'region' });

const DEVICE_LABELS: Record<string, string> = {
  desktop: 'Escritorio',
  mobile: 'Móvil',
  tablet: 'Tablet',
  tv: 'TV',
  bot: 'Bot',
};

export const DIMENSION_TITLES: Record<LinkDimension, string> = {
  country: 'Países',
  browser: 'Navegadores',
  os: 'Sistemas operativos',
  device: 'Dispositivos',
  referrer: 'Referrers',
};

function countryName(code: string): string {
  try {
    return regionNames.of(code.toUpperCase()) ?? code;
  } catch {
    // Not a valid ISO 3166 code.
    return code;
  }
}

/** Human label for a breakdown value ("ES" → "España", "direct" → "Directo"...). */
export function dimensionLabel(dimension: LinkDimension, value: string): string {
  if (value === UNKNOWN) return 'Desconocido';
  switch (dimension) {
    case 'country':
      return countryName(value);
    case 'referrer':
      return value === DIRECT ? 'Directo / sin referrer' : value;
    case 'device':
      return DEVICE_LABELS[value] ?? value;
    default:
      return value;
  }
}
