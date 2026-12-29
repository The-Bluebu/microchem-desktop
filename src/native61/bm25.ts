export function bm25(
  tf: number,
  df: number,
  N: number,
  len: number,
  avg: number,
  k = 1.2,
  b = 0.75
): number {
  if (![tf, df, N, len, avg].every((n) => Number.isFinite(n) && n >= 0) || N === 0 || avg === 0) return 0;
  const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
  if (!Number.isFinite(idf)||idf < 0) return 0;
  const denom = tf + k * (1 - b + b * len / avg);
  if (denom <= 0) return 0;
  return idf * tf * (k + 1) / denom;
}
