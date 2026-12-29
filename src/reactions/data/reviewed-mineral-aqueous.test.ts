import { describe, expect, it } from 'vitest'
import { reactionSignature, validateReaction, type ReactionRecord, type Term } from '../core'
import { referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedMineralAqueous, supersededMineralAqueousSeeds } from './reviewed-mineral-aqueous'
import { reactionSeedAudit, reactionSeeds } from './seeds'

function normalizedFormulaSignature(record: ReactionRecord) {
  function simplified(term: Term): Term[] {
    const { formula, coefficient } = term
    if (formula === 'H₃O⁺') return [
      { speciesId: 'H⁺', formula: 'H⁺', coefficient },
      { speciesId: 'H₂O', formula: 'H₂O', coefficient },
    ]
    return [{ speciesId: formula, formula, coefficient }]
  }
  return reactionSignature({ reactants: record.reactants.flatMap(simplified), products: record.products.flatMap(simplified) })
}

describe('source-reviewed mineral equilibria', () => {
  it('checks full phase, exact chemical conservation, individual cited locations and scientific limits', () => {
    expect(reviewedMineralAqueous).toHaveLength(13)
    for (const record of reviewedMineralAqueous) {
      expect(validateReaction(record).valid, record.id).toBe(true)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.conditions?.length).toBeGreaterThan(0)
      expect(record.limitations?.length).toBeGreaterThan(0)
      expect(record.sources?.[0]?.url).toMatch(/^https:\/\/openstax\.org\//)
      expect(record.sources?.[0]?.locator).toBeTruthy()
      expect(record.scope).toBeTruthy()
      expect([...record.reactants, ...record.products].every(({ phase }) => Boolean(phase))).toBe(true)
    }
    const hydrated = reviewedMineralAqueous.find(({ id }) => id.includes('trihydrate'))!
    expect(hydrated.products.find(({ speciesId }) => speciesId === 'water')).toMatchObject({ coefficient: 3, phase: 'l' })
  })

  it('rejects duplication by formula even where a different species ID or simplified ion notation was used', () => {
    const incomingIds = new Set(reviewedMineralAqueous.map(({ id }) => id))
    const incoming = reviewedMineralAqueous.map(normalizedFormulaSignature)
    const reviewedCatalog = [...referenceReactions, ...playableScenes.map(({ reaction }) => reaction)]
    const existing = new Set(reviewedCatalog.filter(({ id }) => !incomingIds.has(id)).map(normalizedFormulaSignature))
    for (const record of reviewedMineralAqueous) {
      const entries = reviewedCatalog.filter(({ id }) => id === record.id)
      expect(entries, record.id).toHaveLength(1)
      expect(normalizedFormulaSignature(entries[0]!)).toBe(normalizedFormulaSignature(record))
    }
    expect(new Set(incoming).size).toBe(incoming.length)
    for (const signature of incoming) expect(existing.has(signature)).toBe(false)
  })

  it('links currently compiled candidate net formulae and preserves the already associated reverse forms', () => {
    const incoming = new Set(reviewedMineralAqueous.map(normalizedFormulaSignature))
    const replacements = reactionSeeds.filter(({ id }) => supersededMineralAqueousSeeds.has(id))
    expect(replacements.length).toBe(10)
    for (const seed of replacements) expect(incoming.has(normalizedFormulaSignature(seed)), seed.id).toBe(true)
    const associated = reactionSeedAudit.filter(({ id, status }) => supersededMineralAqueousSeeds.has(id) && status === 'duplicate')
    expect(associated.map(({ id, canonicalId }) => [id, canonicalId])).toEqual([
      ['v3-seed-d-16', 'v3-seed-a-21'],
      ['v3-seed-d-17', 'v3-seed-a-22'],
    ])
  })
})
