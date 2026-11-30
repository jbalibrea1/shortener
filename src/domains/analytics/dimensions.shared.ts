/** Breakdown dimensions aggregated per link and day in `link_daily_dims`. */
export const LINK_DIMENSIONS = ['country', 'browser', 'os', 'device', 'referrer'] as const;

export type LinkDimension = (typeof LINK_DIMENSIONS)[number];

/** Stored when a dimension cannot be determined (no geo match, unparsable UA...). */
export const UNKNOWN_DIM_VALUE = 'unknown';

/** Referrer value for clicks without a (valid) Referer header. */
export const DIRECT_REFERRER = 'direct';
