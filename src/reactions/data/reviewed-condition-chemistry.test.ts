import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionRecord, type ReactionSides, type Term } from '../core'
import { referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedConditionChemistry } from './reviewed-condition-chemistry'
import { reactionSeeds } from './seeds'

function chemicalSignature(reaction: ReactionSides) {
  const label = (formula: string, coefficient: number): Term => {
    const parsed = parseFormula(formula)
    return { speciesId: JSON.stringify([Object.entries(parsed.atoms).sort(), parsed.charge]), formula, coefficient }
  }
  function normalize({ formula, coefficient }: Term) {
    if (formula === 'H₃O⁺') return [label('H⁺', coefficient), label('H₂O', coefficient)]
    if (formula === 'HCO₃⁻') return [label('H⁺', coefficient), label('CO₃²⁻', coefficient)]
    return [label(formula, coefficient)]
  }
  const normalized = { reactants: reaction.reactants.flatMap(normalize), products: reaction.products.flatMap(normalize) }
  return validateReaction(normalized).valid ? reactionSignature(normalized) : null
}

function variantSignature(expression: string) {
  try {
    const parsed = parseEquation(expression)
    const withIdentity = (terms: typeof parsed.reactants) => terms.map((term) => ({ ...term, speciesId: term.formula }))
    return chemicalSignature({ reactants: withIdentity(parsed.reactants), products: withIdentity(parsed.products) })
  } catch {
    return null
  }
}

describe('condition-dependent review records', () => {
  it('keeps 20 explicit and balanced equilibrium reactions pinned to authoritatively located evidence', () => {
    expect(reviewedConditionChemistry).toHaveLength(20)
    for (const record of reviewedConditionChemistry) {
      expect(validateReaction(record), record.id).toMatchObject({ valid: true, complete: true, charge: 0 })
      expect(record.reversible).toBe(true)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect([...record.reactants, ...record.products].every(({ phase, nameZh }) => phase && nameZh)).toBe(true)
      expect(record.conditions?.[0]).toMatch(/25 °C.+(?:Ksp|log₁₀ K)/)
      expect(record.limitations?.[0]).toBeTruthy()
      expect(record.sources?.[0]?.locator).toMatch(/表 J1 · |SOLUTION_SPECIES · /)
    }
  })

  it('does not expand the count with alternative direction, phase, coefficients or equivalent proton basis', () => {
    const ids = new Set(reviewedConditionChemistry.map(({ id }) => id))
    const signatures = new Set(reviewedConditionChemistry.map(chemicalSignature))
    expect(ids.size).toBe(20)
    expect(signatures.size).toBe(20)
    expect(signatures.has(null)).toBe(false)
    const previous = [...referenceReactions, ...playableScenes.map(({ reaction }) => reaction)]
    for (const record of previous) {
      if (ids.has(record.id)) continue
      expect(signatures.has(chemicalSignature(record)), record.id).toBe(false)
      for (const variant of (record as ReactionRecord).equationVariants ?? []) {
        const signature = variantSignature(typeof variant === 'string' ? variant : variant.expression)
        if (signature !== null) expect(signatures.has(signature), record.id).toBe(false)
      }
    }
    const duplicates = reactionSeeds.filter((record) => signatures.has(chemicalSignature(record))).map(({ id }) => id)
    expect(duplicates).toEqual([])
  })

  it('preserves source direction and distinguishes Ksp from database logK', () => {
    const get = (suffix: string) => reviewedConditionChemistry.find(({ id }) => id === 'rx-reviewed-' + suffix)!
    expect(get('silver-chromate-activity-equilibrium')).toMatchObject({
      reactants: [{ phase: 's', formula: 'Ag₂CrO₄' }],
      products: [expect.objectContaining({ phase: 'aq', coefficient: 2 }), expect.objectContaining({ phase: 'aq', coefficient: 1 })],
      conditions: [expect.stringContaining('Ksp = 9.0 × 10⁻¹²')],
    })
    expect(get('calcium-bicarbonate-coupled-association')).toMatchObject({
      reactants: expect.arrayContaining([expect.objectContaining({ formula: 'CO₃²⁻' }), expect.objectContaining({ formula: 'H⁺' })]),
      conditions: [expect.stringContaining('log₁₀ K = 11.435')],
      sources: [expect.objectContaining({ locator: expect.stringContaining('Ca+2 + CO3-2 + H+ = CaHCO3+') }),
        expect.objectContaining({ title: expect.stringContaining('Version 3') })],
    })
  })
})
