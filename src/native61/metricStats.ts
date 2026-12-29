export function metricStats(values: readonly number[]): { n: number; p95: number | null } {
  let n = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== undefined && Number.isFinite(v) && v >= 0) {
      n++;
    }
  }
  if (n === 0) {
    return { n: 0, p95: null };
  }
  const sorted: number[] = new Array<number>(n);
  let idx = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== undefined && Number.isFinite(v) && v >= 0) {
      sorted[idx] = v;
      idx++;
    }
  }
  sorted.sort((a, b) => a - b);
  const rank = Math.ceil((95 / 100) * n);
  const position = rank < 1 ? 0 : rank - 1;
  const p95 = sorted[position];
  return { n, p95: p95 === undefined ? null : p95 };
}
