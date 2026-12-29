import { describe, expect, it } from 'vitest'
import { termKey } from '../../core'
import { exampleReadingCase, readCase, readingEquation, readingPlan } from './unknownReactionModel'

describe('user-led reaction reading model', () => {
  it('loads the sourced three-reactant net and computes its controlled extent', () => {
    const plan = readingPlan(exampleReadingCase)
    expect(plan.record.reactants).toHaveLength(3)
    expect(plan.full.maxExtent).toBe(4)
    expect(plan.full.limitingSpecies).toEqual([termKey(plan.record.reactants[0]!)])
    expect(plan.pointAt(0).amounts[termKey(plan.terms[4]!)]).toBe(0)
    expect(plan.pointAt(.4)).toMatchObject({ extent: 2, admitted: 4, unfed: 6 })
    expect(plan.pointAt(.8)).toMatchObject({ extent: 4, admitted: 8, unfed: 2 })
    expect(plan.pointAt(.8).limitingSpecies).toEqual([termKey(plan.terms[0]!), termKey(plan.terms[1]!)])
    expect(plan.pointAt(.9).amounts[termKey(plan.record.reactants[1]!)]).toBe(1)
    expect(plan.pointAt(1).amounts[termKey(plan.terms[4]!)]).toBe(8)
  })

  it('separates the oxide curves of progressive feed and fractional batch at the same model progress', () => {
    const batch = readingPlan({ ...exampleReadingCase, strategy: 'batch' })
    const fed = readingPlan(exampleReadingCase)
    expect(batch.pointAt(.8).extent).toBeCloseTo(3.2, 12)
    expect(fed.pointAt(.8).extent).toBe(4)
    expect(batch.pointAt(1).amounts).toEqual(fed.pointAt(1).amounts)
  })

  it('refuses unbalanced, reversible, repeated and incomplete electrochemical net inputs', () => {
    expect(() => readingEquation('Zn + MnO₂ + H₂O → ZnO + 2 MnOOH', '失衡')).toThrow()
    expect(() => readingEquation('2 NO₂ ⇌ N₂O₄', '可逆')).toThrow(/可逆平衡/)
    expect(() => readingEquation('Zn → Zn²⁺ + 2 e⁻', '半式')).toThrow(/外路电子/)
    expect(() => readingEquation('H₂ + H2 + O₂ → 2 H₂O', '重复')).toThrow(/同类项/)
  })

  it('validates saved case shape, observations and inventory before calculation', () => {
    const input = { ...exampleReadingCase, progress: .75, measured: { amount: 7.6, progress: .75, note: '假设一组独立观测' } }
    expect(readCase(JSON.parse(JSON.stringify(input))).setup).toEqual(input)
    expect(() => readCase({ ...input, stock: [4, 10] })).toThrow(/不匹配/)
    expect(() => readCase({ ...input, fedReactant: 4 })).toThrow(/不匹配/)
    expect(() => readCase({ ...input, measured: { amount: -1, progress: .5, note: '' } })).toThrow()
  })
})
