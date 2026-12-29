export function labels6(source: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const attr = /\blabel\s*=\s*"([^"{}\\]+)"/g;
  const prop = /\blabel\s*:\s*(?:"([^"{}\\]+)"|'([^'{}\\]+)')/g;
  const chinese = /[\u4e00-\u9fff]/;
  const push = (value: string): void => {
    const text = value.trim();
    if (!text || text.length > 70 || !chinese.test(text) || seen.has(text)) return;
    seen.add(text);
    out.push(text);
  };
  const matches: Array<{ index: number; value: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = attr.exec(source)) !== null) {
    matches.push({ index: match.index, value: match[1]! });
  }
  while ((match = prop.exec(source)) !== null) {
    matches.push({ index: match.index, value: match[1] ?? match[2] ?? "" });
  }
  matches.sort((a, b) => a.index - b.index);
  for (const item of matches) push(item.value);
  return out;
}
