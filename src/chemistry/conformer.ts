import type { Conformer, ConformerJob } from './types'

export function convergenceLabel(conformer: Conformer): string {
  if (conformer.converged === true) return '已收敛'
  if (conformer.converged === false) return '在迭代上限内未收敛'
  return '收敛状态未记录'
}

export function conformerProvenance(job: ConformerJob, conformer: Conformer): string {
  const metadata = job.metadata
  const method = [metadata?.embedding_method ?? 'ETKDGv3', metadata?.force_field ?? job.method].filter(Boolean).join(' + ')
  const run = metadata ? ` · RDKit ${metadata.rdkit_version} · 随机种子 ${metadata.random_seed} · 最多 ${metadata.max_iterations} 次力场迭代` : ''
  return `计算构象 · ${method}${run} · ${convergenceLabel(conformer)}`
}
