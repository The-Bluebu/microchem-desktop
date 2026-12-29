export function entitySpans(query: string, names: ReadonlySet<string>): string[] {
  const spans: string[] = [];
  let i = 0;
  const textLength = query.length;
  const isHan = (ch: string) => /[\u4e00-\u9fff]/.test(ch);

  while (i < textLength) {
    // Find next Han character start
    while (i < textLength && !isHan(query[i]!)) {
      i++;
    }
    if (i >= textLength) break;

    let matched = false;
    // Try maximum length first (20), then down to 2
    for (let len = Math.min(20, textLength - i); len >= 2; len--) {
      const candidate = query.slice(i, i + len);
      // All characters must be Han (no Latin/punctuation crossing)
      let allHan = true;
      for (let j = 0; j < candidate.length; j++) {
        if (!isHan(candidate[j]!)) {
          allHan = false;
          break;
        }
      }
      if (allHan && names.has(candidate)) {
        spans.push(candidate);
        i += len;
        matched = true;
        break;
      }
    }
    if (!matched) {
      // No dictionary match starting at this Han character; skip one character
      i++;
    }
  }
  return [...new Set(spans)];
}
