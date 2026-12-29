import type { UnitCellScenario } from './schema'

type Position = UnitCellScenario['particles'][number]['position']
type Fractional = [number, number, number]

const corners: Fractional[] = [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => [x, y, z] as Fractional)))
const faces: Fractional[] = [[0, .5, .5], [1, .5, .5], [.5, 0, .5], [.5, 1, .5], [.5, .5, 0], [.5, .5, 1]]
const edges: Fractional[] = [
  ...[0, 1].flatMap((x) => [0, 1].map((y) => [x, y, .5] as Fractional)),
  ...[0, 1].flatMap((x) => [0, 1].map((z) => [x, .5, z] as Fractional)),
  ...[0, 1].flatMap((y) => [0, 1].map((z) => [.5, y, z] as Fractional)),
]
const body: Fractional[] = [[.5, .5, .5]]
const diamondInternal: Fractional[] = [[.25, .25, .25], [.25, .75, .75], [.75, .25, .75], [.75, .75, .25]]
const tetrahedral: Fractional[] = [.25, .75].flatMap(x => [.25, .75].flatMap(y => [.25, .75].map(z => [x, y, z] as Fractional)))
const sharedBy: Record<Position, number> = { corner: 8, edge: 4, face: 2, body: 1, internal: 1 }

export interface CellParticleInput { element: string; position: Position; coordinates: Fractional[] }
export function makeParticles(groups: CellParticleInput[]): UnitCellScenario['particles'] {
  return groups.flatMap((group) => group.coordinates.map((fractional, index) => ({
    id: `${group.element.toLowerCase()}-${group.position}-${index + 1}`,
    element: group.element, fractional, position: group.position, sharedBy: sharedBy[group.position], contribution: 1 / sharedBy[group.position],
  })))
}

const basis = {
  SC: [{ id: 'a-0', element: 'A', fractional: [0, 0, 0] as Fractional }],
  BCC: [{ id: 'a-0', element: 'A', fractional: [0, 0, 0] as Fractional }, { id: 'a-1', element: 'A', fractional: [.5, .5, .5] as Fractional }],
  FCC: [[0, 0, 0], [0, .5, .5], [.5, 0, .5], [.5, .5, 0]].map((fractional, index) => ({ id: `a-${index}`, element: 'A', fractional: fractional as Fractional })),
  CsCl: [{ id: 'cl-0', element: 'Cl', fractional: [0, 0, 0] as Fractional }, { id: 'cs-0', element: 'Cs', fractional: [.5, .5, .5] as Fractional }],
  NaCl: [
    ...[[0, 0, 0], [0, .5, .5], [.5, 0, .5], [.5, .5, 0]].map((fractional, index) => ({ id: `cl-${index}`, element: 'Cl', fractional: fractional as Fractional })),
    ...[[.5, 0, 0], [0, .5, 0], [0, 0, .5], [.5, .5, .5]].map((fractional, index) => ({ id: `na-${index}`, element: 'Na', fractional: fractional as Fractional })),
  ],
  diamond: [
    ...[[0, 0, 0], [0, .5, .5], [.5, 0, .5], [.5, .5, 0]].map((fractional, index) => ({ id: `c-fcc-${index}`, element: 'C', fractional: fractional as Fractional })),
    ...diamondInternal.map((fractional, index) => ({ id: `c-internal-${index}`, element: 'C', fractional })),
  ],
}

export interface CellDefinition {
  lattice: UnitCellScenario['lattice']; formula: string; coordinationNumbers: Record<string, number>;
  sites: UnitCellScenario['sites']; particles: UnitCellScenario['particles']; periodicBasis: UnitCellScenario['periodicBasis']; latticeParameters: string;
}

