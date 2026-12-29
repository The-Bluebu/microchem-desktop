export function taskTerms(text: string): string[] {
  const markers = ["练习", "习题", "题目", "出题", "出一道", "设计一道"],
    prefixes = ["帮我", "请", "关于"],
    suffixes = ["的", "一个", "一份"];
  if (!markers.some((m) => text.includes(m))) return [];

  const out: string[] = [];
  const seen = new Set<string>();
  const push = (s: string): void => {
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  };

  const strip = (base: string): string => {
    let s = base;
    for (const m of markers) s = s.split(m).join("");
    let changed = true;
    while (changed) {
      changed = false;
      for (const p of prefixes) {
        if (s.startsWith(p)) {
          s = s.slice(p.length);
          changed = true;
        }
      }
      for (const x of suffixes) {
        if (s.endsWith(x)) {
          s = s.slice(0, -x.length);
          changed = true;
        }
      }
    }
    return s.trim();
  };

  const base = strip(text);
  push(base);
  for (const m of markers) {
    if (text.includes(m)) push(strip(text.split(m).join(" ")));
  }
  const pieces = text.split(/[\s,，。.;；:：]+/u);
  for (const p of pieces) push(strip(p));
  return out;
}
