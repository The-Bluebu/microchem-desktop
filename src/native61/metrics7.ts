export function metrics7(rows:readonly {expected:string[],ranked:string[],rewrite:string[],failure?:string}[]):Record<string,number> {
  const out = { hit: 0, format: 0, execution: 0, pool: 0, ranking: 0 };
  for (const row of rows) {
    if (row.expected.length !== 1) throw new Error(`expected.length must be 1, got ${row.expected.length}`);
    const answer = row.expected[0]!;
    if (row.ranked.slice(0, 5).includes(answer)) out.hit++;
    else if (row.failure !== undefined){
      if(/ZodError|SyntaxError/.test(row.failure))out.format++;else out.execution++
    }
    else if (!row.rewrite.includes(answer)) out.pool++;
    else out.ranking++;
  }
  return out;
}
