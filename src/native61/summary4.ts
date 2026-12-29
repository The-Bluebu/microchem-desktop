export function summary4(
  rows: readonly { kind: string; facts: string[]; sources: string[]; aliases: string[] }[],
): Record<string, { total: number; thin: number; located: number }> {
  const result: Record<string, { total: number; thin: number; located: number }> = Object.create(null);
  for (const row of rows) {
    const key = row.kind;
    const entry = (result[key] ??= { total: 0, thin: 0, located: 0 });
    entry.total += 1;
    const hasText = (list: readonly string[]): boolean =>
      list.some((value) => value.trim().length > 0);
    if (!hasText(row.facts) && !hasText(row.aliases)) entry.thin += 1;
    if (hasText(row.sources)) entry.located += 1;
  }
  return result;
}
