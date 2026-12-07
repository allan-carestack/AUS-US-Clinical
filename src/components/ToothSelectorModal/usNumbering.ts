// US (Universal) tooth numbering, for the US tooth selector. Teeth are still stored as FDI ids ("14", "55", "S14");
// only what the selector shows and accepts as typed input changes.
//   permanent 1–32 (upper right → upper left, then lower left → lower right), primary A–T,
//   supernumerary: permanent +50 (51–82), primary with an S after the letter (AS–TS).
const LETTERS = 'ABCDEFGHIJKLMNOPQRST';

/** Number (permanent) or letter (primary) of an FDI tooth, e.g. 14 → "7", 55 → "A". Null when it isn't a tooth. */
function base(fdi: string): { permanent: boolean; n: number } | null {
  const q = Math.floor(Number(fdi) / 10), p = Number(fdi) % 10;
  if (!Number.isInteger(Number(fdi)) || q < 1 || q > 8 || p < 1 || p > 8) return null;
  if (q <= 4) return { permanent: true, n: [9 - p, 8 + p, 25 - p, 24 + p][q - 1] };
  if (p > 5) return null;
  return { permanent: false, n: [5 - p, 4 + p, 15 - p, 14 + p][q - 5] };
}

/** What the US selector calls an FDI id ("14" → "7", "55" → "A", "S14" → "57", "S55" → "AS"); unknown ids come back unchanged. */
export function usLabel(id: string): string {
  const sup = id.startsWith('S');
  const b = base(sup ? id.slice(1) : id);
  if (!b) return id;
  return b.permanent ? String(b.n + (sup ? 50 : 0)) : LETTERS[b.n] + (sup ? 'S' : '');
}

/** The FDI id a typed US number stands for ("7" → "14", "57" with `sup` → "14"), or '' when there is none. */
export function usToFdi(typed: string, sup: boolean): string {
  if (!/^[1-9]\d?$/.test(typed)) return '';
  const n = Number(typed) - (sup ? 50 : 0);
  if (n < 1 || n > 32) return '';
  const q = Math.ceil(n / 8); // 1–4 in the order 1, 2, then lower left (3), lower right (4)
  const i = n - (q - 1) * 8; // 1–8 within the run
  const [quadrant, p] = [[1, 9 - i], [2, i], [3, 9 - i], [4, i]][q - 1];
  return `${quadrant}${p}`;
}
