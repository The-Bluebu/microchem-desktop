export function rerank35<T extends {id:string}>(items:T[],votes:number[]):T[] {
  const n = items.length;
  if (!Number.isInteger(n) || n < 0) throw new Error('items length must be a non-negative integer');
  if (!Array.isArray(votes)) throw new Error('votes must be an array');
  const used = new Set<number>();
  for (const v of votes) {
    if (!Number.isInteger(v)) throw new Error('vote must be an integer');
    if (v < 1 || v > n) throw new Error('vote out of range');
    if (used.has(v)) throw new Error('duplicate vote');
    used.add(v);
  }
  const result: T[] = [];
  for (const v of votes) {
    result.push(items[v - 1]!);
  }
  for (let i = 0; i < n; i++) {
    if (!used.has(i + 1)) result.push(items[i]!);
  }
  return result;
}
