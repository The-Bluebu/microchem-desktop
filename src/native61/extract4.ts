export function extract4(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (raw: string) => {
    const value = raw.trim();
    if (value.length < 3 || value.length > 120) return;
    if (value.includes("{") || value.includes("}")) return;
    if (seen.has(value)) return;
    seen.add(value);
    out.push(value);
  };

  const pattern = /<p(?:\s[^>]*)?>([^<]*?)<\/p>|aria-label="([^"]*)"/g;
  for (const match of text.matchAll(pattern)) {
    if (match[1] !== undefined) add(match[1]);
    else if (match[2] !== undefined) add(match[2]);
  }

  return out;
}
