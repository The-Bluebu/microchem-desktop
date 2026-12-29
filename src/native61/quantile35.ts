export function quantile35(ms: number[], q: number): number {
  const ordered = ms.filter((v) => Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  if (ordered.length === 0) return 0;
  const clamped = Number.isFinite(q) ? Math.min(1, Math.max(0, q)) : q > 0 ? 1 : 0;
  const rank = Math.max(1, Math.ceil(clamped * ordered.length));
  const value = ordered[rank - 1];
  return value === undefined ? 0 : value;
}
