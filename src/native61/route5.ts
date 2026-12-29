export function route5(ids: readonly string[], labels: Record<string, string>): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    if (!Object.prototype.hasOwnProperty.call(labels, id)) continue;
    const title = labels[id];
    if (typeof title !== "string" || title.trim() === "") continue;
    parts.push(`${id}=${title}`);
  }
  return parts.length === 0 ? "" : `${parts.join("|")}`;
}
