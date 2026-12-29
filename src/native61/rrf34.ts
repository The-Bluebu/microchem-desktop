export function rrf34(lists: string[][], weights: number[], k: number = 30): Map<string, number> {
  const result = new Map<string, number>();
  lists.forEach((list, i) => {
    const w = weights[i] ?? 1;
    if (w <= 0) return;
    const seen = new Set<string>();
    list.forEach((id, j) => {
      if (seen.has(id)) return;
      seen.add(id);
      const score = w / (k + 1 + j);
      result.set(id, (result.get(id) ?? 0) + score);
    });
  });
  return result;
}
