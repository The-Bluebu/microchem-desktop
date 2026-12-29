export function links5(
  rows: readonly { id: string; concepts: string[] }[],
): Map<string, string[]> {
  const index = new Map<string, string[]>();

  for (const row of rows) {
    for (const concept of row.concepts) {
      const key = concept.trim();
      if (key === "") continue;
      let ids = index.get(key);
      if (ids === undefined) {
        ids = [];
        index.set(key, ids);
      }
      if (!ids.includes(row.id)) ids.push(row.id);
    }
  }

  const result = new Map<string, string[]>();
  for (const [key, ids] of index) {
    if (ids.length > 1) result.set(key, ids);
  }
  return result;
}
