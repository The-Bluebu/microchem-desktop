import { describe, expect, it } from 'vitest'
import { parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reactionSeeds } from './seeds'
import { reviewedMetalEquilibria, supersededMetalEquilibriaSeeds } from './reviewed-metal-equilibria'

function compositionSignature(record: ReactionSides) {
  function normalize(term: Term): Term {
    const { atoms, charge } = parseFormula(term.formula)
    return { ...term, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]), phase: undefined }
  }
  const normalized = { reactants: record.reactants.map(normalize), products: record.products.map(normalize) }
  return validateReaction(normalized).valid ? reactionSignature(normalized) : undefined
}

describe('source-reviewed metal equilibria', () => {
  it('has 24 atom- and charge-conserving reversible records with row-level sources', () => {
    const datasets = { textbook: 0, reference: 0 }
    for (const record of reviewedMetalEquilibria) {
      const validation = validateReaction(record)
      expect(validation, record.id).toMatchObject({ valid: true, atoms: {}, charge: 0 })
      expect(record.reversible, record.id).toBe(true)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.limitations?.[0]).toBeTruthy()
      expect([...record.reactants, ...record.products].every(({ phase, formula }) =>
        phase === (formula === 'H₂O' ? 'l' : 'aq')), record.id).toBe(true)
      const source = record.sources?.[0]
      expect(source?.locator, record.id).toMatch(/表 K1|phreeqc\.dat · SOLUTION_SPECIES/)
      expect(source?.url, record.id).toMatch(/^https:\/\//)
      if (source?.kind === 'textbook') {
        datasets.textbook += 1
        expect(record.conditions?.[0], record.id).toMatch(/Kf = .+表中未列温度/)
      }
      if (source?.kind === 'reference') {
        datasets.reference += 1
        expect(record.conditions?.[0], record.id).toMatch(/25 °C.+log₁₀ K =/)
      }
    }
    expect(datasets).toEqual({ textbook: 10, reference: 14 })
    expect(new Set(reviewedMetalEquilibria.map(({ id }) => id)).size).toBe(24)
  })

  it('does not add alternative duplicates and only supersedes composition-matched candidates', () => {
    const newIds = new Set(reviewedMetalEquilibria.map(({ id }) => id))
    const incoming = new Set(reviewedMetalEquilibria.map(compositionSignature))
    expect(incoming.has(undefined)).toBe(false)
    expect(incoming.size).toBe(reviewedMetalEquilibria.length)
    const existing = [
      ...referenceReactions.filter(({ id }) => !newIds.has(id)),
      ...playableScenes.map(({ reaction }) => reaction), ...candidateReactions,
    ]
    for (const record of existing) {
      expect(incoming.has(compositionSignature(record)), record.id).toBe(supersededMetalEquilibriaSeeds.has(record.id))
    }
    expect(supersededMetalEquilibriaSeeds.size).toBe(3)
    for (const seedId of supersededMetalEquilibriaSeeds) {
      const seed = reactionSeeds.find(({ id }) => id === seedId)
      expect(seed, seedId).toBeDefined()
      expect(incoming.has(compositionSignature(seed!)), seedId).toBe(true)
    }
  })

  it('uses one chloride in the doubly charged iron product and keeps the neutral salt pair aqueous', () => {
    const find = (suffix: string) => reviewedMetalEquilibria.find(({ id }) => id === 'rx-reviewed-' + suffix)!
    const chloride = find('iron-iii-chloride-aqueous-association')
    expect(chloride.reactants.find(({ speciesId }) => speciesId === 'chloride')?.coefficient).toBe(1)
    expect(parseFormula(chloride.products[0]!.formula)).toMatchObject({ charge: 2, atoms: { Fe: 1, Cl: 1 } })
    const sulfate = find('iron-ii-sulfate-aqueous-association')
    expect(sulfate.products[0]).toMatchObject({ formula: 'FeSO₄', phase: 'aq' })
    expect(sulfate.conditions?.[0]).toContain('log₁₀ K = 2.250')
    const complex = find('tetraamminecopper-formation')
    expect(complex.reactants.find(({ speciesId }) => speciesId === 'ammonia')?.coefficient).toBe(4)
    expect(complex.conditions?.[0]).toContain('Kf = 1.7 × 10¹³')
  })
})
