import type { AnalyticsSummary } from '@/domains/analytics/analytics.queries';

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** Escapes a CSV cell and neutralizes spreadsheet formula prefixes. */
export function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const safe = FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) return `"${safe.replaceAll('"', '""')}"`;
  return safe;
}

export function buildAnalyticsCsv(data: Pick<AnalyticsSummary, 'series'>): string {
  const header = 'fecha,clics,visitantes_unicos';
  const rows = data.series.map(
    (point) =>
      `${escapeCsvCell(point.day)},${escapeCsvCell(point.clicks)},${escapeCsvCell(point.uniqueVisitors)}`,
  );
  return `\uFEFF${[header, ...rows].join('\n')}\n`;
}

export function downloadAnalyticsCsv(
  data: Pick<AnalyticsSummary, 'series'>,
  filename: string,
): void {
  const csv = buildAnalyticsCsv(data);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
