export function score36(rows: readonly {ranked:string[],expected:string[]}[]):number[] {
  return [1, 5, 10, 20].map(k =>
    rows.filter(row => row.ranked.slice(0, k).some(id => row.expected.includes(id))).length
  );
}
