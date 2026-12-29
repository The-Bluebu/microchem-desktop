export function fieldAudit7(rows:readonly {id:string,conditions:string[],phenomena:string[],objectives:string[],relatedIds:string[]}[]):{id:string,missing:string[]}[] {
  const seen = new Set<string>();
  const keys = ['conditions', 'phenomena', 'objectives', 'relatedIds'] as const;
  const out: {id: string; missing: string[]}[] = [];
  for (const row of rows) {
    if (seen.has(row.id)) {
      throw new Error(`Duplicate id: ${row.id}`);
    }
    seen.add(row.id);
    const missing = keys.filter((k) => row[k].every((v) => v.trim() === ''));
    out.push({id: row.id, missing});
  }
  return out;
}
