import { describe, expect, it } from 'vitest'
import { reactionSignature, validateReaction } from '../../core'
import {
  bridgeEquation, initialRedoxBridge, planRedoxBridge, redoxBridgeCases, redoxBridgeCheckpointSchema, redoxBridgeCsv,
} from './redoxBridgeModel'

describe('oxidation/reduction bridge', () => {
  it('links the two iron origins independently and sums their final ferrous quantities', () => {
    const initial = planRedoxBridge(initialRedoxBridge)
    expect(initial.oxidation).toMatchObject({ initial: 0, final: 2, electrons: 2, atomCount: 1 })
    expect(initial.reduction).toMatchObject({ initial: 3, final: 2, electrons: 1, atomCount: 1 })
    expect(initial).toMatchObject({ donated: 2, accepted: 1, residual: 1, minimalFactors: { oxidationFactor: 1, reductionFactor: 2 } })
    expect(initial.net).toBeUndefined()
    const result = planRedoxBridge({ ...initialRedoxBridge, reductionFactor: 2 })
    expect(bridgeEquation(result.net!)).toBe('Fe(s) + 2 Fe³⁺(aq) → 3 Fe²⁺(aq)')
    expect(validateReaction(result.net!)).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
  })

  it('keeps acid, water and the correct elemental and electronic balances in the manganese example', () => {
    const input = { ...initialRedoxBridge, example: 'acid-permanganate' as const }
    const initial = planRedoxBridge(input)
    expect(initial.reduction).toMatchObject({ initial: 7, final: 2, electrons: 5, atomCount: 1 })
    expect(initial).toMatchObject({ donated: 1, accepted: 5, residual: -4, minimalFactors: { oxidationFactor: 5, reductionFactor: 1 } })
    expect(initial.net).toBeUndefined()
    const result = planRedoxBridge({ ...input, oxidationFactor: 10, reductionFactor: 2 })
    expect(bridgeEquation(result.scaledReduction)).toBe('2 MnO₄⁻(aq) + 16 H⁺(aq) + 10 e⁻ → 2 Mn²⁺(aq) + 8 H₂O(l)')
    expect(bridgeEquation(result.net!)).toBe('2 MnO₄⁻(aq) + 10 Fe²⁺(aq) + 16 H⁺(aq) → 2 Mn²⁺(aq) + 10 Fe³⁺(aq) + 8 H₂O(l)')
    expect(bridgeEquation(result.smallestNet!)).toBe('MnO₄⁻(aq) + 5 Fe²⁺(aq) + 8 H⁺(aq) → Mn²⁺(aq) + 5 Fe³⁺(aq) + 4 H₂O(l)')
    expect(reactionSignature(result.net!, 'ordered')).toBe(reactionSignature(result.lesson.record, 'ordered'))
  })

  it('checks all bounded multipliers without exposing a proposed net equation when electrons cannot cancel', () => {
    for (const example of redoxBridgeCases) {
      const perHalf = example === 'iron-comproportionation' ? [2, 1] as const : [1, 5] as const
      for (let oxidationFactor = 1; oxidationFactor <= 10; oxidationFactor += 1) {
        for (let reductionFactor = 1; reductionFactor <= 10; reductionFactor += 1) {
          const result = planRedoxBridge({ example, oxidationFactor, reductionFactor })
          const expected = oxidationFactor * perHalf[0] - reductionFactor * perHalf[1]
          expect(validateReaction(result.scaledOxidation).valid).toBe(true)
          expect(validateReaction(result.scaledReduction).valid).toBe(true)
          expect(result.residual).toBe(expected)
          if (expected === 0) {
            expect(result.net).toBeDefined()
            expect(validateReaction(result.net!)).toMatchObject({ valid: true, atoms: {}, charge: 0 })
            expect([...result.net!.reactants, ...result.net!.products].every(({ formula }) => formula !== 'e⁻')).toBe(true)
          } else {
            expect(result.net).toBeUndefined()
          }
        }
      }
    }
  })

  it('validates restored parameters and retains source, medium, oxidation changes and the selected scale in CSV', () => {
    for (const factor of [0, 2.5, 11, Infinity]) {
      expect(redoxBridgeCheckpointSchema.safeParse({ ...initialRedoxBridge, reductionFactor: factor }).success).toBe(false)
    }
    expect(redoxBridgeCheckpointSchema.safeParse({ ...initialRedoxBridge, progress: .3 }).success).toBe(false)
    const csv = redoxBridgeCsv({ example: 'acid-permanganate', oxidationFactor: 5, reductionFactor: 1 })
    expect(csv).toContain('17-1-balancing-oxidation-reduction-reactions')
    expect(csv).toContain('5 Fe²⁺(aq) → 5 Fe³⁺(aq) + 5 e⁻')
    expect(csv).toContain('"Mn",7,2,1,1,5,0,')
    expect(redoxBridgeCsv(initialRedoxBridge)).toContain('1,1,1,"","",')
  })
})
