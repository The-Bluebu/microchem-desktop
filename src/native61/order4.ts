export function order4<T>(rows: readonly T[], i: number, delta: 1 | -1): T[] {
  const out = rows.slice();
  const j = i + delta;
  if (Number.isInteger(i) && Number.isInteger(j) && i >= 0 && j >= 0 && i < rows.length && j < rows.length) {
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}
