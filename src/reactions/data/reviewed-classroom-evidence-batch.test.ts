import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedClassroomEvidenceBatch } from './reviewed-classroom-evidence-batch'
import { reactionSeeds } from './seeds'

function compositionSignature(reaction: ReactionSides, keepPhase: boolean) {
  function normalizedTerm(formula: string, coefficient: number, phase?: Term['phase']): Term {
    const { atoms, charge } = parseFormula(formula)
    return { formula, coefficient, phase: keepPhase ? phase : undefined, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
  }
  function normalize({ formula, coefficient, phase }: Term) {
    return formula === 'H₃O⁺'
      ? [normalizedTerm('H⁺', coefficient, 'aq'), normalizedTerm('H₂O', coefficient, 'l')]
      : [normalizedTerm(formula, coefficient, phase)]
  }
  const sides = { reactants: reaction.reactants.flatMap(normalize), products: reaction.products.flatMap(normalize) }
  const { issues } = validateReaction(sides)
  if (issues.length === 1 && issues[0]?.code === 'no-net-change') return null
  return reactionSignature(sides)
}

const hasElectron = ({ reactants, products }: ReactionSides) =>
  [...reactants, ...products].some(({ formula }) => formula === 'e⁻')

describe('source-reviewed classroom electrochemistry evidence', () => {
  it('pins all half-cells to their published reduction direction, voltage, and medium', () => {
    expect(reviewedClassroomEvidenceBatch).toHaveLength(20)
    for (const record of reviewedClassroomEvidenceBatch) {
      expect(validateReaction(record), record.id).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
      const allSpecies = [...record.reactants, ...record.products]
      expect(allSpecies.every(({ speciesId, phase, nameZh }) => nameZh && (speciesId === 'electron' ? phase === undefined : phase))).toBe(true)
      expect(record.reactants.filter(({ speciesId }) => speciesId === 'electron')).toHaveLength(1)
      expect(record.products.some(({ speciesId }) => speciesId === 'electron')).toBe(false)
      expect(record.sources?.[0]).toMatchObject({ kind: 'textbook', locator: expect.stringMatching(/^表 L1 · .+ · E° = [−+][0-9.]+ V/) })
      expect(record.sources?.[1]?.locator).toContain('标准氢电极')
      expect(record.conditions?.[0]).toMatch(/标准氢电极.+298 K/)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
    }
  })

  it('excludes synonyms already present as standalone records or as published equation variants', () => {
    const ownIds = new Set(reviewedClassroomEvidenceBatch.map(({ id }) => id))
    expect(ownIds.size).toBe(20)
    expect(referenceReactions.filter(({ id }) => ownIds.has(id))).toHaveLength(20)
    const records = [...referenceReactions, ...candidateReactions, ...reactionSeeds, ...playableScenes.map(({ reaction }) => reaction)]
    for (const keepPhase of [true, false]) {
      const own = new Set(reviewedClassroomEvidenceBatch.map((record) => compositionSignature(record, keepPhase)))
      expect(own.size).toBe(20)
      expect(own.has(null)).toBe(false)
      for (const record of records) {
        if (ownIds.has(record.id)) continue
        if (hasElectron(record)) expect(own.has(compositionSignature(record, keepPhase)), record.id).toBe(false)
        for (const variant of record.equationVariants ?? []) {
          const expression = typeof variant === 'string' ? variant : variant.expression
          if (!/e⁻|e-/.test(expression)) continue
          const parsed = parseEquation(expression)
          const identified = (terms: typeof parsed.reactants) => terms.map((term) => ({ ...term, speciesId: term.formula }))
          const asRecord = { reactants: identified(parsed.reactants), products: identified(parsed.products) }
          if (hasElectron(asRecord)) expect(own.has(compositionSignature(asRecord, keepPhase)), record.id + ' · ' + expression).toBe(false)
        }
      }
    }
  })

  it('keeps acidic two-electron oxygen reduction distinct from the four-electron oxygen/water half-cell', () => {
    const oxygen = reviewedClassroomEvidenceBatch.find(({ id }) => id === 'rx-reviewed-oxygen-peroxide-acid-reduction')!
    expect(oxygen.reactants.find(({ speciesId }) => speciesId === 'electron')?.coefficient).toBe(2)
    expect(oxygen.products).toMatchObject([{ speciesId: 'hydrogen-peroxide', phase: 'aq', coefficient: 1 }])
    expect(oxygen.conditions?.[0]).toContain('+0.695 V')
    const peroxide = reviewedClassroomEvidenceBatch.find(({ id }) => id === 'rx-reviewed-peroxide-water-acid-reduction')!
    expect(peroxide.products).toMatchObject([{ speciesId: 'water', phase: 'l', coefficient: 4 }])
    expect(peroxide.conditions?.[0]).toContain('+1.776 V')
  })
})
