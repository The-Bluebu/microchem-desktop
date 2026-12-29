export function concept34(text: string, groups: ReadonlyArray<readonly string[]>): number[] {
  const result: number[] = [];
  const matches: { start: number; end: number; groupIndex: number }[] = [];

  for (let g = 0; g < groups.length; g++) {
    const group = groups[g]!;
    for (const phrase of group) {
      if (phrase.length === 0) continue;
      let searchStart = 0;
      while (searchStart <= text.length) {
        const index = text.indexOf(phrase, searchStart);
        if (index === -1) break;
        const end = index + phrase.length;
        matches.push({ start: index, end, groupIndex: g });
        searchStart = index + 1;
      }
    }
  }

  const suppression: boolean[] = new Array(matches.length).fill(false);

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]!;
    for (let j = 0; j < matches.length; j++) {
      if (i === j) continue;
      const other = matches[j]!;
      if (other.start <= m.start && other.end >= m.end && !(other.start === m.start && other.end === m.end)) {
        suppression[i] = true;
        break;
      }
    }
  }

  for (let i = 0; i < matches.length; i++) {
    if (!suppression[i]) {
      const gIdx = matches[i]!.groupIndex;
      if (!result.includes(gIdx)) {
        result.push(gIdx);
      }
    }
  }

  result.sort((a, b) => a - b);
  return result;
}
