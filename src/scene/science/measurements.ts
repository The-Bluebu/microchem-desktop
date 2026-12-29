import { cross, dot, mul, norm, sub, type Vec3 as MutableVec3 } from '../../workbench/geometry'

export type Vec3 = readonly [number, number, number]
export type MeasurementKind = 'distance' | 'angle' | 'dihedral'
export type MeasurementResult =
  | { ok: true; value: number; unit: 'Å' | '°' }
  | { ok: false; code: 'point-count' | 'invalid-coordinate' | 'degenerate' }

const pointCounts = { distance: 2, angle: 3, dihedral: 4 } satisfies Record<MeasurementKind, number>
const radiansToDegrees = 180 / Math.PI
const parallelTolerance = 1e-12

export function isFinitePoint(value: unknown): value is Vec3 {
  return Array.isArray(value) && value.length === 3
    && Number.isFinite(value[0]) && Number.isFinite(value[1]) && Number.isFinite(value[2])
}

function direction(vector: MutableVec3): MutableVec3 | null {
  const magnitude = norm(vector)
  return magnitude === 0 ? null : vector.map(value => value / magnitude) as MutableVec3
}

/** Distance takes an ångström coordinate set. Adapters for normalized models own their unit labels. */
export function measureGeometry(kind: MeasurementKind, points: readonly Vec3[]): MeasurementResult {
  if (points.length !== pointCounts[kind]) return { ok: false, code: 'point-count' }
  for (const point of points) {
    if (!isFinitePoint(point)) return { ok: false, code: 'invalid-coordinate' }
  }

  const [a, b, c, d] = points.map(point => [...point] as MutableVec3)
  const left = sub(a!, b!)
  const length = norm(left)
  if (!Number.isFinite(length)) return { ok: false, code: 'invalid-coordinate' }
  if (kind === 'distance') return { ok: true, value: length, unit: 'Å' }

  const middle = sub(c!, b!)
  if (!Number.isFinite(norm(middle))) return { ok: false, code: 'invalid-coordinate' }
  const leftDirection = direction(left)
  const axis = direction(middle)
  if (!leftDirection || !axis) return { ok: false, code: 'degenerate' }
  if (kind === 'angle') {
    const value = Math.atan2(norm(cross(leftDirection, axis)), dot(leftDirection, axis)) * radiansToDegrees
    return { ok: true, value, unit: '°' }
  }

  const right = sub(d!, c!)
  if (!Number.isFinite(norm(right))) return { ok: false, code: 'invalid-coordinate' }
  const rightDirection = direction(right)
  if (!rightDirection) return { ok: false, code: 'degenerate' }

  // A–B–C–D: project the outer vectors perpendicular to B→C. Positive is
  // the right-handed rotation from B→A to C→D around B→C. Range (-180°, 180°].
  const from = sub(leftDirection, mul(axis, dot(leftDirection, axis)))
  const to = sub(rightDirection, mul(axis, dot(rightDirection, axis)))
  if (norm(from) <= parallelTolerance || norm(to) <= parallelTolerance) return { ok: false, code: 'degenerate' }
  const degrees = Math.atan2(dot(axis, cross(from, to)), dot(from, to)) * radiansToDegrees
  return { ok: true, value: degrees === -180 ? 180 : degrees || 0, unit: '°' }
}
