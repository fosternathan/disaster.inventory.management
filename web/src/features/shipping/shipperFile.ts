export interface ShipperLine { caseNumber: string; trackingNumber: string; itemNumber: string; serialNumber: string; description: string }

const COLUMNS: (keyof ShipperLine)[] = ['caseNumber', 'trackingNumber', 'itemNumber', 'serialNumber', 'description'];

/** Splits CSV text into rows of cells, honoring quoted cells with commas, quotes and line breaks. */
function cells(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows[rows.length - 1].push(cell); cell = ''; }
    else if (c === '\n') { rows[rows.length - 1].push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows[rows.length - 1].push(cell);
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

/** Reads a shipper file by its header names, in any order. Throws with a message when a needed column is missing. */
export function readShipperFile(text: string): ShipperLine[] {
  const [header, ...rows] = cells(text.replace(/^\uFEFF/, ''));
  const names = (header ?? []).map((h) => h.replace(/\s/g, '').toLowerCase());
  const at = Object.fromEntries(COLUMNS.map((c) => [c, names.indexOf(c.toLowerCase())]));
  if (at.caseNumber < 0 || at.description < 0) throw new Error('The first line must name the columns, including CaseNumber and Description.');
  return rows.map((r) => Object.fromEntries(COLUMNS.map((c) => [c, at[c] < 0 ? '' : (r[at[c]] ?? '').trim()])) as unknown as ShipperLine);
}
