import { describe, expect, it } from 'vitest'
import { condensationOptions, condensationState, defaultPolymerInput, polymerCsv, polymerLimits, vinylOptions, vinylState } from './polymerModel'

const zero = { C: 0, H: 0, Cl: 0, N: 0, O: 0 }

describe('polymer structure and finite-chain accounting', () => {
  it('keeps the repeat-fragment total independent of hypothetical end hydrogens', () => {
    const state = vinylState('chloroethene', 4, 0.75)
    expect(state).toMatchObject({ units: 3, unjoined: 1, links: 2, doubleBondsConsumed: 3, formula: 'C₆H₉Cl₃',
      hypotheticalHydrogenCapped: 'C₆H₁₁Cl₃', atomResidual: zero })
    expect(vinylState('ethene', 4, 0)).toMatchObject({ units: 0, unjoined: 4, links: 0, formula: '—' })
    expect(vinylState('styrene', 4, 1).formula).toBe('C₃₂H₃₂')
    expect(vinylState('propene', 4, 1).formula).toBe('C₁₂H₂₄')
  })

  it('distinguishes an alternating PET repeat from the finite molecule and accounts for the two ends', () => {
    const begin = condensationState('pet', 3, 0)
    expect(begin).toMatchObject({ links: 0, water: 0, leftEnd: '–OH', rightEnd: '–OH', formula: 'C₂H₆O₂' })
    const afterOne = condensationState('pet', 3, 1 / 5)
    expect(afterOne).toMatchObject({ links: 1, water: 1, rightEnd: '–COOH', formula: 'C₁₀H₁₀O₅' })
    const afterTwo = condensationState('pet', 3, 2 / 5)
    expect(afterTwo).toMatchObject({ links: 2, water: 2, rightEnd: '–OH', formula: 'C₁₂H₁₄O₆' })
    const end = condensationState('pet', 3, 1)
    expect(end).toMatchObject({ links: 5, water: 5, leftEnd: '–OH', rightEnd: '–COOH', formula: 'C₃₀H₂₆O₁₃' })
    expect(end.stock.map(({ unjoined }) => unjoined)).toEqual([0, 0])
  })

  it('retains amino and carboxyl ends in a linear glycine trimer', () => {
    const end = condensationState('peptide', 3, 1)
    expect(end).toMatchObject({ links: 2, water: 2, leftEnd: '–NH₂', rightEnd: '–COOH', formula: 'C₆H₁₁N₃O₄' })
    expect(end.chain).toHaveLength(3)
  })

  it('conserves every element at every discrete stage for each supported input', () => {
    for (const vinyl of vinylOptions) {
      for (let count = polymerLimits.vinyl.min; count <= polymerLimits.vinyl.max; count++) {
        for (let step = 0; step <= count; step++) {
          expect(vinylState(vinyl, count, step / count).atomResidual).toEqual(zero)
        }
      }
    }
    for (const condensation of condensationOptions) {
      for (let count = polymerLimits.condensation.min; count <= polymerLimits.condensation.max; count++) {
        const { stepLimit } = condensationState(condensation, count, 0)
        for (let step = 0; step <= stepLimit; step++) {
          const state = condensationState(condensation, count, step / stepLimit)
          expect(state.atomResidual).toEqual(zero)
          expect(state.water).toBe(state.chain.length - 1)
          expect(state.stock.every(({ unjoined }) => unjoined >= 0)).toBe(true)
        }
      }
    }
  })

  it('exports the computed phases and the teaching references', () => {
    const csv = polymerCsv(defaultPolymerInput)
    expect(csv.charCodeAt(0)).toBe(0xFEFF)
    expect(csv).toContain('加聚,4,3,0,0,C₈H₁₆,0,0,0,0,0')
    expect(csv).toContain('缩聚,6,5,5,乙二醇 0 / 对苯二甲酸 0,C₃₀H₂₆O₁₃,0,0,0,0,0')
    expect(csv).toContain('31-4-step-growth-polymers')
  })
})
