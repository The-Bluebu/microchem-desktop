import { describe, expect, it } from 'vitest'
import { validateReaction } from '../../core'
import { flagships } from '../../data/flagships'
import {
  defaultDimerInput, dimerBaseline, dimerChart, dimerConstant, dimerReactionEnthalpy, dimerReactionEntropy,
  dimerSamples, planDimer, solveDimer,
} from './nitrogenDimerModel'

describe('ideal nitrogen dioxide dimerization', () => {
  it('retains a balanced reversible gas net and both independent thermochemical source rows', () => {
    const reaction = flagships.find(({ reaction }) => reaction.id === 'rx-no2-dimer-equilibrium')!.reaction
    expect(validateReaction(reaction)).toMatchObject({ valid: true, complete: true, charge: 0 })
    expect(reaction.reversible).toBe(true)
    expect([...reaction.reactants, ...reaction.products].map((item) => item.phase)).toEqual(['g', 'g'])
    expect(reaction.sources?.filter(({ kind }) => kind === 'data')).toHaveLength(2)
    expect(dimerReactionEnthalpy).toBeCloseTo(-57.12, 8)
    expect(dimerReactionEntropy).toBeCloseTo(-175.70, 8)
    expect(dimerConstant(298.15)).toBeCloseTo(6.7537, 4)
  })

  it('holds amounts across the compression instant while doubling both partial pressures', () => {
    const plan = planDimer(defaultDimerInput)
    expect(plan.instant.monomerMmol).toBe(plan.baseline.monomerMmol)
    expect(plan.instant.dimerMmol).toBe(plan.baseline.dimerMmol)
    expect(plan.instant.monomerBar / plan.baseline.monomerBar).toBeCloseTo(2, 12)
    expect(plan.instant.dimerBar / plan.baseline.dimerBar).toBeCloseTo(2, 12)
    expect(plan.instant.quotient / plan.equilibrium.constant).toBeCloseTo(.5, 12)
    expect(plan.equilibrium.dimerMmol).toBeGreaterThan(plan.baseline.dimerMmol)
    expect(plan.direction).toBe('forward')
    expect(plan.equilibrium.monomerConcentration).toBeGreaterThan(plan.baseline.monomerConcentration)
  })

  it('uses the new temperature in both K and the fixed-amount instant', () => {
    const warm = planDimer({ ...defaultDimerInput, ...dimerBaseline, kelvin: 323.15 })
    expect(warm.equilibrium.constant).toBeLessThan(warm.baseline.constant)
    expect(warm.instant.monomerMmol).toBe(warm.baseline.monomerMmol)
    expect(warm.instant.totalBar / warm.baseline.totalBar).toBeCloseTo(323.15 / 298.15, 12)
    expect(warm.direction).toBe('reverse')
    expect(warm.equilibrium.monomerMmol).toBeGreaterThan(warm.baseline.monomerMmol)
    expect(planDimer({ ...defaultDimerInput, ...dimerBaseline }).direction).toBe('unchanged')
  })

  it('preserves the inventory and reaches Q=K at bounds and interior settings', () => {
    for (const kelvin of [285, 298.15, 313.3, 345]) {
      for (const volume of [1.5, 3, 7]) {
        for (const nitrogenMmol of [5, 30, 50]) {
          const input = { nitrogenMmol, kelvin, volume }
          const plan = planDimer(input)
          expect(plan.equilibrium.quotient / plan.equilibrium.constant).toBeCloseTo(1, 12)
          const qValues = Array.from({ length: 21 }, (_, index) => {
            const state = plan.pointAt(index / 20)
            expect(Math.abs(state.nitrogenResidual)).toBeLessThan(1e-11)
            expect(state.monomerBar).toBeGreaterThan(0)
            expect(state.dimerBar).toBeGreaterThan(0)
            return Math.abs(Math.log(state.quotient / plan.equilibrium.constant))
          })
          expect(qValues.every((value, index) => index === 0 || value <= qValues[index - 1]! + 1e-11)).toBe(true)
        }
      }
    }
    expect(() => solveDimer({ ...defaultDimerInput, kelvin: 0 })).toThrow(RangeError)
  })

  it('publishes the 101 points and current mass-action diagnostics through the chart adapter', () => {
    const plan = planDimer(defaultDimerInput)
    const chart = dimerChart(defaultDimerInput, plan)
    expect(chart.points).toHaveLength(dimerSamples + 1)
    expect(chart.points[0]?.values).toEqual([plan.instant.monomerMmol, plan.instant.dimerMmol])
    expect(chart.points.at(-1)?.diagnostics[5]).toBeCloseTo(0, 12)
    expect(chart.preset.assumptions).toContain('C10544726')
  })
})
