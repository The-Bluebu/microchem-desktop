import { crystalSearchTerms, formulaKey, localizedCrystalName } from '../catalog/localization'
import { normalizeQuery } from '../catalog/search'
import type { CrystalCandidate } from './schema'

export function searchCrystals(index: CrystalCandidate[], query: string) {
  const needle = normalizeQuery(query)
  if (!needle) return index
  // Exact formulas return all recorded polymorphs.
  const formula = formulaKey(query)
  const formulaMatches = formula && index.filter((candidate) => formulaKey(candidate.formula) === formula)
  if (formulaMatches && formulaMatches.length) return formulaMatches
  return index.filter((candidate) => crystalSearchTerms(candidate).some((value) => normalizeQuery(value).includes(needle)))
}

export function classroomCrystals(index: CrystalCandidate[]) {
  return index.filter((candidate) => localizedCrystalName(candidate).classroom)
}
