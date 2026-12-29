export function lessonSteps(rows: readonly { id: string; name: string; kind: 'molecule' | 'crystal'; limitation: string }[]): { id: string; title: string; description: string; visibleStructureIds: string[] }[] {
  if (rows.length < 1 || rows.length > 2) {
    throw new Error('Expected exactly 1 to 2 rows.');
  }

  const steps: { id: string; title: string; description: string; visibleStructureIds: string[] }[] = [];

  // Per structure observation steps
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;

    let title: string;
    let description: string;
    if (row.kind === 'molecule') {
      title = `观察分子：${row.name}`;
      description = `请仔细观察分子“${row.name}”。关注分子的空间几何构型：原子在三维空间中的排列方式、键角、对称性等。思考：这样的几何形状如何影响分子的性质？`;
    } else {
      title = `观察晶体：${row.name}`;
      description = `请仔细观察晶体“${row.name}”。关注晶胞的对称性：晶胞的形状、晶格参数、以及原子或离子在晶胞中的排列模式。思考：哪些宏观性质还需要额外证据才能判断？`;
    }

    steps.push({
      id: `step-${i + 1}`,
      title: title.slice(0, 80),
      description: description.slice(0, 1000),
      visibleStructureIds: [row.id]
    });
  }

  // Final evidence limitations step
  const allLimitations = rows.map(row => `• ${row.name}：${row.limitation}`).join('\n');
  const finalTitle = '证据局限性';
  const finalDescription = `根据下列资料，哪些结论可以从模型中直接得到？\n${allLimitations}`;

  steps.push({
    id: `step-${rows.length + 1}`,
    title: finalTitle.slice(0, 80),
    description: finalDescription.slice(0, 1000),
    visibleStructureIds: rows.map(row => row.id)
  });

  return steps;
}
