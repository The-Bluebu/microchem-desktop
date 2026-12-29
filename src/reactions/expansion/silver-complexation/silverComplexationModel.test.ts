import { describe, expect, it } from 'vitest'
import { chartCsv } from '../../charts/chartData'
import {
  defaultSilverInputs, silverCompetitionSeries, silverComplexationConstants, solveSilverCompetition,
} from './silverComplexationModel'

const nearDefault = (patch: Partial<typeof defaultSilverInputs> = {}) => solveSilverCompetition({ ...defaultSilverInputs, ...patch })

describe('competitive silver equilibrium', () => {
  it('has no solid without chloride, then precipitates and redissolves at high chloride when its complex is enabled', () => {
    const start = nearDefault({ chlorideMillimolar: 0 })
    const solid = nearDefault()
    const redissolved = nearDefault({ chlorideMillimolar: 60 })
    const suppressed = nearDefault({ chlorideMillimolar: 60, includeChlorideComplex: false })

    expect(start.freeSilver * 1e6).toBeCloseTo(1, 12)
    expect(start.solid).toBe(0)
    expect(solid.phase).toBe('solid')
    expect(solid.solid * 1e6).toBeGreaterThan(.8)
    expect(redissolved.phase).toBe('unsaturated')
    expect(redissolved.solid).toBe(0)
    expect(redissolved.silverChloride * 1e6).toBeGreaterThan(.99)
    expect(suppressed.silverChloride).toBe(0)
    expect(suppressed.solid * 1e6).toBeGreaterThan(.99)
  })

  it('dissolves solid by transferring silver into the ammonia complex and debits both bound ligands', () => {
    const noAmmonia = nearDefault()
    const partial = nearDefault({ ammoniaMillimolar: .2 })
    const enough = nearDefault({ ammoniaMillimolar: 4 })
    const totalAmmonia = 4e-3

    expect(partial.solid).toBeLessThan(noAmmonia.solid)
    expect(partial.solid).toBeGreaterThan(0)
    expect(partial.silverAmmonia).toBeGreaterThan(0)
    expect(partial.silverChloride).toBeGreaterThan(0)
    expect(enough.phase).toBe('unsaturated')
    expect(enough.silverAmmonia * 1e6).toBeGreaterThan(.98)
    expect(enough.freeAmmonia).toBeLessThan(totalAmmonia)
    expect(enough.freeAmmonia + 2 * enough.silverAmmonia).toBeCloseTo(totalAmmonia, 15)
  })

  it('matches the pure ionic saturation threshold and stays continuous across phase onset', () => {
    const threshold = silverComplexationConstants.chlorideKsp / 1e-6 * 1e3
    const withChloride = (chlorideMillimolar: number) => nearDefault({ chlorideMillimolar, includeChlorideComplex: false })
    const below = withChloride(threshold - 1e-6)
    const boundary = withChloride(threshold)
    const above = withChloride(threshold + 1e-6)
    expect(below.phase).toBe('unsaturated')
    expect(boundary.phase).toBe('boundary')
    expect(boundary.saturation).toBeCloseTo(1, 13)
    expect(above.phase).toBe('solid')
    expect(above.solid).toBeLessThan(1e-11)
    expect(above.saturation).toBeCloseTo(1, 13)
  })

  it('preserves all finite balances and mass actions at degenerate limits and across a parameter grid', () => {
    const { chlorideKsp, diamminesilver, dichloridoargentate } = silverComplexationConstants
    for (const silverMicromolar of [0, 1e-8, .2, 1, 5, 15]) {
      for (const chlorideMillimolar of [0, 1e-8, .01, .1, .2, 4, 10, 60]) {
        for (const ammoniaMillimolar of [0, 1e-8, .01, .3, 4, 80]) {
          for (const includeChlorideComplex of [false, true]) {
            const point = solveSilverCompetition({ silverMicromolar, chlorideMillimolar, ammoniaMillimolar, includeChlorideComplex })
            const { solid, freeSilver, freeChloride, freeAmmonia, silverAmmonia, silverChloride, balances, saturation } = point
            expect([solid, freeSilver, freeChloride, freeAmmonia, silverAmmonia, silverChloride].every((value) =>
              Number.isFinite(value) && value >= 0)).toBe(true)
            expect(Math.max(...Object.values(balances).map(Math.abs))).toBeLessThan(2e-16)
            expect(silverAmmonia).toBeCloseTo(diamminesilver * freeSilver * freeAmmonia ** 2, 17)
            expect(silverChloride).toBeCloseTo((includeChlorideComplex ? dichloridoargentate : 0) * freeSilver * freeChloride ** 2, 17)
            expect(freeSilver * freeChloride).toBeLessThanOrEqual(chlorideKsp * (1 + 1e-14))
            if (solid > 1e-18) expect(saturation).toBeCloseTo(1, 13)
          }
        }
      }
    }
  })

  it('includes the precise base inventory and puts the computed data and both sources in CSV', () => {
    const { chart, positions, samples } = silverCompetitionSeries({ ...defaultSilverInputs, chlorideMillimolar: 3.77 }, 'chloride')
    expect(positions).toContain(3.77)
    expect(chart.points).toHaveLength(samples.length)
    expect(chart.points[positions.indexOf(3.77)]!.values[0]).toBeGreaterThan(.8)
    const csv = chartCsv(chart)
    expect(csv.includes('表 J1 · AgCl(s) 的溶度积（25 °C）')).toBe(true)
    expect(csv).toContain('j-solubility-products')
    expect(csv).toContain('k-formation-constants-for-complex-ions')
    expect(csv).toContain(',"银库存余差（mol/L）","氯库存余差（mol/L）","氨库存余差（mol/L）","电荷余差（mol/L）"')
  })
})
