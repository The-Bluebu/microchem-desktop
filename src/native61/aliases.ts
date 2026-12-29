const GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ["小苏打", "碳酸氢钠", "NaHCO3"],
  ["烧碱", "氢氧化钠", "NaOH", "火碱", "苛性钠"],
  ["食盐", "氯化钠", "NaCl"],
  ["盐类水解", "盐水解"],
  ["CO₂", "二氧化碳"],
  ["甲完", "甲烷"],
  ["V形", "折线形"],
  ["酒精", "乙醇"],
];

function normalize(term: string): string {
  return term.trim();
}

export function expand(query: string): string[] {
  const base: string = normalize(query);
  const out: string[] = [];
  const seen: Set<string> = new Set<string>();
  const push = (value: string): void => {
    if (value.length === 0) {
      return;
    }
    if (seen.has(value)) {
      return;
    }
    seen.add(value);
    out.push(value);
  };

  push(base);

  for (const group of GROUPS) {
    let matched: boolean = false;
    for (const member of group) {
      if (base === member) {
        matched = true;
        break;
      }
      if (base.length >= 2 && member === base) {
        matched = true;
        break;
      }
    }
    if (!matched) {
      for (const member of group) {
        if (/^[一-龥]/.test(member) && member.length >= 2 && base.includes(member)) {
          matched = true;
          break;
        }
      }
    }
    if (matched) {
      for (const member of group) {
        push(member);
      }
    }
  }

  return out;
}
