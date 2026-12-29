import type { CrystalStructure, CrystalSite, Vec3 } from './schema'
type Matrix = CrystalStructure['cell']['matrix']
export const cartesian = (matrix: Matrix, f: Vec3): Vec3 => matrix.map(row => row[0] * f[0] + row[1] * f[1] + row[2] * f[2]) as Vec3
export const cellCorners = (s: CrystalStructure, size = 1): Vec3[] => [0, size].flatMap(x => [0, size].flatMap(y => [0, size].map(z => cartesian(s.cell.matrix, [x, y, z]))))
export interface DisplaySite { id: string; sourceSiteId: string; site: CrystalSite; translation: Vec3; fractional: Vec3; point: Vec3; boundaryCopy: boolean }
export function displaySites(s: CrystalStructure, size: number, boundary = true): DisplaySite[] {
  if (![1, 2, 3].includes(size)) throw new Error('超胞仅支持 1、2、3')
  if (s.basis.length * size ** 3 > s.capabilities.atomLimit) throw new Error(`超胞超过 ${s.capabilities.atomLimit} 位点上限`)
  const result: DisplaySite[] = []
  for (const site of s.basis) {
    const ranges = site.fractional.map(f => size + (boundary && f < 1e-7 ? 1 : 0))
    for (let x = 0; x < ranges[0]!; x++) for (let y = 0; y < ranges[1]!; y++) for (let z = 0; z < ranges[2]!; z++) {
      const fractional: Vec3 = [site.fractional[0] + x, site.fractional[1] + y, site.fractional[2] + z]
      result.push({ id: `${site.id}@${x},${y},${z}`, sourceSiteId: site.id, site, translation: [x, y, z], fractional, point: cartesian(s.cell.matrix, fractional), boundaryCopy: x === size || y === size || z === size })
      if (result.length > s.capabilities.atomLimit) throw new Error(`边界展示超过 ${s.capabilities.atomLimit} 位点上限`)
    }
  }
  return result
}
export function allowedSupercells(s: CrystalStructure): number[] { return [1, 2, 3].filter(n => { try { displaySites(s, n); return true } catch { return false } }) }
export function inverse(m: Matrix): Matrix {
  const [a, b, c] = m
  const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])
  if (Math.abs(det) < 1e-12) throw new Error('奇异晶格矩阵')
  return [[b[1]*c[2]-b[2]*c[1], a[2]*c[1]-a[1]*c[2], a[1]*b[2]-a[2]*b[1]], [b[2]*c[0]-b[0]*c[2], a[0]*c[2]-a[2]*c[0], a[2]*b[0]-a[0]*b[2]], [b[0]*c[1]-b[1]*c[0], a[1]*c[0]-a[0]*c[1], a[0]*b[1]-a[1]*b[0]]].map(r => r.map(v => v / det)) as Matrix
}
/** A metric cutoff, not a chemical bond/coordination inference. Inverse-row bounds cover skew cells. */
export function periodicNeighbors(s: CrystalStructure, siteId: string, cutoff: number) {
  if (!Number.isFinite(cutoff) || cutoff <= 0) throw new Error('需要有效距离上限')
  const center = s.basis.find(p => p.id === siteId)
  if (!center) throw new Error('未知位点')
  const ranges = inverse(s.cell.matrix).map(row => Math.ceil(Math.hypot(...row) * cutoff + 1))
  if (ranges.reduce((v, r) => v * (2*r+1), 1) * s.basis.length > 2_000_000) throw new Error('邻接查询超过计算上限')
  const result: Array<{ siteId: string; translation: Vec3; distance: number }> = []
  for (let x=-ranges[0]!;x<=ranges[0]!;x++) for (let y=-ranges[1]!;y<=ranges[1]!;y++) for (let z=-ranges[2]!;z<=ranges[2]!;z++) for (const p of s.basis) {
    const d = Math.hypot(...cartesian(s.cell.matrix, [p.fractional[0]+x-center.fractional[0],p.fractional[1]+y-center.fractional[1],p.fractional[2]+z-center.fractional[2]]))
    if (d > 1e-7 && d <= cutoff + 1e-7) result.push({ siteId: p.id, translation: [x,y,z], distance: d })
  }
  return result.sort((a,b) => a.distance-b.distance || a.siteId.localeCompare(b.siteId))
}
