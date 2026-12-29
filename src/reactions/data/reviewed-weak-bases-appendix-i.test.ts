import { playableScenes } from './playable-scenes'
import { describe, expect, it } from 'vitest'
import { parseFormula, validateReaction } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { reviewedWeakBasesAppendixI } from './reviewed-weak-bases-appendix-i'

const appendixI = 'https://openstax.org/books/chemistry-2e/pages/i-ionization-constants-of-weak-bases'

describe('OpenStax Appendix I weak base ionization constants', () => {
  it('keeps the three tabulated weak bases as reviewed references', () => {
    expect(reviewedWeakBasesAppendixI).toHaveLength(3)
    const referenced = [...referenceReactions, ...playableScenes.map(scene => scene.reaction)]
    const candidates = new Set(candidateReactions.map(({ id }) => id))
    for (const record of reviewedWeakBasesAppendixI) {
      const matches = referenced.filter(r => r.id === record.id)
      expect(matches).toHaveLength(1)
      expect(matches[0]).toMatchObject({ reactants: record.reactants, products: record.products, reviewState: record.reviewState })
      expect(matches[0]?.sources).toEqual(expect.arrayContaining([...(record.sources ?? [])]))
      expect(candidates.has(record.id), record.id).toBe(false)
    }
  })

  it('keeps every ionization balanced and cited with its Kb', () => {
    for (const record of reviewedWeakBasesAppendixI) {
      const validity = validateReaction(record)
      expect(validity.valid, record.id + ' ' + JSON.stringify(validity)).toBe(true)
      expect(validity.complete, record.id).toBe(true)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.sources?.[0]?.url).toBe(appendixI)
      expect(record.conditions?.[0]).toContain('Kb = ')
      // Every row produces exactly one hydroxide from one water molecule.
      expect(record.reactants.find(({ formula }) => formula === 'H₂O')?.coefficient).toBe(1)
      expect(record.products.find(({ formula }) => formula === 'OH⁻')?.coefficient).toBe(1)
    }
  })

  it('preserves the tabulated Kb magnitudes and the amine identities', () => {
    const byId = new Map(reviewedWeakBasesAppendixI.map((record) => [record.id, record]))
    expect(byId.get('rx-reviewed-weak-base-dimethylamine')?.conditions?.[0]).toContain('5.9×10⁻⁴')
    expect(byId.get('rx-reviewed-weak-base-aniline')?.conditions?.[0]).toContain('4.3×10⁻¹⁰')
    for (const record of reviewedWeakBasesAppendixI) {
      const conjugate = record.products[0]!
      expect(parseFormula(conjugate.formula).charge, record.id).toBe(1)
    }
  })
})