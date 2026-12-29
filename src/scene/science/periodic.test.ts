import { describe, expect, it } from 'vitest'
import type { Vec3 } from './measurements'
import { minimumImage, type LatticeMatrix } from './periodic'

const origin: Vec3 = [0, 0, 0]
const cubic: LatticeMatrix = [[4, 0, 0], [0, 4, 0], [0, 0, 4]]

function enumerateImages(matrix: LatticeMatrix, from: Vec3, to: Vec3): number {
  let shortest = Infinity
  for (let i = -8; i <= 8; i++) {
    for (let j = -8; j <= 8; j++) {
      for (let k = -8; k <= 8; k++) {
        const x = to[0] - from[0] + i
        const y = to[1] - from[1] + j
        const z = to[2] - from[2] + k
        const cart = matrix.map(([a, b, c]) => a * x + b * y + c * z)
        shortest = Math.min(shortest, Math.hypot(...cart))
      }
    }
  }
  return shortest
}

describe('minimum-image lattice displacement', () => {
  it('wraps two opposite boundary points while leaving direct coordinates independent', () => {
    const result = minimumImage(cubic, [.95, .5, .5], [.05, .5, .5])
    expect(result).toEqual({
      ok: true, translation: [1, 0, 0], displacement: [expect.closeTo(.4, 12), 0, 0], distance: expect.closeTo(.4, 12),
    })
    expect(minimumImage(cubic, origin, [4, -3, 2])).toEqual({
      ok: true, translation: [-4, 3, -2], displacement: [0, 0, 0], distance: 0,
    })
  })

  it('can find a closer image at a translation outside the naive adjacent cells', () => {
    const matrix: LatticeMatrix = [[1, 3.1, 0], [0, .2, 0], [0, 0, 1]]
    const result = minimumImage(matrix, origin, [.49, .49, 0])
    expect(result).toEqual({
      ok: true, translation: [-2, 0, 0], displacement: [expect.closeTo(.009, 12), expect.closeTo(.098, 12), 0],
      distance: expect.closeTo(Math.hypot(.009, .098), 12),
    })
  })

  it('matches independent enumeration in a three-axis skew lattice', () => {
    const matrix: LatticeMatrix = [[1.4, 2, -.6], [0, .7, 1.2], [0, 0, .3]]
    const from: Vec3 = [.15, .9, .4]
    const to: Vec3 = [.6, .3, .85]
    const expected = enumerateImages(matrix, from, to)
    expect(minimumImage(matrix, from, to)).toMatchObject({ ok: true, distance: expect.closeTo(expected, 12) })
    expect(minimumImage(matrix, to, from)).toMatchObject({ ok: true, distance: expect.closeTo(expected, 12) })
  })

  it('rejects invalid inputs and bounds impractical exact searches', () => {
    expect(minimumImage(cubic, origin, [Infinity, 0, 0])).toEqual({ ok: false, code: 'invalid-coordinate' })
    expect(minimumImage([[1, 0, 0], [0, 2, 2], [0, 0, 0]], origin, x)).toEqual({ ok: false, code: 'invalid-lattice' })
    expect(minimumImage([[1, 0, 0], [0, 1, 0], [0, 0, .000001]], origin, [.5, .5, .5]))
      .toEqual({ ok: false, code: 'search-limit' })
  })
})

const x: Vec3 = [1, 0, 0]
