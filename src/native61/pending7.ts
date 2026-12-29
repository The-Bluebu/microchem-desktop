export function pending7(names: readonly string[], bundle: string): string[] {
  const bundleMatch = /^Microchem-([0-9a-f]{24})$/.exec(bundle);
  if (!bundleMatch) return [];
  const id = bundleMatch[1];
  const pendingPattern = new RegExp(`^\\.microchem-pending-${id}-[A-Za-z0-9]{6}$`);
  const result = new Set<string>();
  for (const name of names) {
    if (pendingPattern.test(name)) result.add(name);
  }
  return [...result].sort();
}
