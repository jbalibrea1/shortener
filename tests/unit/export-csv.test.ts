import { describe, expect, test } from 'bun:test';
import { buildAnalyticsCsv, escapeCsvCell } from '@/domains/analytics/export-csv';

describe('escapeCsvCell', () => {
  test('leaves plain numbers and text untouched', () => {
    expect(escapeCsvCell(42)).toBe('42');
    expect(escapeCsvCell('2026-12-18')).toBe('2026-12-18');
  });

  test('neutralizes formula prefixes to prevent CSV injection', () => {
    expect(escapeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('-1')).toBe("'-1");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  test('quotes values containing commas, quotes or newlines', () => {
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('a"b')).toBe('"a""b"');
  });
});

describe('buildAnalyticsCsv', () => {
  test('builds UTF-8 BOM CSV with header and daily rows', () => {
    const csv = buildAnalyticsCsv({
      series: [
        { day: '2026-12-17', clicks: 10, uniqueVisitors: 7 },
        { day: '2026-12-18', clicks: 3, uniqueVisitors: 2 },
      ],
    });
    expect(csv).toBe('\uFEFFfecha,clics,visitantes_unicos\n2026-12-17,10,7\n2026-12-18,3,2\n');
  });
});
