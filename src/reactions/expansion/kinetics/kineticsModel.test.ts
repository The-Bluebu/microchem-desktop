import { describe, expect, it } from 'vitest'
import { kineticAssumptions, solveFirstOrder, teachingComparison } from './kineticsModel'

describe('不可逆一级动力学', () => {
  it('recovers the reference constant and coincides with the analytic half life, rate and extent', () => {
    const model = solveFirstOrder(teachingComparison.reference)
    expect(model.rateConstantPerSecond).toBe(.05)
    expect(model.at(0).rateMolLSecond).toBeCloseTo(.02, 12)
    expect(model.halfLifeSeconds).toBeCloseTo(13.8629436112, 10)
    const halfway = model.at(model.halfLifeSeconds)
    expect(halfway.reactantMolL).toBeCloseTo(.2, 12)
    expect(halfway.productMolL).toBeCloseTo(.2, 12)
    expect(halfway.rateMolLSecond).toBeCloseTo(.01, 12)
    expect(halfway.extentMol).toBeCloseTo(.2, 12)
    expect(halfway.convertedFraction).toBeCloseTo(.5, 12)
  })

  it('increases k and reduces the half-life on warming with independent confirmation of the Arrhenius ratio', () => {
    const cooler = solveFirstOrder(teachingComparison.reference)
    const warmer = solveFirstOrder(teachingComparison.temperature)
    const energyJPerMole = kineticAssumptions.activationEnergyKJMol * 1000
    const ratio = Math.exp(energyJPerMole / kineticAssumptions.gasConstantJMolK * 15 / (300 * 315))
    expect(warmer.rateConstantPerSecond).toBeCloseTo(cooler.rateConstantPerSecond * ratio, 13)
    expect(warmer.at(0).rateMolLSecond).toBeGreaterThan(cooler.at(0).rateMolLSecond)
    expect(warmer.at(60).rateMolLSecond).toBeLessThan(cooler.at(60).rateMolLSecond)
    expect(warmer.halfLifeSeconds).toBeLessThan(cooler.halfLifeSeconds)
    expect(warmer.initialExtentLimitMol).toBe(cooler.initialExtentLimitMol)
  })

  it('doubles both concentration and instantaneous rate after doubling the initial concentration at fixed temperature', () => {
    const reference = solveFirstOrder(teachingComparison.reference)
    const concentrated = solveFirstOrder(teachingComparison.concentration)
    expect(concentrated.rateConstantPerSecond).toBe(reference.rateConstantPerSecond)
    expect(concentrated.halfLifeSeconds).toBe(reference.halfLifeSeconds)
    for (const time of [0, .001, 10, 30, 60, 120]) {
      const before = reference.at(time)
      const after = concentrated.at(time)
      expect(after.reactantMolL).toBeCloseTo(2 * before.reactantMolL, 12)
      expect(after.productMolL).toBeCloseTo(2 * before.productMolL, 12)
      expect(after.rateMolLSecond).toBeCloseTo(2 * before.rateMolLSecond, 12)
      expect(after.convertedFraction).toBe(before.convertedFraction)
    }
  })

  it('conserves the fixed total and bounds extent for all offered ranges and at extreme positive times', () => {
    for (const temperatureK of [260, 300, 350]) {
      for (const concentrationMolL of [0, .4, 1]) {
        const model = solveFirstOrder({ temperatureK, concentrationMolL })
        for (const time of [0, Number.EPSILON, 1, 120, Number.MAX_VALUE]) {
          const state = model.at(time)
          expect(state.reactantMolL + state.productMolL).toBeCloseTo(concentrationMolL, 12)
          expect(Math.abs(state.massBalanceResidualMol)).toBeLessThan(1e-12)
          expect(state.extentMol).toBeGreaterThanOrEqual(0)
          expect(state.extentMol).toBeLessThanOrEqual(model.initialExtentLimitMol)
        }
        expect(model.at(Number.MAX_VALUE).extentMol).toBe(concentrationMolL)
      }
    }
    expect(solveFirstOrder(teachingComparison.reference).at(1e-14).extentMol).toBeGreaterThan(0)
    expect(solveFirstOrder({ temperatureK: 300, concentrationMolL: 0 }).at(10).convertedFraction).toBeUndefined()
  })

  it('rejects temperatures, concentrations and times outside the specified domain', () => {
    expect(() => solveFirstOrder({ temperatureK: 259, concentrationMolL: .4 })).toThrow(RangeError)
    expect(() => solveFirstOrder({ temperatureK: 300, concentrationMolL: -1 })).toThrow(RangeError)
    expect(() => solveFirstOrder({ temperatureK: 300, concentrationMolL: NaN })).toThrow(RangeError)
    const model = solveFirstOrder(teachingComparison.reference)
    expect(() => model.at(-1)).toThrow(RangeError)
    expect(() => model.at(Infinity)).toThrow(RangeError)
  })
})
