import { describe, expect, it } from 'vitest'
import {
  chlorideKsp, firstSaturation, iodideKsp, presets, renderSelectiveCsv, selectiveSweep, simultaneousThresholdTolerance, solveSelectivePrecipitation,
} from './selectiveModel'

describe('two ideal silver-halide precipitation equilibria', () => {
  it('matches the one-salt equivalence solution without an iodine feed', () => {
    const total = .001
    const solution = solveSelectivePrecipitation(total, 0, total)
    const dissolved = Math.sqrt(chlorideKsp)
    expect(solution.silver).toBeCloseTo(dissolved, 15)
    expect(solution.chloride.dissolved).toBeCloseTo(dissolved, 15)
    expect(solution.chloride.solid).toBeCloseTo(total - dissolved, 15)
    expect(solution.iodide.saturation).toBe(0)
    expect(solution.onsets).toHaveLength(1)
  })

  it('places only AgI in the intermediate region and preserves AgCl undersaturation', () => {
    const { chloride, iodide } = presets[0].parameters
    const solution = solveSelectivePrecipitation(chloride, iodide, iodide / 2)
    expect(solution.onsets.map(({ phase }) => phase)).toEqual(['AgI', 'AgCl'])
    expect(solution.onsets[0]?.silverFree).toBeCloseTo(iodideKsp / iodide, 24)
    expect(solution.onsets[1]?.silverTotal).toBeCloseTo(chlorideKsp / chloride + iodide - iodideKsp / (chlorideKsp / chloride), 13)
    expect(solution.chloride.solid).toBe(0)
    expect(solution.chloride.saturation).toBeLessThan(1)
    expect(solution.iodide.state).toBe('solid')
    expect(solution.iodide.saturation).toBeCloseTo(1, 12)
  })

  it('reverses the order for trace iodine and reports a coincident both-saturated boundary when thresholds match', () => {
    const changed = selectiveSweep(presets[2].parameters)
    expect(changed.onsets.map(({ phase }) => phase)).toEqual(['AgCl', 'AgI'])
    const inBetween = changed.sample((changed.onsets[0]!.progress + changed.onsets[1]!.progress) * .5)
    expect(inBetween.state.chloride.state).toBe('solid')
    expect(inBetween.state.iodide.state).toBe('unsaturated')
    const coincident = selectiveSweep(presets[1].parameters)
    expect(coincident.onsets[0]?.silverTotal).toBeCloseTo(coincident.onsets[1]!.silverTotal, 20)
    const threshold = coincident.sample(coincident.onsets[0]!.progress)
    expect(threshold.state.chloride.state).toBe('boundary')
    expect(threshold.state.iodide.state).toBe('boundary')
    expect(threshold.state.chloride.solid + threshold.state.iodide.solid).toBeLessThan(1e-16)
    const after = coincident.sample(coincident.onsets[0]!.progress + .001)
    expect(after.state.chloride.state).toBe('solid')
    expect(after.state.iodide.state).toBe('solid')
  })

  it('classifies independently calculated thresholds and keeps the numerical tie tolerance separate from the phase model', () => {
    const expected = [
      { label: 'AgI', iodideFree: 2.5e-13 }, { label: 'simultaneous', iodideFree: 1.6e-7 }, { label: 'AgCl', iodideFree: 1.5e-6 },
    ] as const
    for (const [index, { parameters }] of presets.entries()) {
      const { label, iodideFree } = expected[index]!
      const curve = selectiveSweep(parameters)
      expect(firstSaturation(curve.onsets)).toBe(label)
      expect(curve.onsets.find(({ phase }) => phase === 'AgCl')?.silverFree).toBeCloseTo(1.6e-7, 20)
      expect(curve.onsets.find(({ phase }) => phase === 'AgI')?.silverFree).toBeCloseTo(iodideFree, 20)
      const earlier = curve.onsets[0]!
      const exact = curve.sample(earlier.progress).state
      expect(exact.silverTotal).toBe(earlier.silverTotal)
      expect(exact.silver).toBe(earlier.silverFree)
      expect(exact.chloride.solid + exact.iodide.solid).toBe(0)
    }
    const tied = presets[1].parameters
    const justInside = selectiveSweep({ ...tied, iodide: tied.iodide * (1 + simultaneousThresholdTolerance / 2) })
    const justOutside = selectiveSweep({ ...tied, iodide: tied.iodide * (1 + simultaneousThresholdTolerance * 2) })
    expect(firstSaturation(justInside.onsets)).toBe('simultaneous')
    expect(justInside.onsets[0]?.silverFree).not.toBe(justInside.onsets[1]?.silverFree)
    expect(firstSaturation(justOutside.onsets)).toBe('AgI')
    expect(firstSaturation(selectiveSweep({ ...tied, iodide: 0 }).onsets)).toBeUndefined()
  })

  it('reconstructs a known coexistence state from independent finite totals', () => {
    const silver = 1e-4
    const chloride = .001
    const iodide = .0006
    const silverTotal = silver + chloride + iodide - chlorideKsp / silver - iodideKsp / silver
    const solution = solveSelectivePrecipitation(chloride, iodide, silverTotal)
    expect(solution.silver).toBeCloseTo(silver, 15)
    expect(solution.chloride.state).toBe('solid')
    expect(solution.iodide.state).toBe('solid')
    expect(solution.chloride.q).toBeCloseTo(chlorideKsp, 20)
    expect(solution.iodide.q).toBeCloseTo(iodideKsp, 26)
    expect(solution.sodium).toBe(chloride + iodide)
    expect(solution.nitrate).toBe(silverTotal)
  })

  it('closes material, spectator charge and saturation complementarity across the supported regimes', () => {
    for (const { parameters } of presets) {
      const curve = selectiveSweep(parameters)
      expect(curve.sample(0).state.silverTotal).toBe(0)
      expect(curve.sample(1).state.silverTotal).toBe(curve.limit)
      for (const { state } of curve.points) {
        expect(Math.abs(state.silverResidual)).toBeLessThan(5e-17)
        expect(Math.abs(state.chargeResidual)).toBeLessThan(5e-17)
        for (const phase of [state.chloride, state.iodide]) {
          expect(Math.abs(phase.massResidual)).toBeLessThan(1e-17)
          expect(phase.solid).toBeGreaterThanOrEqual(0)
          expect(phase.saturation).toBeLessThan(1 + 1e-12)
          if (phase.state === 'solid') expect(phase.saturation).toBeCloseTo(1, 11)
        }
      }
    }
  })

  it('handles absent parts and bounded trace inputs without silent overflow', () => {
    const sweep = selectiveSweep({ chloride: .001, iodide: 1e-15, silverEquivalents: .25 })
    expect(sweep.onsets[1]?.progress).toBeGreaterThan(1)
    expect(sweep.sample(1).state.iodide.state).toBe('unsaturated')
    expect(() => selectiveSweep({ chloride: .001, iodide: 1e-20, silverEquivalents: .25 })).toThrow()
    expect(() => selectiveSweep({ chloride: .011, iodide: .001, silverEquivalents: .25 })).toThrow()
    expect(() => selectiveSweep({ chloride: .001, iodide: .001, silverEquivalents: 3.001 })).toThrow()
    expect(() => solveSelectivePrecipitation(0, 0, 0)).toThrow()
    expect(() => solveSelectivePrecipitation(.001, .001, NaN)).toThrow()
  })

  it('exports constants, phase state quantities, and sampled rows with reproducible endpoints', () => {
    const parameters = presets[0].parameters
    const sweep = selectiveSweep(parameters)
    const csv = renderSelectiveCsv(parameters, sweep)
    const data = csv.split('\r\n').filter((row) => /^\d/.test(row))
    expect(data.length).toBeGreaterThan(150)
    expect(data[0]?.split(',').slice(0, 3)).toEqual(['0', '0', '0'])
    expect(Number(data.at(-1)?.split(',')[1])).toBeCloseTo(sweep.limit, 14)
    expect(csv).toContain('j-solubility-products')
    expect(csv).toContain('AgI Qsp/Ksp')

    const evidence = renderSelectiveCsv(parameters, sweep, { prediction: 'AgCl', reason: 'constant' })
    expect(evidence).toContain('学生预判,AgCl 先到饱和\r\n预判依据,只比较两种盐的 Ksp')
    expect(evidence).toContain('计算核对,AgI 先到饱和')
    expect(evidence).toContain('边界物种,临界游离 Ag⁺ mol/L,临界总银 mol/L,扫描范围内')
  })
})
