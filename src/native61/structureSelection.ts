import { parseFormula } from '../reactions/core'
import type { TeachingTask } from './agent'

function formulaKey(value: string): string | undefined {
  try {
    const parsed = parseFormula(value.normalize('NFKC').replace(/[−–]/g, '-').replace(/\s/g, ''))
    return JSON.stringify([
      Object.entries(parsed.atoms).sort(([left], [right]) => left.localeCompare(right)),
      parsed.charge,
    ])
  } catch {
    return undefined
  }
}

function normalizedName(value: string) {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/[^a-z0-9\u3400-\u9fff]/g, '')
}

function formulaIdentitiesIn(query: string) {
  const values = query.normalize('NFKC').match(/(?<![A-Za-z0-9])(?:[A-Z][a-z]?\d*)+(?:\^?\d*[+-])?(?![A-Za-z0-9])/g) ?? []
  return new Set(values.flatMap(value => {
    if (!/[\d+\-^]/.test(value)) return []
    const key = formulaKey(value)
    return key ? [key] : []
  }))
}

function requestsMultipleTargets(task: Pick<TeachingTask, 'query' | 'originalQuestion' | 'hits'>) {
  const query = task.originalQuestion || task.query
  if (/(?:比较|对比|并排|同时展示|共同展示|异同|区别|compare|contrast|side\s*by\s*side)/i.test(query)) return true
  if (formulaIdentitiesIn(query).size > 1) return true

  const mentionedNames = new Set<string>()
  for (const hit of task.hits) {
    const resource = hit.resource
    if (resource.kind !== 'molecule' && resource.kind !== 'crystal') continue
    const matchingName = [resource.title, ...resource.aliases].some(name => {
      const key = normalizedName(name)
      return key.length >= 2 && normalizedName(query).includes(key)
    })
    if (matchingName) mentionedNames.add(`${resource.kind}:${normalizedName(resource.title)}:${formulaKey(resource.formulas[0] ?? '') ?? ''}`)
  }
  return mentionedNames.size > 1
}

export type StructureSelection = { ids: string[]; notice?: string } | { error: string }

/**
 * Keeps a single-object request from turning duplicate catalog records into a
 * two-pane comparison. Distinct names, formulas, or crystal identities remain
 * ambiguous and are never silently collapsed.
 */
export function resolveStructureSelection(task: Pick<TeachingTask, 'query' | 'originalQuestion' | 'hits'>, selectedIds: readonly string[]): StructureSelection {
  const ids = [...selectedIds]
  if (ids.length < 1 || ids.length > 2 || new Set(ids).size !== ids.length) return { error: '结构选择数量或资源标识无效；未更改画布。' }
  if (requestsMultipleTargets(task) || ids.length === 1) return { ids }

  const selected = ids.map(id => task.hits.find(hit => hit.resource.id === id)?.resource)
  if (selected.some(resource => !resource)) return { error: '模型选择了当前本机候选之外的结构；未更改画布。' }
  const resources = selected.filter((resource): resource is NonNullable<typeof resource> => Boolean(resource))
  const sameMolecule = resources.every(resource => resource.kind === 'molecule')
    && resources.every(resource => normalizedName(resource.title) === normalizedName(resources[0]!.title))
    && resources.every(resource => formulaKey(resource.formulas[0] ?? '') === formulaKey(resources[0]!.formulas[0] ?? ''))
  if (!sameMolecule) return { error: '教师要求单一结构，但 Agent 选出了多个不同或无法合并的对象；请收窄请求或明确要求比较。画布未更改。' }

  const rankedIds = task.hits.filter(hit => ids.includes(hit.resource.id)).map(hit => hit.resource.id)
  return {
    ids: [rankedIds[0] ?? ids[0]!],
    notice: '本机候选中有多个同名同式分子来源；已按本地检索排序选用首位来源，未重复加入画布。',
  }
}
