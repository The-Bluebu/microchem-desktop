export function source7(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (s: string): void => {
    const v = s.trim();
    if (v.length < 10 || v.length > 160) return;
    if (!/[\u4e00-\u9fff]/.test(v)) return;
    if (!/[。；，]/.test(v)) return;
    if (/[<>{}]|https?:|www\.|\/\//i.test(v)) return;
    if (seen.has(v)) return;
    seen.add(v);
    out.push(v);
  };

  const clean = (raw: string): string =>
    raw
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")

  const unescape = (s: string): string =>
    s
      .replace(/\\n/g, "")
      .replace(/\\t/g, " ")
      .replace(/\\r/g, "")
      .replace(/\\["']/g, (m) => m[1]!)
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) =>
        String.fromCharCode(parseInt(h, 16)),
      );

  const blockRe = /<(p|li|figcaption)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(text))) {
    push(clean(m[2]!));
  }

  const strRe = /(['"])((?:\\.|(?!\1)[^\\])*)\1/g;
  while ((m = strRe.exec(text))) {
    push(clean(unescape(m[2]!)));
  }

  return out;
}
