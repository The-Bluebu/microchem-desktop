export function metrics34(rows: { expected: string[]; got: string[] }[]): { n: number; first: number; five: number; precision: number } {
  let n = 0;
  let first = 0;
  let five = 0;
  let precisionSum = 0;
  for (const row of rows) {
    const expected = Array.from(new Set(row.expected));
    if (expected.length === 0) continue;
    n++;
    const top = row.got.slice(0, 5);
    const relevant = new Set(expected);
    const seen = new Set<string>();
    let relevantInTop = 0;
    for (const g of top) {
      if (relevant.has(g) && !seen.has(g)) {
        seen.add(g);
        relevantInTop++;
      }
    }
    precisionSum += relevantInTop / 5;
    const firstGot = row.got[0];
    if (firstGot !== undefined && relevant.has(firstGot)) first++;
    if (seen.size > 0) five++;
  }
  return {
    n,
    first,
    five,
    precision: n === 0 ? 0 : precisionSum / n,
  };
}
