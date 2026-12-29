import { cartesian, inverse } from '../../crystals/geometry'
import type { CrystalStructure } from '../../crystals/schema'
import { isFinitePoint, type Vec3 } from './measurements'

export type LatticeMatrix = readonly [Vec3, Vec3, Vec3]
export type MinimumImageResult =
  | { ok: true; translation: Vec3; displacement: Vec3; distance: number }
  | { ok: false; code: 'invalid-coordinate' | 'invalid-lattice' | 'search-limit' }

const searchLimit = 2_000_000
type Matrix = CrystalStructure['cell']['matrix']

/** Closest periodic copy of the end point. The crystal convention is Cartesian = matrix × fractional. */
export function minimumImage(matrix: LatticeMatrix, from: Vec3, to: Vec3): MinimumImageResult {
  if (!isFinitePoint(from) || !isFinitePoint(to)) return { ok: false, code: 'invalid-coordinate' }
  if (matrix.length !== 3 || !isFinitePoint(matrix[0]) || !isFinitePoint(matrix[1]) || !isFinitePoint(matrix[2])) {
    return { ok: false, code: 'invalid-lattice' }
  }

  const [x, y, z] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
  const initial: Vec3 = [Math.round(-x), Math.round(-y), Math.round(-z)]
  if (!initial.every(Number.isSafeInteger)) return { ok: false, code: 'invalid-coordinate' }
  const fractional: [number, number, number] = [x + initial[0], y + initial[1], z + initial[2]]

  const scale = Math.max(...matrix.flat().map(Math.abs))
  if (scale === 0) return { ok: false, code: 'invalid-lattice' }
  const normalized = matrix.map(row => row.map(value => value / scale)) as Matrix
  const lengths = [0, 1, 2].map(column => Math.hypot(...normalized.map(row => row[column]!)))
  if (lengths.some(value => value === 0)) return { ok: false, code: 'invalid-lattice' }
  const directions = normalized.map(row => row.map((value, column) => value / lengths[column]!)) as Matrix
  let inverseDirections: Matrix
  try {
    inverseDirections = inverse(directions)
  } catch {
    // Nearly singular directions cannot give reliable finite bounds in this precision.
    return { ok: false, code: 'invalid-lattice' }
  }

  let bestOffset: Vec3 = [0, 0, 0]
  let bestLength = Math.hypot(...cartesian(normalized, fractional))
  if (bestLength !== 0) {
    // Any displacement shorter than the first candidate lies inside this integer box.
    // The bound follows from Cauchy–Schwarz on each row of the inverse lattice.
    // Work relative to the first translation so large but valid period offsets retain precision.
    const bounds = (index: 0 | 1 | 2) => {
      const radius = Math.hypot(...inverseDirections[index]) * bestLength / lengths[index]!
      const slack = Number.EPSILON * 32 * Math.max(1, radius)
      return [Math.ceil(-fractional[index] - radius - slack), Math.floor(-fractional[index] + radius + slack)] as const
    }
    const [xMin, xMax] = bounds(0)
    const [yMin, yMax] = bounds(1)
    const [zMin, zMax] = bounds(2)
    const candidates = (xMax - xMin + 1) * (yMax - yMin + 1) * (zMax - zMin + 1)
    if (!Number.isSafeInteger(candidates) || candidates > searchLimit) return { ok: false, code: 'search-limit' }
    for (let i = xMin; i <= xMax; i++) {
      for (let j = yMin; j <= yMax; j++) {
        for (let k = zMin; k <= zMax; k++) {
          const length = Math.hypot(...cartesian(normalized, [fractional[0] + i, fractional[1] + j, fractional[2] + k]))
          if (length < bestLength) {
            bestLength = length
            bestOffset = [i, j, k]
          }
        }
      }
    }
  }

  const translation: Vec3 = [
    (bestOffset[0] + initial[0]) || 0, (bestOffset[1] + initial[1]) || 0, (bestOffset[2] + initial[2]) || 0,
  ]
  if (!translation.every(Number.isSafeInteger)) return { ok: false, code: 'invalid-coordinate' }
  const displacement = cartesian(normalized, [
    fractional[0] + bestOffset[0], fractional[1] + bestOffset[1], fractional[2] + bestOffset[2],
  ]).map(value => value * scale) as [number, number, number]
  const distance = Math.hypot(...displacement)
  if (!Number.isFinite(distance)) return { ok: false, code: 'invalid-lattice' }
  return { ok: true, translation, displacement, distance }
}
