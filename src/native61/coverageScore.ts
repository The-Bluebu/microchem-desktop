export function coverageScore(query: readonly string[], fields: readonly string[], df: ReadonlyMap<string, number>, size: number): number {
  const distinct = Array.from(new Set(query)).filter(t => t.length > 0);
  if (distinct.length === 0) return 0;

  const clamp = (x: number) => Math.max(0, Math.min(size, x));
  const weights = distinct.map(t => {
    const docFreq = clamp(df.get(t) ?? 0);
    return 1 + Math.log((size + 1) / (docFreq + 1));
  });

  const total = weights.reduce((a, b) => a + b, 0);
  if (total === 0) return 0;

  let matched = 0;
  for (let i = 0; i < distinct.length; i++) {
    const term = distinct[i]!;
    const found = fields.some(f => f.includes(term));
    if (found) matched += weights[i]!;
  }

  return matched / total;
}
