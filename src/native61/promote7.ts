export function promote7<T extends { id: string; score: number }>(
  global: readonly T[],
  scoped: readonly T[],
): T[] {
  const hasPerfectScore = global.some((item) => item.score === 100);

  if (hasPerfectScore) {
    return global.slice();
  }

  const promoted: T[] = [];
  const promotedIds = new Set<string>();

  for (const item of scoped) {
    if (promoted.length >= 2) {
      break;
    }
    if (promotedIds.has(item.id)) {
      continue;
    }
    if (
      Number.isFinite(item.score) &&
      item.score >= 50 &&
      item.score <= 100
    ) {
      promoted.push(item);
      promotedIds.add(item.id);
    }
  }

  const remaining = global.filter((item) => !promotedIds.has(item.id));

  return [...promoted, ...remaining];
}
