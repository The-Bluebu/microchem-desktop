import { parseFormula } from '../reactions/core'
import type { Action } from './conversation'
import type { TeachingTask } from './agent'

type FormulaIdentity = { key: string; carbon: boolean; neutral: boolean }

function formulaIdentity(value: string): FormulaIdentity | undefined {
  try {
    const parsed = parseFormula(value.normalize('NFKC').replace(/[−–]/g, '-').replace(/\s/g, ''))
    const atoms = Object.entries(parsed.atoms).sort(([left], [right]) => left.localeCompare(right))
    return {
      key: JSON.stringify([atoms, parsed.charge]),
      carbon: (parsed.atoms.C ?? 0) > 0,
      neutral: parsed.charge === 0,
    }
  } catch {
    return undefined
  }
}

function explicitFormulaIdentities(text: string): FormulaIdentity[] {
  const normalized = text.normalize('NFKC')
  const tokens = normalized.match(/(?<![A-Za-z0-9])(?:[A-Z][a-z]?\d*)+(?:\^?\d*[+-])?(?![A-Za-z0-9])/g) ?? []
  const identities = new Map<string, FormulaIdentity>()
  for (const token of tokens) {
    // Without a subscript/count or charge, ordinary acronyms such as "UI"
    // must not be guessed to be a formula. Candidate formulas are checked
    // separately against the text below, so formulas like CO still work.
    if (!/[\d+\-^]/.test(token)) continue
    const identity = formulaIdentity(token)
    if (identity) identities.set(identity.key, identity)
  }
  return [...identities.values()]
}

function phraseKey(value: string) {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/[^a-z0-9\u3400-\u9fff]/g, '')
}

function containsFormula(text: string, formula: string) {
  const normalized = text.normalize('NFKC').replace(/[−–]/g, '-').replace(/\s/g, '')
  const token = formula.normalize('NFKC').replace(/[−–]/g, '-').replace(/\s/g, '')
  if (!/^(?:[A-Z][a-z]?\d*)+(?:\^?\d*[+-])?$/.test(token)) return false
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|[^A-Za-z0-9])${escaped}(?=$|[^A-Za-z0-9])`).test(normalized)
}

/**
 * A model may ask for a single-molecule generator even when the local search
 * surfaced the requested structure. Reconcile that route with explicit local
 * identities before calling the organic-only generator.
 */
export function resolveMoleculeOrStructureRoute(task: Pick<TeachingTask, 'hits' | 'query' | 'searchTerms'>, originalQuery: string, action: Action): Action {
  const creationRoute = action === 'molecule'
  const explicitDisplayRequest = action === 'explain' && /加入|添加|打开|展示|显示|载入|放入|放到画布|比较|对比/.test(originalQuery)
  if (!creationRoute && !explicitDisplayRequest) return action

  const texts = [originalQuery, task.query, ...task.searchTerms]
  const formulas = texts.flatMap(explicitFormulaIdentities)
  const formulaKeys = new Set(formulas.map(item => item.key))
  const structureHits = task.hits.filter(hit =>
    (hit.resource.kind === 'molecule' || hit.resource.kind === 'crystal') &&
    /^(catalog|structure):/.test(hit.resource.id),
  )

  const byFormula = new Map<string, Set<string>>()
  const byName = new Map<string, Set<string>>()
  for (const hit of structureHits) {
    for (const formula of hit.resource.formulas) {
      const identity = formulaIdentity(formula)
      if (!identity || !formulaKeys.has(identity.key) && !texts.some(text => containsFormula(text, formula))) continue
      const ids = byFormula.get(identity.key) ?? new Set<string>()
      ids.add(hit.resource.id)
      byFormula.set(identity.key, ids)
    }
    for (const name of [hit.resource.title, ...hit.resource.aliases]) {
      const key = phraseKey(name)
      if (key.length < 2 || /^[a-z]*\d+[a-z\d]*$/.test(key) || !texts.some(text => phraseKey(text).includes(key))) continue
      const ids = byName.get(key) ?? new Set<string>()
      ids.add(hit.resource.id)
      byName.set(key, ids)
    }
  }

  const explicitIds = new Set<string>()
  let ambiguous = false
  for (const ids of byFormula.values()) {
    if (ids.size > 1) ambiguous = true
    ids.forEach(id => explicitIds.add(id))
  }
  for (const ids of byName.values()) {
    if (ids.size > 1) ambiguous = true
    ids.forEach(id => explicitIds.add(id))
  }
  if (explicitIds.size > 1) ambiguous = true

  if (ambiguous) return creationRoute ? 'explain' : action
  if (explicitIds.size === 1) return 'structure'

  // The current proposal validator intentionally handles neutral carbon-based
  // structures. Do not send a certainly out-of-scope formula into it.
  if (creationRoute && formulas.some(formula => !formula.carbon || !formula.neutral)) return 'explain'
  return creationRoute ? 'molecule' : action
}
