// The checkpoint identifies the scientific source even after a project has been reopened.
export function experimentOrigin(modelId: string, parameters: Record<string, unknown>) {
  if (modelId === 'thermogravimetryEvidence' || (modelId === 'crystallization' && parameters.mode !== 'comparison'))
    return { origin: 'literature', label: '内置资料样点', simulation: false } as const
  if (modelId === 'organicPathways' || modelId === 'polymerModel' || modelId === 'structureProperty')
    return { origin: 'illustration', label: '原生教学示意与状态', simulation: false } as const
  if (modelId === 'molecularShapes' || modelId === 'crystalEvidence')
    return { origin: 'computed', label: '内置结构几何计算', simulation: false } as const
  return { origin: 'computed', label: '本机原生教学模型计算', simulation: true } as const
}
