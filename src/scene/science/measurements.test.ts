import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { measureGeometry, type Vec3 } from './measurements'

const origin: Vec3 = [0, 0, 0]
const x: Vec3 = [1, 0, 0]
const y: Vec3 = [0, 1, 0]

function sourceCoordinates(name: 'h2o' | 'nh3'): Vec3[] {
  return readFileSync(`public/structures/${name}.xyz`, 'utf8').trim().split(/\r?\n/).slice(2)
    .map(line => line.trim().split(/\s+/).slice(1, 4).map(Number) as [number, number, number])
}

describe('coordinate measurements', () => {
  it('measures Cartesian distance and the angle at the second selected point', () => {
    expect(measureGeometry('distance', [origin, [3, 4, 0]])).toEqual({ ok: true, value: 5, unit: 'Å' })
    expect(measureGeometry('distance', [origin, origin])).toEqual({ ok: true, value: 0, unit: 'Å' })
    expect(measureGeometry('angle', [x, origin, y])).toEqual({ ok: true, value: 90, unit: '°' })
    expect(measureGeometry('angle', [x, origin, [-2, 0, 0]])).toEqual({ ok: true, value: 180, unit: '°' })
    expect(measureGeometry('angle', [x, origin, [2, 0, 0]])).toEqual({ ok: true, value: 0, unit: '°' })
  })

  it('reports the signed rotation about the second-to-third point axis', () => {
    expect(measureGeometry('dihedral', [y, origin, x, [1, 0, 1]])).toEqual({ ok: true, value: 90, unit: '°' })
    expect(measureGeometry('dihedral', [y, origin, x, [1, 0, -1]])).toEqual({ ok: true, value: -90, unit: '°' })
    expect(measureGeometry('dihedral', [y, origin, x, [1, -1, 0]])).toEqual({ ok: true, value: 180, unit: '°' })
    expect(measureGeometry('dihedral', [y, origin, x, [1, 1, 0]])).toEqual({ ok: true, value: 0, unit: '°' })
  })

  it('reports missing and invalid coordinates and geometric degeneracy', () => {
    expect(measureGeometry('angle', [origin])).toEqual({ ok: false, code: 'point-count' })
    expect(measureGeometry('distance', [origin, [NaN, 0, 0]])).toEqual({ ok: false, code: 'invalid-coordinate' })
    expect(measureGeometry('angle', [origin, origin, x])).toEqual({ ok: false, code: 'degenerate' })
    expect(measureGeometry('dihedral', [y, origin, origin, x])).toEqual({ ok: false, code: 'degenerate' })
    expect(measureGeometry('dihedral', [[-1, 0, 0], origin, x, [1, 0, 1]])).toEqual({ ok: false, code: 'degenerate' })
    expect(measureGeometry('dihedral', [y, origin, x, [2, 0, 0]])).toEqual({ ok: false, code: 'degenerate' })
  })

  it.each([['h2o', 104.51250], ['nh3', 106.70421]] as const)(
    'measures %s from its supplied coordinates', (source, expected) => {
      const [center, first, second] = sourceCoordinates(source)
      const result = measureGeometry('angle', [first!, center!, second!])
      expect(result).toEqual({ ok: true, value: expect.closeTo(expected, 4), unit: '°' })
    },
  )
})
