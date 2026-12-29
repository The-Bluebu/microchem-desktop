import { describe, expect, it } from 'vitest'
import { validateReaction, parseEquation } from '../../core'
import { chartCsv } from '../../charts/chartData'
import { faradayConstant } from '../water-electrolysis/waterElectrolysisModel'
import {
  defaultPlatingSettings, electroplatingChart, electroplatingCheckpointSchema, platingMetalIds, platingMetals, prepareElectroplating,
} from './electroplatingModel'

const chargePerMmolElectron = faradayConstant / 1000

describe('finite ideal electrodeposition', () => {
  it('uses balanced copper and silver reductions with the stated electron coefficients', () => {
    for (const id of platingMetalIds) {
      const { halfReaction, electronCount } = platingMetals[id]
      const parsed = parseEquation(halfReaction)
      const label = (term: typeof parsed.reactants[number]) => ({ ...term, speciesId: term.formula })
      expect(validateReaction({ reactants: parsed.reactants.map(label), products: parsed.products.map(label) })).toMatchObject({
        valid: true, complete: true, charge: 0,
      })
      expect(parsed.reactants[1]?.coefficient).toBe(electronCount)
    }
  })

  it('shows the 2:1 mole comparison for the same one-electron equivalent per silver atom', () => {
    const model = prepareElectroplating({
      ...defaultPlatingSettings, charge: 2 * chargePerMmolElectron, efficiency: 100, copperStock: 4, silverStock: 4, area: 10,
    })
    const point = model.sample(1)
    expect(point.totalElectronMmol).toBeCloseTo(2, 12)
    expect(point.copper.metalMmol).toBeCloseTo(1, 12)
    expect(point.silver.metalMmol).toBeCloseTo(2, 12)
    expect(point.copper.mass).toBeCloseTo(63.546, 12)
    expect(point.silver.mass).toBeCloseTo(215.736, 12)
    expect(point.copper.thickness).toBeCloseTo(7.0921875, 8)
    expect(point.silver.thickness).toBeCloseTo(20.5462857142857, 8)
  })

  it('clips to finite inventory and accounts separately for the specified efficiency and inventory cap', () => {
    const model = prepareElectroplating(defaultPlatingSettings)
    const point = model.sample(1)
    expect(point.silver.metalMmol).toBe(1.2)
    expect(point.silver.ionsLeftMmol).toBe(0)
    expect(point.silver.efficiencyLossCharge).toBeCloseTo(52, 10)
    expect(point.silver.depositionCharge).toBeCloseTo(1.2 * chargePerMmolElectron, 10)
    expect(point.silver.stockLossCharge).toBeCloseTo(208 - 1.2 * chargePerMmolElectron, 10)
    expect(point.copper.metalMmol).toBeCloseTo(104 / chargePerMmolElectron, 10)
    expect(point.copper.stockLossCharge).toBeCloseTo(0, 10)
    expect(model.stockLimitCharge('silver')).toBeCloseTo(1.2 * chargePerMmolElectron / .8, 10)
    expect(model.stockLimitCharge('copper')).toBeGreaterThan(defaultPlatingSettings.charge)
  })

  it('preserves all charge and all tracked ions at extremes and while playing', () => {
    for (const efficiency of [0, 20, 100]) for (const stock of [0, .1, 6]) {
      const model = prepareElectroplating({
        ...defaultPlatingSettings, efficiency, copperStock: stock, silverStock: 6 - stock, charge: 400,
      })
      for (const progress of [0, .25, .82, 1]) {
        const point = model.sample(progress)
        for (const id of platingMetalIds) {
          expect(Math.abs(point[id].chargeResidual)).toBeLessThan(1e-10)
          expect(Math.abs(point[id].inventoryResidual)).toBeLessThan(1e-10)
          expect(point[id].metalMmol).toBeGreaterThanOrEqual(0)
          expect(point[id].ionsLeftMmol).toBeGreaterThanOrEqual(0)
        }
      }
    }
    const none = prepareElectroplating({ ...defaultPlatingSettings, efficiency: 0 })
    expect(none.stockLimitCharge('copper')).toBeNull()
    expect(none.sample(1).copper).toMatchObject({ mass: 0, thickness: 0, efficiencyLossCharge: 260 })
  })

  it('uses area only for the geometric estimate and preserves the first finite-stock break in CSV', () => {
    const normal = prepareElectroplating(defaultPlatingSettings).sample(1)
    const doubled = prepareElectroplating({ ...defaultPlatingSettings, area: 24 }).sample(1)
    expect(doubled.copper.mass).toBe(normal.copper.mass)
    expect(doubled.copper.thickness).toBeCloseTo(normal.copper.thickness / 2, 10)
    const settings = { ...defaultPlatingSettings, view: 'thickness' } as const
    const model = prepareElectroplating(settings)
    const chart = electroplatingChart(settings, model)
    expect(chart.points.find(({ x }) => Math.abs(x - model.stockLimitCharge('silver')!) < 1e-10)?.values[1]).toBeCloseTo(normal.silver.thickness, 10)
    const contents = chartCsv(chart)
    for (const field of ['μm', '库存上限未计入电荷', 'https://periodic-table.rsc.org/element/47/silver', 'https://physics.nist.gov/']) {
      expect(contents).toContain(field)
    }
  })

  it('rejects unsafe numeric checkpoint values and an inconsistent model selector', () => {
    expect(electroplatingCheckpointSchema.safeParse({ ...defaultPlatingSettings, area: 0 }).success).toBe(false)
    expect(electroplatingCheckpointSchema.safeParse({ ...defaultPlatingSettings, view: 'voltage' }).success).toBe(false)
    expect(() => prepareElectroplating(defaultPlatingSettings).sample(1.01)).toThrow(RangeError)
  })
})