const group = (id: string, element: string, position: Position, displayed: number): UnitCellScenario['sites'][number] => ({ id, element, position, displayed, sharedBy: sharedBy[position] })
export const cellDefinitions: Record<UnitCellScenario['lattice'], CellDefinition> = {
  CaF2: { lattice: 'CaF2', formula: 'CaF2', coordinationNumbers: { Ca: 8, F: 4 }, sites: [], particles: makeParticles([{ element: 'Ca', position: 'corner', coordinates: corners }, { element: 'Ca', position: 'face', coordinates: faces }, { element: 'F', position: 'internal', coordinates: tetrahedral }]), periodicBasis: [...basis.FCC.map((p, i) => ({ ...p, id: `ca-${i}`, element: 'Ca' })), ...tetrahedral.map((fractional, i) => ({ id: `f-${i}`, element: 'F', fractional }))], latticeParameters: '萤石型 CaF₂ · Ca FCC 子晶格 + 全部四面体位点 F；示意半径，非物理接触模型' },
  ZnS: { lattice: 'ZnS', formula: 'ZnS', coordinationNumbers: { Zn: 4, S: 4 }, sites: [], particles: makeParticles([{ element: 'S', position: 'corner', coordinates: corners }, { element: 'S', position: 'face', coordinates: faces }, { element: 'Zn', position: 'internal', coordinates: diamondInternal }]), periodicBasis: [...basis.FCC.map((p, i) => ({ ...p, id: `s-${i}`, element: 'S' })), ...diamondInternal.map((fractional, i) => ({ id: `zn-${i}`, element: 'Zn', fractional }))], latticeParameters: '立方闪锌矿型 ZnS（非唯一晶型）· S FCC 子晶格 + 有序一半四面体位点 Zn；示意半径' },
  SC: { lattice: 'SC', formula: 'A', coordinationNumbers: { A: 6 }, sites: [group('a-corner', 'A', 'corner', 8)], particles: makeParticles([{ element: 'A', position: 'corner', coordinates: corners }]), periodicBasis: basis.SC, latticeParameters: '立方；a = b = c，α = β = γ = 90°' },
  BCC: { lattice: 'BCC', formula: 'A', coordinationNumbers: { A: 8 }, sites: [group('a-corner', 'A', 'corner', 8), group('a-body', 'A', 'body', 1)], particles: makeParticles([{ element: 'A', position: 'corner', coordinates: corners }, { element: 'A', position: 'body', coordinates: body }]), periodicBasis: basis.BCC, latticeParameters: '立方；a = b = c，α = β = γ = 90°' },
  FCC: { lattice: 'FCC', formula: 'A', coordinationNumbers: { A: 12 }, sites: [group('a-corner', 'A', 'corner', 8), group('a-face', 'A', 'face', 6)], particles: makeParticles([{ element: 'A', position: 'corner', coordinates: corners }, { element: 'A', position: 'face', coordinates: faces }]), periodicBasis: basis.FCC, latticeParameters: '立方；a = b = c，α = β = γ = 90°' },
  CsCl: { lattice: 'CsCl', formula: 'CsCl', coordinationNumbers: { Cs: 8, Cl: 8 }, sites: [group('cl-corner', 'Cl', 'corner', 8), group('cs-body', 'Cs', 'body', 1)], particles: makeParticles([{ element: 'Cl', position: 'corner', coordinates: corners }, { element: 'Cs', position: 'body', coordinates: body }]), periodicBasis: basis.CsCl, latticeParameters: '立方教学常规晶胞；角点 Cl⁻、体心 Cs⁺' },
  NaCl: { lattice: 'NaCl', formula: 'NaCl', coordinationNumbers: { Na: 6, Cl: 6 }, sites: [group('cl-corner', 'Cl', 'corner', 8), group('cl-face', 'Cl', 'face', 6), group('na-edge', 'Na', 'edge', 12), group('na-body', 'Na', 'body', 1)], particles: makeParticles([{ element: 'Cl', position: 'corner', coordinates: corners }, { element: 'Cl', position: 'face', coordinates: faces }, { element: 'Na', position: 'edge', coordinates: edges }, { element: 'Na', position: 'body', coordinates: body }]), periodicBasis: basis.NaCl, latticeParameters: '立方教学常规晶胞；Cl⁻ 为 FCC，Na⁺ 占八面体空隙' },
  diamond: { lattice: 'diamond', formula: 'C', coordinationNumbers: { C: 4 }, sites: [group('c-corner', 'C', 'corner', 8), group('c-face', 'C', 'face', 6), group('c-internal', 'C', 'internal', 4)], particles: makeParticles([{ element: 'C', position: 'corner', coordinates: corners }, { element: 'C', position: 'face', coordinates: faces }, { element: 'C', position: 'internal', coordinates: diamondInternal }]), periodicBasis: basis.diamond, latticeParameters: '金刚石立方常规晶胞；FCC 位点 + 4 个内部位点' },
}

