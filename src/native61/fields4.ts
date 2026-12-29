export function fields4(keys: string[], labels: Record<string, string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(labels, key)) continue;
    const raw = labels[key];
    if (typeof raw !== "string") continue;
    const label = raw.trim();
    if (label === "" || seen.has(label)) continue;
    seen.add(label);
    out.push(label);
  }
  return out;
}
