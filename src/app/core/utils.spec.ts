import { buildCsv, csvCell } from './utils';

describe('CSV export escaping', () => {
  it('neutralizes spreadsheet formula-leading cells', () => {
    expect(csvCell('=HYPERLINK("https://evil.test")')).toBe(`"'=HYPERLINK(""https://evil.test"")"`);
    expect(csvCell('+1+1')).toBe("'+1+1");
    expect(csvCell('-2+2')).toBe("'-2+2");
    expect(csvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(csvCell('\t=1+1')).toBe("'\t=1+1");
    expect(csvCell('\r=1+1')).toBe("\"'\r=1+1\"");
  });

  it('preserves ordinary numbers and text', () => {
    expect(csvCell(42)).toBe('42');
    expect(csvCell(-42.5)).toBe('-42.5');
    expect(csvCell('+42')).toBe('+42');
    expect(csvCell('example.com')).toBe('example.com');
    expect(csvCell(null)).toBe('');
  });

  it('quotes commas, quotes and newlines without changing content', () => {
    expect(csvCell('Lovelace, Ada')).toBe('"Lovelace, Ada"');
    expect(csvCell('He said "hello"')).toBe('"He said ""hello"""');
    expect(csvCell('line one\nline two')).toBe('"line one\nline two"');
  });

  it('preserves Arabic and other Unicode text', () => {
    expect(csvCell('مثال.السعودية')).toBe('مثال.السعودية');
    expect(csvCell('domaine-éxample.fr')).toBe('domaine-éxample.fr');
  });

  it('builds a complete CSV with headers and escaped values', () => {
    const csv = buildCsv([
      { domain: '=1+1', registrar: 'Example, Inc.', notes: 'safe' },
      { domain: 'example.com', registrar: 'مثال', notes: 'line\nbreak' },
    ]);

    expect(csv).toBe(
      [
        'domain,registrar,notes',
        "'=1+1,\"Example, Inc.\",safe",
        'example.com,مثال,"line\nbreak"',
      ].join('\r\n'),
    );
  });
});