export function effectiveCellCounts(scenario: Pick<UnitCellScenario, 'particles'>): Record<string, number> {
  return scenario.particles.reduce<Record<string, number>>((counts, particle) => { counts[particle.element] = (counts[particle.element] ?? 0) + particle.contribution; return counts }, {})
}

// Site table and formula have one source: the actual conventional-cell particles.
export function particleSiteGroups(particles: UnitCellScenario['particles']): UnitCellScenario['sites'] {
  const groups = new Map<string, UnitCellScenario['sites'][number]>()
  for (const p of particles) { const id = `${p.element.toLowerCase()}-${p.position}`; const existing = groups.get(id); if (existing) existing.displayed++; else groups.set(id, { id, element: p.element, position: p.position, sharedBy: p.sharedBy, displayed: 1 }) }
  return [...groups.values()]
}
export function cellFormula(scenario: Pick<UnitCellScenario, 'particles'>): { formula: string; units: number } {
  const counts = effectiveCellCounts(scenario); const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a
  const units = Object.values(counts).map(Math.round).reduce(gcd)
  const rank = (e: string) => ['Cs', 'Na', 'Ca', 'Zn', 'A', 'C', 'Cl', 'F', 'S'].indexOf(e)
  const formula = Object.entries(counts).sort(([a], [b]) => rank(a) - rank(b)).map(([e, n]) => e + (Math.round(n / units) === 1 ? '' : Math.round(n / units))).join('')
  return { formula, units }
}
Object.values(cellDefinitions).forEach(def => { def.sites = particleSiteGroups(def.particles); def.formula = cellFormula(def).formula })

export interface ReplicatedCell { id: string; offset: Fractional }
export function replicatedCells(dimensions: [number, number, number]): ReplicatedCell[] {
  const [nx, ny, nz] = dimensions; const result: ReplicatedCell[] = []
  for (let x = 0; x < nx; x += 1) for (let y = 0; y < ny; y += 1) for (let z = 0; z < nz; z += 1) result.push({ id: `cell-${x}-${y}-${z}`, offset: [x, y, z] })
  return result
}

export function periodicCoordination(scenario: Pick<UnitCellScenario, 'periodicBasis'>, basisSiteId: string): number {
  return periodicNeighbors(scenario, basisSiteId).length
}
export function periodicNeighbors(scenario: Pick<UnitCellScenario, 'periodicBasis'>, basisSiteId: string): Array<{ id: string; element: string; point: Fractional; distance: number }> {
  const center = scenario.periodicBasis.find((site) => site.id === basisSiteId)
  if (!center) return []
  const candidates: Array<{ id: string; element: string; point: Fractional; distance: number }> = []
  const hetero = new Set(scenario.periodicBasis.map(p => p.element)).size > 1
  for (let tx = -1; tx <= 1; tx += 1) for (let ty = -1; ty <= 1; ty += 1) for (let tz = -1; tz <= 1; tz += 1) {
    for (const site of scenario.periodicBasis) {
      if (hetero && site.element === center.element) continue
      const dx = site.fractional[0] + tx - center.fractional[0]; const dy = site.fractional[1] + ty - center.fractional[1]; const dz = site.fractional[2] + tz - center.fractional[2]
      const squared = dx * dx + dy * dy + dz * dz; if (squared > 1e-9) candidates.push({ id: `${site.id}:${tx}:${ty}:${tz}`, element: site.element, point: [site.fractional[0] + tx, site.fractional[1] + ty, site.fractional[2] + tz], distance: Math.sqrt(squared) })
    }
  }
  const nearest = Math.min(...candidates.map(p => p.distance))
  return candidates.filter(p => Math.abs(p.distance - nearest) < 1e-7)
}

export function uniqueCellParticles(scenario: Pick<UnitCellScenario, 'particles'>, dimensions: [number, number, number]) {
  const unique = new Map<string, UnitCellScenario['particles'][number] & { instanceId: string; point: Fractional; aliases: string[] }>()
  for (const cell of replicatedCells(dimensions)) for (const p of scenario.particles) {
    const point = p.fractional.map((n, i) => n + cell.offset[i]!) as Fractional; const key = `${p.element}:${point.join(':')}`; const found = unique.get(key)
    if (found) { if (!found.aliases.includes(p.id)) found.aliases.push(p.id) } else unique.set(key, { ...p, point, instanceId: key, aliases: [p.id] })
  }
  return [...unique.values()]
}
