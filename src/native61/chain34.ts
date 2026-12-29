export function chain34(q: string): string[] {
  if (q.includes("环") || q.includes("支链")) return [];
  const isAlkane = q.includes("烷烃");
  const isAlkene = q.includes("烯烃");
  if (isAlkane === isAlkene || /十|非|不是/.test(q)) return [];
  if (q.includes("最简单")) return isAlkane ? ["甲烷"] : ["乙烯"];
  const numMap: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const before = q.match(/([一二三四五六七八九])个?碳/);
  const after = q.match(/碳([一二三四五六七八九])/);
  if (!before && !after) return [];
  const numChar = before ? before[1] : after![1];
  const n = numMap[numChar!];
  if (n === undefined) return [];
  if (isAlkene && (n !== 2 && n !== 3)) return [];
  if (isAlkane && n >= 4 && !q.includes("直链")) return [];
  const names = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬"];
  const base = names[n - 1];
  if (!base) return [];
  const prefix = isAlkane && n >= 4 ? "正" : "";
  const suffix = isAlkane ? "烷" : "烯";
  return [prefix + base + suffix];
}
