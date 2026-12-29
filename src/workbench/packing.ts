import { distance, type Vec3 } from './geometry'
import type { PackingScenario } from './schema'
export interface PackingSphere { id: string; center: Vec3; radius: number; layer: 'A' | 'B' | 'C'; index: number }
export function packingLayer(kind: PackingScenario['packing'], index: number): 'A' | 'B' | 'C' {
  return kind === 'SC' ? 'A' : kind === 'BCC' || kind === 'HCP' ? (index % 2 ? 'B' : 'A') : (['A', 'B', 'C'] as const)[index % 3]!
}
export function generatePacking(kind: PackingScenario['packing'], count: number, extent = 2): PackingSphere[] {
  const spheres: PackingSphere[] = []; const a = kind === 'BCC' ? 4 / Math.sqrt(3) : 2
  for (let k = 0; k < count; k++) {
    const layer = packingLayer(kind, k); const close = kind === 'FCC' || kind === 'HCP'
    const offset: Vec3 = close ? layer === 'B' ? [1, Math.sqrt(3) / 3, 0] : layer === 'C' ? [0, 2 * Math.sqrt(3) / 3, 0] : [0, 0, 0] : layer === 'B' ? [a / 2, a / 2, 0] : [0, 0, 0]
    for (let i = -extent; i <= extent; i++) for (let j = -extent; j <= extent; j++) spheres.push({
      id: k === 0 && i === 0 && j === 0 ? 'sphere-0' : `sphere-${k}-${i + extent}-${j + extent}`, radius: 1, layer, index: k,
      center: [close ? 2 * i + j + offset[0] : a * i + offset[0], close ? Math.sqrt(3) * j + offset[1] : a * j + offset[1], close ? k * Math.sqrt(8 / 3) : kind === 'BCC' ? k * a / 2 : k * a],
    })
  }
  return spheres
}
export function packingContacts(spheres: PackingSphere[], tolerance = 1e-7): Array<[PackingSphere, PackingSphere]> {
  const pairs: Array<[PackingSphere, PackingSphere]> = []
  spheres.forEach((a, i) => spheres.slice(i + 1).forEach(b => { if (Math.abs(distance(a.center, b.center) - a.radius - b.radius) <= tolerance) pairs.push([a, b]) }))
  return pairs
}
// Centers of triangles in a single A layer, not 3D interstitial centers.
export function layerHollows(kind: PackingScenario['packing']): Vec3[] {
  if (kind !== 'FCC' && kind !== 'HCP') return []
  return [-1, 0, 1].flatMap(i => [-1, 0].map(j => [2 * i + j + 1, Math.sqrt(3) * j + Math.sqrt(3) / 3, 0] as Vec3))
}
