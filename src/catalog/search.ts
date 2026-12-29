import type { CatalogRecord } from './api'
import { catalogSearchTerms, formulaKey, localizedName } from './localization'

export function normalizeQuery(value: string): string {
  return value.toLowerCase().replace(/ü/g, 'v').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[\s·_−–-]/g, '')
}

export interface CatalogFilters {
  kind: string; source: string; teaching: string; offline: string; topic: string; category: string
  scope?: 'default' | 'classroom' | 'advanced' | 'all'
  element?: string
}

export function searchCatalog(records: CatalogRecord[], query: string, filters: CatalogFilters): CatalogRecord[] {
  const needle = normalizeQuery(query)
  const candidates = records.filter(({ entity }) => {
    const classroom = localizedName(entity).classroom
    if ((filters.scope === 'classroom' || filters.scope === 'default' && !needle) && !classroom) return false
    if (filters.scope === 'advanced' && classroom) return false
    if (filters.kind !== 'all' && entity.kind !== filters.kind) return false
    if (filters.source !== 'all' && !entity.sourceReferences.some((ref) => ref.sourceDatabase === filters.source)) return false
    if (filters.teaching !== 'all' && entity.teachingSupport !== filters.teaching) return false
    if (filters.offline === 'offline' && !entity.offlineAvailable) return false
    if (filters.topic !== 'all' && !entity.topics.includes(filters.topic)) return false
    if (filters.category !== 'all' && entity.category !== filters.category) return false
    if (filters.element && !entity.elements.includes(filters.element)) return false
    return true
  })
  const formula = formulaKey(query)
  const exact = formula && candidates.filter(({ entity }) => {
    const record = localizedName(entity)
    return [record.plainFormula, entity.formula].some((value) => formulaKey(value, entity.netCharge) === formula)
  })
  const hasCharge = formula && !formula.endsWith(':0')
  if (exact && (exact.length || hasCharge)) return exact
  return candidates.filter(({ entity }) => !needle ||
    catalogSearchTerms(entity).some((value) => normalizeQuery(value).includes(needle)))
    .sort(({ entity: left }, { entity: right }) => {
      const leftName = localizedName(left)
      const rightName = localizedName(right)
      return Number(rightName.classroom) - Number(leftName.classroom) ||
        Number(leftName.state === 'unverified' || leftName.state === 'conflict') -
        Number(rightName.state === 'unverified' || rightName.state === 'conflict') || left.id.localeCompare(right.id)
    })
}
