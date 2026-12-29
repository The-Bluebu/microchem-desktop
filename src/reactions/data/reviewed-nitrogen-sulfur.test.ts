import { describe, expect, it } from 'vitest'
import { parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedNitrogenSulfur, supersededNitrogenSulfurSeeds } from './reviewed-nitrogen-sulfur'
import { reactionSeeds } from './seeds'

function compositionSignature(reaction: ReactionSides) {
  const identifyByComposition = (formula: string, coefficient: number): Term => {
    const { atoms, charge } = parseFormula(formula)
    return { formula, coefficient, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
  }
  const normalize = ({ formula, coefficient }: Term): Term[] => formula === 'H₃O⁺'
    ? [identifyByComposition('H⁺', coefficient), identifyByComposition('H₂O', coefficient)]
    : [identifyByComposition(formula, coefficient)]
  return reactionSignature({ reactants: reaction.reactants.flatMap(normalize), products: reaction.products.flatMap(normalize) })
}

describe('source-reviewed nitrogen and sulfur equations', () => {
  it('specifies the phases, conservation, teaching scope and individual source locators', () => {
    expect(reviewedNitrogenSulfur).toHaveLength(19)
    for (const record of reviewedNitrogenSulfur) {
      expect(validateReaction(record).valid, record.id).toBe(true)
      expect(record.scope).toMatch(/classroom_core|advanced_reference/)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.conditions?.[0]).toBeTruthy()
      expect(record.limitations?.[0]).toBeTruthy()
      expect(record.sources?.[0]).toMatchObject({ kind: 'textbook', locator: expect.stringMatching(/\S/), url: expect.stringMatching(/^https:\/\/openstax\.org\/books\/chemistry-2e\/pages\/.+/) })
      expect([...record.reactants, ...record.products].every(({ nameZh, phase }) => nameZh && phase)).toBe(true)
    }
  })

  it('deduplicates with references, scenes and annex seeds even across H⁺ shorthand and omitted phases', () => {
    const newIds = new Set(reviewedNitrogenSulfur.map(({ id }) => id))
    const signatures = new Set(reviewedNitrogenSulfur.map(compositionSignature))
    expect(signatures.size).toBe(reviewedNitrogenSulfur.length)
    expect(newIds.size).toBe(reviewedNitrogenSulfur.length)
    expect(referenceReactions.filter(({ id }) => newIds.has(id))).toHaveLength(newIds.size)
    for (const record of [...referenceReactions, ...playableScenes.map(({ reaction }) => reaction)]) {
      if (!newIds.has(record.id)) expect(signatures.has(compositionSignature(record)), record.id).toBe(false)
    }
    const matches = reactionSeeds.filter((record) => signatures.has(compositionSignature(record)))
    expect(new Set(matches.map(({ id }) => id))).toEqual(supersededNitrogenSulfurSeeds)
  })

  it('preserves different products and electron counts for the two copper branches', () => {
    const [dilute, concentrated] = reviewedNitrogenSulfur.filter(({ id }) => id.startsWith('rx-reviewed-copper-'))
    expect(dilute?.products).toEqual(expect.arrayContaining([expect.objectContaining({ formula: 'NO', coefficient: 2 })]))
    expect(concentrated?.products).toEqual(expect.arrayContaining([expect.objectContaining({ formula: 'NO₂', coefficient: 2 })]))
    expect(dilute?.reactants).toEqual(expect.arrayContaining([expect.objectContaining({ formula: 'Cu', coefficient: 3 })]))
    expect(concentrated?.reactants).toEqual(expect.arrayContaining([expect.objectContaining({ formula: 'Cu', coefficient: 1 })]))
  })
})
