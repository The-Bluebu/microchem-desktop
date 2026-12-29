export type Vec3 = [number, number, number]
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: Vec3, n: number): Vec3 => [a[0] * n, a[1] * n, a[2] * n]
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const norm = (a: Vec3) => Math.hypot(...a)
export const unit = (a: Vec3): Vec3 => { const n = norm(a); if (n < 1e-12) throw new Error('零向量不能定义方向'); return mul(a, 1 / n) }
export const distance = (a: Vec3, b: Vec3) => norm(sub(a, b))
export interface ProjectionBasis { right: Vec3; up: Vec3; sight: Vec3 }
// Positive crystallographic sight direction: camera looks along +[hkl].
export function directionBasis(direction: Vec3): ProjectionBasis {
  const sight = unit(direction); const reference: Vec3 = Math.abs(sight[1]) > .95 ? [0, 0, 1] : [0, 1, 0]
  const right = unit(cross(sight, reference)); const up = unit(cross(right, sight))
  return { right, up, sight }
}
export function cameraBasis(yaw: number, pitch: number): ProjectionBasis {
  const y = yaw * Math.PI / 180; const p = pitch * Math.PI / 180
  return { right: [-Math.cos(y), 0, Math.sin(y)], up: [-Math.sin(y) * Math.sin(p), Math.cos(p), -Math.cos(y) * Math.sin(p)], sight: [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)] }
}
export function spatialProject(point: Vec3, basis: ProjectionBasis, center: Vec3, scale: number, perspective = false) {
  const q = sub(point, center); const depth = dot(q, basis.sight); const factor = perspective ? 1 / Math.max(.7, 1 - depth * .15) : 1
  return { x: 210 + dot(q, basis.right) * scale * factor, y: 150 - dot(q, basis.up) * scale * factor, z: depth, scale: factor }
}
export function bounds(points: Vec3[], padding = 0) {
  const low = [0, 1, 2].map(i => Math.min(...points.map(p => p[i]!)) - padding) as Vec3
  const high = [0, 1, 2].map(i => Math.max(...points.map(p => p[i]!)) + padding) as Vec3
  return { center: mul(add(low, high), .5), radius: Math.max(.1, distance(low, high) / 2) }
}
export function rotateAroundAxis(point: Vec3, origin: Vec3, endpoint: Vec3, degrees: number): Vec3 {
  const axis = unit(sub(endpoint, origin)); const q = sub(point, origin); const a = degrees * Math.PI / 180
  return add(origin, add(add(mul(q, Math.cos(a)), mul(cross(axis, q), Math.sin(a))), mul(axis, dot(axis, q) * (1 - Math.cos(a)))))
}
export interface GeometryResult { planar: boolean; collinear: boolean; plane?: { origin: Vec3; normal: Vec3; u: Vec3; v: Vec3 }; note: string }
export function selectedGeometry(points: Vec3[], tolerance = 1e-6): GeometryResult {
  if (points.length < 3) return { planar: false, collinear: false, note: '至少选择三个原子；当前不足以确定平面或共线标记。' }
  const origin = points[0]!; const vector = points.map(p => sub(p, origin)).find(v => norm(v) > tolerance)
  if (!vector) return { planar: true, collinear: true, note: '所选坐标重合，不能确定唯一平面。' }
  const u = unit(vector); const normalVector = points.map(p => cross(u, sub(p, origin))).find(v => norm(v) > tolerance)
  if (!normalVector) return { planar: true, collinear: true, note: '当前共线；共线点属于无穷多个平面，不能确定唯一平面。' }
  const normal = unit(normalVector); const planar = points.every(p => Math.abs(dot(sub(p, origin), normal)) <= tolerance)
  return { planar, collinear: false, ...(planar ? { plane: { origin, normal, u, v: unit(cross(normal, u)) } } : {}), note: planar ? '当前所选原子坐标共面。' : '当前所选原子坐标不共面。' }
}
export function planePatch(points: Vec3[]): Vec3[] {
  const plane = selectedGeometry(points).plane; if (!plane) return []
  // Convex hull in the actual molecular plane, not a fixed screen quadrilateral.
  const projected = points.map(p => ({ x: dot(sub(p, plane.origin), plane.u), y: dot(sub(p, plane.origin), plane.v), p })).sort((a, b) => a.x - b.x || a.y - b.y)
  type P = typeof projected[number]
  const turn = (o: P, a: P, b: P) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const half = (items: P[]) => { const h: P[] = []; for (const p of items) { while (h.length > 1 && turn(h.at(-2)!, h.at(-1)!, p) <= 0) h.pop(); h.push(p) } return h.slice(0, -1) }
  const hull = [...half(projected), ...half([...projected].reverse())]; const center = mul(points.reduce(add, [0, 0, 0]), 1 / points.length)
  return hull.map(v => add(center, mul(sub(v.p, center), 1.06)))
}
export function fittedScale(points: Vec3[], basis: ProjectionBasis, center: Vec3, padding = 0): number {
  const horizontal = Math.max(...points.map(p => Math.abs(dot(sub(p, center), basis.right)))) + padding
  const vertical = Math.max(...points.map(p => Math.abs(dot(sub(p, center), basis.up)))) + padding
  return Math.min(185 / Math.max(.1, horizontal), 125 / Math.max(.1, vertical))
}
