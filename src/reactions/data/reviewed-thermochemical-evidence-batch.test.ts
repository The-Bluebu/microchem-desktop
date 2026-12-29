import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedThermochemicalEvidenceBatch } from './reviewed-thermochemical-evidence-batch'
import { reactionSeeds } from './seeds'

function compositionSignature(reaction: ReactionSides) {
  const normalize = (side: ReactionSides['reactants']) => side.map(({ formula, coefficient }) => {
    const { atoms, charge } = parseFormula(formula)
    return { formula, coefficient, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
  })
  const normalized = { reactants: normalize(reaction.reactants), products: normalize(reaction.products) }
  return validateReaction(normalized).valid ? reactionSignature(normalized) : null
}

function variantSignature(expression: string) {
  try {
    const equation = parseEquation(expression)
    const withIdentity = (side: typeof equation.reactants) => side.map((term) => ({ ...term, speciesId: term.formula }))
    return compositionSignature({
      reactants: withIdentity(equation.reactants),
      products: withIdentity(equation.products),
    })
  } catch {
    // Polymer, mechanism and other notational variants need not be parseable net equations.
    return null
  }
}

const get = (suffix: string) => reviewedThermochemicalEvidenceBatch.find(({ id }) => id === 'rx-reviewed-thermochemical-' + suffix)!

describe('OpenStax thermochemical reaction evidence', () => {
  it('preserves phase, charge and atoms in 15 independently identified reactions', () => {
    expect(reviewedThermochemicalEvidenceBatch).toHaveLength(15)
    const formations = reviewedThermochemicalEvidenceBatch.filter(({ id }) => id.endsWith('-from-elements'))
    expect(formations).toHaveLength(12)
    expect(new Set(reviewedThermochemicalEvidenceBatch.map((record) => reactionSignature(record))).size).toBe(15)
    for (const record of reviewedThermochemicalEvidenceBatch) {
      expect(validateReaction(record), record.id).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
      expect([...record.reactants, ...record.products].every(({ phase, nameZh }) => Boolean(phase && nameZh))).toBe(true)
      expect(record.conditions?.[0]).toContain('298.15 K')
      expect(record.phenomenon).toMatch(/标准反应焓约为 [−\d.]+ kJ\/mol/)
      expect(record.sources?.[0]).toMatchObject({
        url: 'https://openstax.org/books/chemistry-2e/pages/g-standard-thermodynamic-properties-for-selected-substances',
        locator: expect.stringMatching(/^表 G1 · ΔH°f/),
      })
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
    }
  })

  it('distinguishes one mole of formation product from the scaled reaction expression and Hess calculations', () => {
    const barium = get('barium-sulfate-from-elements')
    expect(barium.reactants.find(({ formula }) => formula === 'S₈')).toMatchObject({ phase: 's', coefficient: 1 })
    expect(barium.products[0]?.coefficient).toBe(8)
    expect(barium.phenomenon).toContain('−1473.2 kJ/mol')
    expect(barium.phenomenon).toContain('−11785.6 kJ/mol')
    expect(get('beta-silicon-carbide-from-elements').sources?.[0]?.locator).toContain('立方 β 相')
    const gypsum = get('gypsum-anhydrous-liquid-water-hess')
    expect(gypsum.products.find(({ formula }) => formula === 'H₂O')).toMatchObject({ phase: 'l', coefficient: 2 })
    expect(gypsum.phenomenon).toContain('16.5 kJ/mol')
    expect(gypsum.sources?.[0]?.locator).toContain('−2022.63')
    expect(get('copper-oxide-oxygen-uptake-hess').phenomenon).toContain('−292.0 kJ/mol')
    expect(get('tin-oxide-oxygen-uptake-hess').phenomenon).toContain('−583.6 kJ/mol')
  })

  it('excludes coefficient, direction, phase-only and equation-variant overlap with the current catalog', () => {
    const mine = new Set(reviewedThermochemicalEvidenceBatch.map(({ id }) => id))
    const signatures = new Set(reviewedThermochemicalEvidenceBatch.map(compositionSignature))
    expect(signatures.has(null)).toBe(false)
    expect(signatures.size).toBe(mine.size)
    expect(referenceReactions.filter(({ id }) => mine.has(id))).toHaveLength(15)

    const catalog = [...referenceReactions, ...candidateReactions, ...reactionSeeds, ...playableScenes.map(({ reaction }) => reaction)]
    for (const record of catalog) {
      if (mine.has(record.id)) continue
      expect(signatures.has(compositionSignature(record)), record.id).toBe(false)
      for (const entry of record.equationVariants ?? []) {
        const expression = typeof entry === 'string' ? entry : entry.expression
        expect(signatures.has(variantSignature(expression)), record.id + ' · ' + expression).toBe(false)
      }
    }
  })
})
