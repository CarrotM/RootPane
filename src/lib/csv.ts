export type CsvDialect = { delimiter: string; quote: string; hasHeader: boolean };

const CANDIDATES = [',', ';', '\t', '|'];

export function detectDelimiter(sample: string): string {
  const lines = String(sample || '').split(/\r?\n/).filter(Boolean).slice(0, 12);
  if (!lines.length) return ',';
  const scores: Record<string, number> = {};
  for (const d of CANDIDATES) {
    const counts = lines.map((l) => {
      let n = 0;
      let inQ = false;
      for (let i = 0; i < l.length; i++) {
        const c = l[i];
        if (c === '"') inQ = !inQ;
        else if (c === d && !inQ) n++;
      }
      return n;
    });
    const nonZero = counts.filter((c) => c > 0);
    if (!nonZero.length) { scores[d] = 0; continue; }
    const avg = nonZero.reduce((a, b) => a + b, 0) / nonZero.length;
    const variance = nonZero.reduce((a, b) => a + Math.abs(b - avg), 0) / nonZero.length;
    scores[d] = avg - variance * 0.5;
  }
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] > 0 ? best[0] : ',';
}

/**
 * Parse CSV/TSV text. Returns rows and the unparsed remainder (incomplete last record).
 * Handles quoted fields with embedded delimiters, quotes and newlines.
 */
export function parseCsv(text: string, delimiter = ',', quote = '"'): { rows: string[][]; rest: string } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const n = text.length;
  let recordStart = 0;
  let lastCompleteEnd = 0;

  while (i < n) {
    const c = text[i];
    if (inQuotes) {
      if (c === quote) {
        if (text[i + 1] === quote) { field += quote; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === quote && field === '') { inQuotes = true; i++; continue; }
    if (c === delimiter) { row.push(field); field = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
      lastCompleteEnd = i;
      recordStart = i;
      continue;
    }
    field += c;
    i++;
  }
  if (inQuotes) {
    // incomplete quoted record — return everything from its start as remainder
    return { rows, rest: text.slice(recordStart) };
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return { rows, rest: '' };
}

export function toCsv(rows: string[][], delimiter = ',', quote = '"'): string {
  return rows
    .map((r) =>
      r
        .map((cell) => {
          const s = cell == null ? '' : String(cell);
          if (s.includes(delimiter) || s.includes(quote) || /[\r\n]/.test(s)) {
            return quote + s.replaceAll(quote, quote + quote) + quote;
          }
          return s;
        })
        .join(delimiter)
    )
    .join('\r\n');
}

export function delimiterName(d: string): string {
  if (d === '\t') return 'табуляция';
  if (d === ';') return 'точка с запятой';
  if (d === '|') return 'вертикальная черта';
  return 'запятая';
}
