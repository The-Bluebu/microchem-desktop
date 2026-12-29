import { describe, expect, it } from 'vitest'
import { compareCopperNitrate, copperNitrateCsv, defaultCopperNitrate } from './copperNitrateModel'

describe('two textbook branches of copper and nitrate', () => {
  it('predicts different gases and quantities for the same virtual specimen', () => {
    const [no, no2] = compareCopperNitrate(defaultCopperNitrate)
    expect(no!.product).toBe('NO')
    expect(no2!.product).toBe('NO₂')
    expect(no!.at(1)).toMatchObject({ extent: 1, gas: 2, copperIon: 3, released: 6, accepted: 6 })
    expect(no2!.at(1)).toMatchObject({ extent: 3, gas: 6, copperIon: 3, released: 6, accepted: 6 })
    expect(no!.limiting).toEqual(['铜'])
    expect(no2!.limiting).toEqual(['铜', '硝酸根'])
  })

  it('reports only stoichiometric extents when the acid inventory is limiting', () => {
    const cases = compareCopperNitrate({ ...defaultCopperNitrate, acid: 4 })
    expect(cases.map(({ limiting }) => limiting)).toEqual([['酸当量'], ['酸当量']])
    expect(cases.map((item) => item.at(1).remainingCopper)).toEqual([1.5, 2])
    const stopped = compareCopperNitrate({ ...defaultCopperNitrate, acid: 0 })
    expect(stopped.map((item) => item.at(1).gas)).toEqual([0, 0])
  })

  it('conserves each element and both sides of the electron account across the timeline', () => {
    const input = { copper: 3.25, acid: 7.25, nitrate: 2.5 }
    const cases = compareCopperNitrate(input)
    for (const branch of cases) {
      for (const sample of [0, .02, .25, .58, .99, 1]) {
        const point = branch.at(sample)
        for (const residual of [...Object.values(point.atomResidual), point.chargeResidual, point.electronResidual]) {
          expect(Math.abs(residual)).toBeLessThan(1e-12)
        }
      }
    }
    expect(copperNitrateCsv(input, cases).trimEnd().split('\r\n')).toHaveLength(204)
    expect(() => compareCopperNitrate({ ...input, acid: -1 })).toThrow(RangeError)
  })
})
