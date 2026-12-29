import { z } from 'zod'
import { loadCrystal, loadCrystalIndex } from '../../../crystals/api'
import { cartesian, displaySites, inverse, periodicNeighbors } from '../../../crystals/geometry'
import { adaptLegacyCell } from '../../../crystals/legacy'
import type { CrystalStructure, Vec3 } from '../../../crystals/schema'
import { measureGeometry } from '../../../scene/science/measurements'
import { cellDefinitions, effectiveCellCounts } from '../../../workbench/cells'

export const experimentalIds = {
  diamond: 'cod-9012293', graphite: 'cod-1200018', salt: 'cod-9003308',
} as const
export const crystalMaterials = ['diamond', 'graphite', 'salt', 'ideal-salt'] as const
export const crystalEvidenceCheckpoint = z.strictObject({
  material: z.enum(crystalMaterials),
  shell: z.union([z.literal(1), z.literal(2)]),
  revealed: z.boolean(),
})
export type CrystalEvidenceSettings = z.infer<typeof crystalEvidenceCheckpoint>
export type CrystalMaterial = CrystalEvidenceSettings['material']
export const crystalMaterialLabels: Record<CrystalMaterial, string> = {
  diamond: '金刚石',
  graphite: '石墨 3R',
  salt: '实验 NaCl',
  'ideal-salt': '理想 NaCl',
}
export type CrystalModels = Record<CrystalMaterial, CrystalStructure>
export const idealSalt = adaptLegacyCell('NaCl')

export async function loadCrystalModels(): Promise<CrystalModels> {
  const index = await loadCrystalIndex()
  async function byId(id: string) {
    const candidate = index.find((entry) => entry.structureId === id)
    if (!candidate) throw new Error('晶胞索引缺少 ' + id)
    const model = await loadCrystal(candidate)
    if (model.id !== id || model.sourceKind !== 'experimental' || model.cell.unit !== 'angstrom') {
      throw new Error('晶胞资料的身份或单位不符：' + id)
    }
    return model
  }
  const [diamond, graphite, salt] = await Promise.all([
    byId(experimentalIds.diamond), byId(experimentalIds.graphite), byId(experimentalIds.salt),
  ])
  return { diamond, graphite, salt, 'ideal-salt': idealSalt }
}

function add(counts: Record<string, number>, element: string, quantity: number) {
  counts[element] = (counts[element] ?? 0) + quantity
}

export function countCrystalSites(model: CrystalStructure) {
  const halfOpen: Record<string, number> = {}
  const shown: Record<string, number> = {}
  const weighted: Record<string, number> = {}
  model.basis.forEach(({ element, occupancy }) => add(halfOpen, element, occupancy))
  for (const { site, fractional } of displaySites(model, 1, true)) {
    const faces = fractional.filter((coordinate) => Math.abs(coordinate) < 1e-7 || Math.abs(coordinate - 1) < 1e-7).length
    add(shown, site.element, 1)
    add(weighted, site.element, site.occupancy / 2 ** faces)
  }
  return { halfOpen, shown, weighted }
}

export function localCrystalGeometry(model: CrystalStructure, centerId: string) {
  const center = model.basis.find(({ id }) => id === centerId)
  if (!center) throw new Error('未找到所选晶格位点。')
  const cutoff = Math.max(model.cell.a, model.cell.b, model.cell.c)
  const sites = new Map(model.basis.map((site) => [site.id, site]))
  const neighbors = periodicNeighbors(model, centerId, cutoff).map((neighbor) => {
    const site = sites.get(neighbor.siteId)!
    const fractional = site.fractional.map((coordinate, axis) => coordinate + neighbor.translation[axis]!) as Vec3
    return { ...neighbor, element: site.element, point: cartesian(model.cell.matrix, fractional) }
  })
  type Neighbor = (typeof neighbors)[number]
  const shells: Neighbor[][] = []
  for (const neighbor of neighbors) {
    const previous = shells.at(-1)
    if (previous && Math.abs(previous[0]!.distance - neighbor.distance) < 0.0001) {
      previous.push(neighbor)
    } else {
      if (shells.length === 2) break
      shells.push([neighbor])
    }
  }
  const first = shells[0] ?? []
  const middle = cartesian(model.cell.matrix, center.fractional)
  const angles = first.flatMap((neighbor, index) => first.slice(index + 1).flatMap((other) => {
    const measured = measureGeometry('angle', [neighbor.point, middle, other.point])
    return measured.ok ? [measured.value] : []
  })).sort((a, b) => a - b)
  return { center, shells, angles }
}

/** In this specific rhombohedral setting (111) is a basal plane of the 3R graphite entry. */
export function graphiteBasalRepeat(model: CrystalStructure) {
  if (model.id !== experimentalIds.graphite || model.cell.setting !== 'R -3 m:R') {
    throw new Error('层面指标只适用于此石墨 3R 原设定。')
  }
  const reciprocal = inverse(model.cell.matrix)
  const normal = [0, 1, 2].map((column) => reciprocal.reduce((total, row) => total + row[column]!, 0))
  return 1 / Math.hypot(...normal)
}

export const idealSaltShares = cellDefinitions.NaCl.sites
export const idealSaltCounts = effectiveCellCounts(cellDefinitions.NaCl)

function geometryFor(model: CrystalStructure) {
  const elements = [...new Set(model.basis.map(({ element }) => element))]
  return elements.map((element) => localCrystalGeometry(model, model.basis.find((site) => site.element === element)!.id))
}

export function crystalRows(models: CrystalModels, selected: readonly CrystalMaterial[], shell: 1 | 2) {
  return selected.flatMap((material) => {
    const model = models[material]
    const count = countCrystalSites(model)
    return geometryFor(model).map(({ center, shells, angles }) => ({
      material, model, center, neighbors: shells[shell - 1] ?? [], angles,
      count: count.halfOpen[center.element]!,
      shown: count.shown[center.element]!,
      weighted: count.weighted[center.element]!,
    }))
  })
}
