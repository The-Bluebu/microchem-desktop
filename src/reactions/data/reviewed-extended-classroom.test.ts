import { describe, expect, it } from 'vitest'
import { parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedExtendedClassroom, supersededExtendedClassroomSeeds } from './reviewed-extended-classroom'
import { reactionSeeds } from './seeds'

function compositionSignature(reaction: ReactionSides) {
  const label = (formula: string, coefficient: number): Term => {
    const { atoms, charge } = parseFormula(formula)
    return { speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]), formula, coefficient }
  }
  const normalize = ({ formula, coefficient }: Term): Term[] => formula === 'H₃O⁺'
    ? [label('H⁺', coefficient), label('H₂O', coefficient)]
    : [label(formula, coefficient)]
  return reactionSignature({ reactants: reaction.reactants.flatMap(normalize), products: reaction.products.flatMap(normalize) })
}

describe('扩展课堂反应来源与独立性', () => {
  it('contains 20 new balanced records with locatable sources and explicit terms', () => {
    expect(reviewedExtendedClassroom).toHaveLength(20)
    for (const record of reviewedExtendedClassroom) {
      expect(validateReaction(record), record.id).toMatchObject({ valid: true, complete: true, charge: 0 })
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect([...record.reactants, ...record.products].every((term) => term.phase && term.nameZh)).toBe(true)
      expect(record.conditions?.[0]).toBeTruthy()
      expect(record.limitations?.[0]).toBeTruthy()
      expect(record.sources?.[0]).toMatchObject({
        locator: expect.stringMatching(/\S/),
        url: expect.stringMatching(/^https:\/\/(?:wwwbrr\.cr\.usgs\.gov|openstax\.org)\//),
      })
    }
  })

  it('does not multiply crystal variants or already reviewed transformations', () => {
    const ids = new Set(reviewedExtendedClassroom.map(({ id }) => id))
    const signatures = new Set(reviewedExtendedClassroom.map(compositionSignature))
    expect(ids.size).toBe(20)
    expect(signatures.size).toBe(20)
    for (const record of [...referenceReactions, ...playableScenes.map(({ reaction }) => reaction)]) {
      if (!ids.has(record.id)) expect(signatures.has(compositionSignature(record)), record.id).toBe(false)
    }
    const matchedSeeds = reactionSeeds.filter((record) => signatures.has(compositionSignature(record))).map(({ id }) => id)
    expect(new Set(matchedSeeds)).toEqual(supersededExtendedClassroomSeeds)
  })

  it('preserves source reaction direction, sample published constants and phase identity', () => {
    const byId = (suffix: string) => reviewedExtendedClassroom.find(({ id }) => id === 'rx-reviewed-' + suffix)!
    expect(byId('quartz-orthosilicic-acid')).toMatchObject({
      reversible: true, conditions: [expect.stringContaining('−3.980')],
      reactants: [expect.objectContaining({ speciesId: 'quartz', phase: 's' }), expect.objectContaining({ coefficient: 2, phase: 'l' })],
    })
    expect(byId('vivianite-dissolution').products).toContainEqual(expect.objectContaining({ formula: 'H₂O', coefficient: 8, phase: 'l' }))
    expect(byId('calcium-sulfate-aqueous-association')).toMatchObject({
      reversible: true, conditions: [expect.stringContaining('2.300')],
      products: [expect.objectContaining({ formula: 'CaSO₄', phase: 'aq' })],
    })
    expect(byId('cobalt-ii-hydroxide-net-precipitation')).toMatchObject({ reversible: false, modelKind: 'stoichiometry' })
  })
})
