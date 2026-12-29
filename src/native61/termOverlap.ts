const forbidden = new Set('一二三四五六七八九十零正负高低氧还原酸碱');
export function overlap(q: string, term: string): number {
  if (q.length !== term.length || q.length < 3 || q.length > 12) return 0;
  for (const ch of q) {
    if (ch.codePointAt(0)! < 0x4e00 || ch.codePointAt(0)! > 0x9fff) return 0;
  }
  for (const ch of term) {
    if (ch.codePointAt(0)! < 0x4e00 || ch.codePointAt(0)! > 0x9fff) return 0;
  }

  let diff = -1;
  for (let i = 0; i < q.length; i++) {
    if (q[i] !== term[i]) {
      if (diff !== -1) return 0;
      diff = i;
    }
  }
  if (diff === -1) return 0;
  if (forbidden.has(q[diff]!) || forbidden.has(term[diff]!)) return 0;
  return 0.72;
}
