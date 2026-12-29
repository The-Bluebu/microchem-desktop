import { describe, expect, it } from 'vitest'
import { chartCsv } from '../../charts/chartData'
import { chlorideKsp } from '../selective/selectiveModel'
import { exchangeConstant, silverExchangeAt, silverExchangeSeries } from './silverExchangeModel'

describe('AgCl preload and iodide exchange', () => {
  it('starts with only AgCl, in its independently calculated dissolution equilibrium', () => {
    const start = silverExchangeAt(1, 0)
    expect(start.silver).toBeCloseTo(Math.sqrt(chlorideKsp), 12)
    expect(start.chlorideSolid).toBeCloseTo(.001 - Math.sqrt(chlorideKsp), 12)
    expect(start.iodideSolid).toBe(0)
    expect(start.exchangeQuotient).toBeUndefined()
  })

  it('satisfies the exchange constant while both solids coexist and removes AgCl under excess iodide', () => {
    const together = silverExchangeAt(1, .5)
    expect(together.chlorideSolid).toBeGreaterThan(0)
    expect(together.iodideSolid).toBeGreaterThan(0)
    expect(together.exchangeQuotient! / exchangeConstant).toBeCloseTo(1, 12)
    const excess = silverExchangeAt(1, 1.5)
    expect(excess.chlorideSolid).toBe(0)
    expect(excess.iodideSolid).toBeGreaterThan(.000999)
    expect(excess.chlorideSaturation).toBeLessThan(1)
    expect(excess.iodideSaturation).toBeCloseTo(1, 12)
  })

  it.each([.1, 1, 3])('conserves three elements and electric charge over the full scan at %s mmol/L', (initial) => {
    const { samples, chart } = silverExchangeSeries(initial, 2)
    for (const point of samples) {
      for (const value of [point.silverResidual, point.chlorineResidual, point.iodineResidual, point.chargeResidual]) {
        expect(Math.abs(value)).toBeLessThan(1e-12)
      }
    }
    expect(chartCsv(chart).split('\r\n').filter(Boolean)).toHaveLength(122)
    expect(chartCsv(chart)).toContain('j-solubility-products')
  })
})
