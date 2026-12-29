import { describe, expect, it } from 'vitest'
import { planSulfurCatalysis, sulfurThermodynamics } from './sulfurCatalysisModel'

const input = { temperature: 750, dioxide: 24, oxygen: 12, multiplier: 4 }

describe('ideal sulfur dioxide oxidation with a shared equilibrium', () => {
  it('computes an exothermic net using both oxygen fits', () => {
    const near = sulfurThermodynamics(699.999)
    const later = sulfurThermodynamics(700.001)
    expect(near.enthalpy).toBeLessThan(-190)
    expect(Math.abs(near.enthalpy - later.enthalpy)).toBeLessThan(.02)
    expect(sulfurThermodynamics(600).equilibriumConstant).toBeGreaterThan(sulfurThermodynamics(900).equilibriumConstant)
  })

  it('finds Q = K inside physical bounds without changing the equilibrium for a catalyst', () => {
    const first = planSulfurCatalysis(input)
    const slow = planSulfurCatalysis({ ...input, multiplier: 1 })
    expect(first.equilibrium.extent).toBeLessThan(first.maximum)
    expect(first.equilibrium.quotient / first.equilibrium.equilibriumConstant).toBeCloseTo(1, 9)
    expect(first.equilibrium).toEqual(slow.equilibrium)
    expect(first.pointAt(1, true).trioxide).toBeGreaterThan(first.pointAt(1, false).trioxide)
    expect(first.pointAt(1, true).trioxide).toBeLessThan(first.equilibrium.trioxide)
    expect(slow.pointAt(2, true)).toEqual(slow.pointAt(2, false))
  })

  it('conserves S and O at representative bounds and timeline samples', () => {
    for (const temperature of [500, 700, 1000]) for (const dioxide of [1, 60]) for (const oxygen of [1, 45]) {
      const plan = planSulfurCatalysis({ temperature, dioxide, oxygen, multiplier: 6 })
      expect(plan.equilibrium.quotient / plan.equilibrium.equilibriumConstant).toBeCloseTo(1, 7)
      for (const elapsed of [0, 1, 6, 12]) for (const catalyzed of [true, false]) {
        const result = plan.pointAt(elapsed, catalyzed)
        expect(Math.abs(result.sulfurResidual)).toBeLessThan(1e-10)
        expect(Math.abs(result.oxygenResidual)).toBeLessThan(1e-10)
        expect(result.leftOxygen).toBeGreaterThanOrEqual(0)
      }
    }
  })
})
