import { describe, expect, it } from 'vitest'
import { parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { additionalAqueousRows, reviewedAdditionalEquations } from './reviewed-additional-equations'

function compositionSignature(reaction: ReactionSides) {
  const identify = (formula: string, coefficient: number): Term => {
    const { atoms, charge } = parseFormula(formula)
    return { speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]), formula, coefficient }
  }
  const normalize = ({ formula, coefficient }: Term) => formula === 'H₃O⁺'
    ? [identify('H⁺', coefficient), identify('H₂O', coefficient)] : [identify(formula, coefficient)]
  return reactionSignature({ reactants: reaction.reactants.flatMap(normalize), products: reaction.products.flatMap(normalize) })
}

describe('additional isolated aqueous equilibrium evidence', () => {
  it('keeps the published direction, phases, constants and location traceable', () => {
    expect(reviewedAdditionalEquations).toHaveLength(20)
    for (const [index, record] of reviewedAdditionalEquations.entries()) {
      const [, , , sourceEquation, logK] = additionalAqueousRows[index]!
      expect(validateReaction(record), record.id).toMatchObject({ valid: true, complete: true, charge: 0 })
      expect(record.sources?.[0]?.locator).toContain(sourceEquation)
      expect(record.conditions?.[0]).toContain(logK)
      expect([...record.reactants, ...record.products].every(({ phase }) => phase === 'aq' || phase === 'l')).toBe(true)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
    }
  })

  it('excludes phase aliases, forward/reverse forms and water-normalized duplicates', () => {
    const ids = new Set(reviewedAdditionalEquations.map(({ id }) => id))
    const signatures = new Set(reviewedAdditionalEquations.map(compositionSignature))
    expect(ids.size).toBe(20)
    expect(signatures.size).toBe(20)
    expect(referenceReactions.filter(({ id }) => ids.has(id))).toHaveLength(20)
    for (const record of [...referenceReactions, ...candidateReactions, ...playableScenes.map(({ reaction }) => reaction)]) {
      if (!ids.has(record.id)) expect(signatures.has(compositionSignature(record)), record.id).toBe(false)
    }
  })
})
