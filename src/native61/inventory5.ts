export function inventory5(
  keys: readonly string[],
  direct: readonly string[],
  savable: (id: string) => boolean,
): { id: string; mode: string }[] {
  const directSet = new Set(direct);
  const seen = new Set<string>();
  const out: { id: string; mode: string }[] = [];

  for (const id of keys) {
    if (seen.has(id)) continue;
    seen.add(id);

    const mode = savable(id) && directSet.has(id)
      ? "direct"
      : savable(id)
        ? "guided"
        : "open";

    out.push({ id, mode });
  }

  return out;
}
