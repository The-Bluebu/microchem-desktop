export function depth5(groups: string[][]): number {
  const seen = new Set<string>();
  let count = 0;
  for (const group of groups) {
    let fresh = false;
    for (const raw of group) {
      const term = raw.trim();
      if (term === "") continue;
      if (!seen.has(term)) {
        fresh = true;
        break;
      }
    }
    if (fresh) count++;
    for (const raw of group) {
      const term = raw.trim();
      if (term !== "") seen.add(term);
    }
  }
  return count;
}
