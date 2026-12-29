export function latency6(values: number[]): { mean: number; p95: number } {
  if (values.length === 0) throw new Error("values must be non-empty");
  let sum = 0;
  for (const v of values) {
    if (!Number.isFinite(v) || v < 0) throw new Error("values must be finite and non-negative");
    sum += v;
  }
  const sorted = values.slice().sort((a, b) => a - b);
  const rank = Math.ceil(0.95 * sorted.length);
  const p95 = sorted[Math.min(rank - 1, sorted.length - 1)]!;
  return { mean: sum / values.length, p95 };
}
