import { describe, expect, it } from 'vitest'
import { chartCsv, computeChart, defaultChartParameters } from './chartData'

describe('ideal monoprotic weak acid titration', () => {
  it('matches reference curve anchors from the acetic acid example', () => {
    const chart = computeChart('weak-titration', defaultChartParameters('weak-titration'))
    expect(chart.points[0]!.values[0]).toBeCloseTo(2.88, 2)
    expect(chart.points.find(({ x }) => x === 12.5)?.values[0]).toBeCloseTo(4.745, 2)
    expect(chart.points.find(({ x }) => x === 25)?.values[0]).toBeCloseTo(8.72, 2)
    expect(chart.points.at(-1)?.values[0]).toBeCloseTo(12.523, 2)
    expect(chart.marker).toEqual({ x: 25, label: '计量点' })
    expect(chartCsv(chart)).toContain('/14-7-acid-base-titrations')
  })

  it('conserves the acid family and charge across parameter extremes', () => {
    const parameters = { acidVolume: 2, acid: .001, base: 1, pKa: 9.5, pKw: 13.7 }
    const chart = computeChart('weak-titration', parameters)
    for (const point of chart.points) {
      const [, , charge, acid, conjugate, mass] = point.diagnostics
      expect(Math.abs(charge!)).toBeLessThan(1e-10)
      expect(acid! + conjugate!).toBeCloseTo(parameters.acidVolume * parameters.acid / (parameters.acidVolume + point.x), 12)
      expect(Math.abs(mass!)).toBeLessThan(1e-12)
    }
  })

  it('keeps the strong acid case independent from extra unrelated weak acid parameters', () => {
    const chart = computeChart('titration', { ...defaultChartParameters('titration'), pKa: 4.745 })
    expect(chart.points.find(({ x }) => x === 25)?.values[0]).toBeCloseTo(7, 10)
    expect(chart.points[0]!.diagnostics).toHaveLength(3)
  })
})
