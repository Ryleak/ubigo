/**
 * Minimal RFC 4180 CSV reader for Google Sheets exports (quoted fields, embedded
 * commas, quotes and line breaks). Returns rows as header → value records.
 */
export function parseCsv(input: string): Record<string, string>[] {
  const text = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const [header, ...data] = rows;
  if (!header) return [];
  const headers = header.map((h) => h.trim());
  return data
    .filter((r) => r.some((v) => v.trim() !== ''))
    .map((r) => {
      const record: Record<string, string> = {};
      headers.forEach((h, idx) => {
        record[h] = (r[idx] ?? '').trim();
      });
      return record;
    });
}
