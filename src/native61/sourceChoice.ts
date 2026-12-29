export function parseSelection(text: string, options: readonly string[]): string[] | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    const keys = Object.keys(record);
    if (keys.length !== 1 || keys[0] !== "ids") return null;
    const idsValue = record.ids;
    if (!Array.isArray(idsValue)) return null;
    if (idsValue.length < 1 || idsValue.length > 2) return null;
    const ids: string[] = [];
    for (const id of idsValue) {
      if (typeof id !== "string") return null;
      if (id.length === 0) return null;
      if (id.includes("\u0000")) return null;
      if (id === "__proto__" || id === "prototype" || id === "constructor") return null;
      if (id.includes("__")) return null;
      if (!options.includes(id)) return null;
      if (ids.includes(id)) return null;
      ids.push(id);
    }
    return ids;
  } catch {
    return null;
  }
}
