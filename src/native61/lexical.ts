export function lexical(query: string, fields: string[]): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  let best = 0;
  for (const field of fields) {
    const f = field.trim().toLowerCase();
    if (!f) continue;
    if (f === q) return 1;
    if (f.includes(q) || q.includes(f)) {
      const ratio = Math.min(q.length, f.length) / Math.max(q.length, f.length);
      best = Math.max(best, 0.7 + 0.3 * ratio);
      continue;
    }
    const overlap = bigramOverlap(q, f);
    if (overlap > 0) best = Math.max(best, 0.2 + 0.5 * overlap);
    if (q.length <= 4 && isChinese(q) && oneTypo(q, f)) best = Math.max(best, 0.6);
  }
  return Math.min(1, Math.max(0, best));
}

function bigrams(s: string): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < s.length; i++) out.push(s.slice(i, i + 2));
  return out;
}

function bigramOverlap(a: string, b: string): number {
  const ga = bigrams(a);
  if (ga.length === 0) return 0;
  const gb = bigrams(b);
  if (gb.length === 0) return 0;
  const set = new Set(gb);
  let hit = 0;
  for (const g of ga) if (set.has(g)) hit++;
  return hit / ga.length;
}

function isChinese(s: string): boolean {
  return /^[\u4e00-\u9fff]+$/.test(s);
}

function oneTypo(q: string, f: string): boolean {
  if (Math.abs(q.length - f.length) > 1) return false;
  return editDistanceBounded(q, f, 1) <= 1;
}

function editDistanceBounded(a: string, b: string, max: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > max) return max + 1;
  let prev: number[] = [];
  for (let j = 0; j <= n; j++) prev.push(j);
  for (let i = 1; i <= m; i++) {
    const cur: number[] = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      const del = (prev[j] ?? 0) + 1;
      const ins = (cur[j - 1] ?? 0) + 1;
      const sub = (prev[j - 1] ?? 0) + cost;
      cur.push(Math.min(del, ins, sub));
    }
    prev = cur;
  }
  return prev[n] ?? max + 1;
}
