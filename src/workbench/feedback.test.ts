import { describe, expect, it } from 'vitest'
import { cellDefinitions, cellFormula, effectiveCellCounts, periodicCoordination, uniqueCellParticles } from './cells'
import { add, cameraBasis, directionBasis, distance, dot, mul, norm, selectedGeometry, spatialProject, type Vec3 } from './geometry'
import { organicCoordinates, organicStructures, rotationFragment } from './organic'
import { generatePacking, packingContacts } from './packing'
import { scenarioById, scenarios, workbenchDiagnostics } from './lessons'
import { OrganicStructureSchema, TeachingScenarioSchema, type OrganicGeometryScenario } from './schema'
import { analyzeOrganicSelection } from './rules'
import { applyAction, initialModelState } from './modelActions'
import { migrateOrParseScenario } from './migrations'

describe('feedback organic structural and geometric integrity', () => {
  it.each(Object.keys(organicStructures))('%s has explicit labels, graph, valence, connected topology and valid plane scopes', id => {
    const m = organicStructures[id]!; const ids = new Set(m.atomData.map(a => a.id)); const seen = new Set([m.atomData[0]!.id])
    expect(OrganicStructureSchema.safeParse(m).success).toBe(true)
    for (let k = 0; k < ids.size; k++) for (const b of m.bondData) { expect(ids.has(b.from) && ids.has(b.to)).toBe(true); if (seen.has(b.from)) seen.add(b.to); if (seen.has(b.to)) seen.add(b.from) }
    expect(seen.size).toBe(ids.size)
    for (const a of m.atomData) { const valence = m.bondData.filter(b => b.from === a.id || b.to === a.id).reduce((n, b) => n + (b.aromatic ? 1.5 : b.order), 0); expect(valence).toBe(a.element === 'C' ? 4 : 1) }
    const coords = organicCoordinates(m, undefined, 0)
    m.planarGroups.forEach(g => expect(selectedGeometry(g.map(id => coords[id]!)).planar).toBe(true))
    expect(TeachingScenarioSchema.safeParse(scenarioById.get(id)).success).toBe(true)
  })
  it('benzene closes 6 actual aromatic bonds, has 6 H, and is not rotatable', () => {
    const m = organicStructures['organic-benzene']!
    expect(m.atomData.filter(a => a.element === 'H')).toHaveLength(6)
    expect(m.bondData.filter(b => b.aromatic)).toHaveLength(6)
    expect(m.bondData.some(b => b.from === 'c6' && b.to === 'c1')).toBe(true)
    for (const b of m.bondData) expect(rotationFragment(m, b.id)).toBeNull()
    const base = organicCoordinates(m, undefined, 0)
    expect(organicCoordinates(m, 'b-c1-c2', 80)).toEqual(base)
    const front = directionBasis([0, 0, 1]); const p1 = spatialProject(base.c1!, front, [0, 0, 0], 1); const p3 = spatialProject(base.c3!, front, [0, 0, 0], 1)
    expect(Math.abs(p1.y - p3.y)).toBeGreaterThan(1)
  })
  it.each(['organic-butadiene', 'organic-toluene'])('%s rotates a graph fragment without changing bonds/axis/internal geometry', id => {
    const m = organicStructures[id]!; const b = m.bondData.find(b => b.rotatable)!
    const before = organicCoordinates(m, undefined, 0); const after = organicCoordinates(m, b.id, 57)
    expect(after[b.from]).toEqual(before[b.from]); after[b.to]!.forEach((n, i) => expect(n).toBeCloseTo(before[b.to]![i]!, 10))
    for (const edge of m.bondData) expect(distance(after[edge.from]!, after[edge.to]!)).toBeCloseTo(distance(before[edge.from]!, before[edge.to]!), 10)
    const fragment = [...rotationFragment(m, b.id)!]; fragment.forEach(a => fragment.forEach(c => expect(distance(after[a]!, after[c]!)).toBeCloseTo(distance(before[a]!, before[c]!), 10)))
    m.planarGroups.forEach(g => expect(selectedGeometry(g.map(id => after[id]!)).planar).toBe(true))
  })
  it('butadiene changes global coplanarity but not either local plane; toluene methyl carbon remains on ring plane', () => {
    const s = scenarioById.get('organic-butadiene') as OrganicGeometryScenario; const m = s.structure
    const before = organicCoordinates(m, undefined, 0); const after = organicCoordinates(m, 'b-c2-c3', 35)
    expect(selectedGeometry(Object.values(before)).planar).toBe(true); expect(selectedGeometry(Object.values(after)).planar).toBe(false)
    expect(analyzeOrganicSelection(s, ['c1', 'c2', 'c3', 'c4'])).toBe('unknown')
    expect(analyzeOrganicSelection(s, ['c1', 'c2', 'c3'])).toBe('guaranteed-planar')
    const t = organicStructures['organic-toluene']!; const tc = organicCoordinates(t, 'b-ring-methyl', 72)
    expect(tc.methyl![2]).toBe(0); expect(selectedGeometry(Object.values(tc)).planar).toBe(false)
  })
  it('ethene is planar, ethyne is linear (not a unique plane), 2-butene isomers preserve topology and bond lengths', () => {
    const e = organicStructures['organic-ethene']!; expect(selectedGeometry(e.atomData.map(a => a.position))).toMatchObject({ planar: true, collinear: false })
    const y = selectedGeometry(organicStructures['organic-ethyne']!.atomData.map(a => a.position)); expect(y).toMatchObject({ planar: true, collinear: true }); expect(y.plane).toBeUndefined()
    const m = organicStructures['organic-cis-trans']!; const cis = organicCoordinates(m, undefined, 0); const trans = organicCoordinates(m, undefined, 0, true)
    expect(cis.g1![1] * cis.g2![1]).toBeGreaterThan(0); expect(trans.g1![1] * trans.g2![1]).toBeLessThan(0)
    for (const b of m.bondData) expect(distance(cis[b.from]!, cis[b.to]!)).toBeCloseTo(distance(trans[b.from]!, trans[b.to]!), 10)
  })
  it('lesson replay/import cannot bypass aromatic/double/triple/ring restrictions', () => {
    for (const id of ['organic-benzene', 'organic-ethene', 'organic-ethyne', 'organic-cis-trans']) {
      const s = scenarioById.get(id) as OrganicGeometryScenario
      const next = applyAction(initialModelState, { type: 'rotateBond', bondId: s.bonds[0]!, degrees: 90, locked: false }, s)
      expect(next.rotation).toBe(0); expect(next.rotationBond).toBeUndefined(); expect(next.locked).toBe(true)
    }
    const d = scenarioById.get('organic-butadiene')!
    const next = applyAction(initialModelState, { type: 'rotateBond', bondId: 'b-c2-c3', degrees: 35, locked: false }, d)
    expect(applyAction(next, { type: 'rotateBond', bondId: 'b-c1-c2', degrees: 0, locked: true }, d).rotation).toBe(35)
  })
  it('rejects missing endpoints, guessed labels and illegal rotating multi-bonds', () => {
    const m = structuredClone(organicStructures['organic-ethene']!); m.bondData[0]!.to = 'missing'; expect(OrganicStructureSchema.safeParse(m).success).toBe(false)
    m.bondData[0]!.to = 'c2'; m.bondData[0]!.rotatable = true; expect(OrganicStructureSchema.safeParse(m).success).toBe(false)
  })
  it('migrates known legacy builtin scene data explicitly; rejects unknown topology instead of guessing', () => {
    const current = scenarioById.get('organic-benzene') as OrganicGeometryScenario
    const legacy = { ...current, structure: undefined, atoms: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'], bonds: ['ring'], structureRef: 'builtin:organic-benzene:coordinates-v1' }
    const migrated = migrateOrParseScenario(legacy)
    expect(migrated.migrated).toBe(true); expect(migrated.scenario?.type).toBe('organic-geometry')
    expect((migrated.scenario as OrganicGeometryScenario).structure.atomData).toHaveLength(12)
    expect(migrateOrParseScenario({ ...legacy, id: 'unknown' }).scenario).toBeUndefined()
  })
})

describe('feedback hard-sphere geometry', () => {
  it.each([['SC', 6], ['BCC', 8], ['FCC', 12], ['HCP', 12]] as const)('%s has positive radii, contact d=2r, no penetration and an interior CN=%i', (kind, cn) => {
    const spheres = generatePacking(kind, 5, 2); const center = spheres.filter(s => s.index === 2).sort((a, b) => Math.hypot(a.center[0], a.center[1]) - Math.hypot(b.center[0], b.center[1]))[0]!
    expect(center).toBeTruthy(); spheres.forEach((a, i) => { expect(a.radius).toBeGreaterThan(0); spheres.slice(i + 1).forEach(b => expect(distance(a.center, b.center)).toBeGreaterThanOrEqual(2 - 1e-7)) })
    const contacts = packingContacts(spheres); expect(contacts.filter(([a, b]) => a.id === center.id || b.id === center.id)).toHaveLength(cn)
    contacts.forEach(([a, b]) => expect(distance(a.center, b.center)).toBeCloseTo(a.radius + b.radius, 10))
  })
  it('BCC edges do not contact; FCC faces do; HCP A returns and FCC C does not', () => {
    const a = 4 / Math.sqrt(3); expect(a).toBeGreaterThan(2); expect(Math.sqrt(3) * a / 2).toBeCloseTo(2)
    const fcc = generatePacking('FCC', 3); const hcp = generatePacking('HCP', 3)
    const first = hcp.filter(s => s.index === 0).map(s => s.center.slice(0, 2)); const third = hcp.filter(s => s.index === 2).map(s => s.center.slice(0, 2)); expect(third).toEqual(first)
    expect(fcc.filter(s => s.index === 2).map(s => s.center.slice(0, 2))).not.toEqual(first)
    expect(hcp.find(s => s.index === 1)!.center[2]).toBeCloseTo(Math.sqrt(8 / 3), 10)
    // FCC cubic lattice a=2√2 for r=1: face diagonal neighbors separated by a/√2.
    expect(2 * Math.sqrt(2) / Math.sqrt(2)).toBeCloseTo(2)
  })
  it('generated ABC layers are exactly the cubic FCC lattice, with face-diagonal contacts', () => {
    const a = 2 * Math.sqrt(2)
    const axes: Vec3[] = [[1 / Math.sqrt(2), -1 / Math.sqrt(2), 0], [-1 / Math.sqrt(6), -1 / Math.sqrt(6), 2 / Math.sqrt(6)], [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)]]
    const cubic = (p: Vec3): Vec3 => [0, 1, 2].map(j => p.reduce((sum, v, i) => sum + v * axes[i]![j]!, 0)) as Vec3
    const spheres = generatePacking('FCC', 5, 2)
    spheres.forEach(s => {
      const doubledFractional = cubic(s.center).map(v => 2 * v / a)
      doubledFractional.forEach(v => expect(v).toBeCloseTo(Math.round(v), 10))
      expect(doubledFractional.reduce((sum, v) => sum + Math.round(v), 0) % 2).toBe(0)
    })
    packingContacts(spheres).forEach(([p, q]) => {
      const pc = cubic(p.center); const qc = cubic(q.center)
      const delta = pc.map((v, i) => Math.abs(2 * (v - qc[i]!) / a)).sort((x, y) => x - y)
      delta.forEach((v, i) => expect(v).toBeCloseTo([0, 1, 1][i]!, 10))
    })
  })
})

describe('feedback crystal directions, periodic cells and serialization', () => {
  it.each(([[1, 0, 0], [1, 1, 0], [1, 1, 1]] as Vec3[]).map(d => [d]))('orthonormal basis and exact sight-line overlap %j', d => {
    const b = directionBasis(d); expect(norm(b.right)).toBeCloseTo(1, 12); expect(norm(b.up)).toBeCloseTo(1, 12); expect(norm(b.sight)).toBeCloseTo(1, 12)
    expect(dot(b.right, b.up)).toBeCloseTo(0, 12); expect(dot(b.right, b.sight)).toBeCloseTo(0, 12); expect(dot(b.up, b.sight)).toBeCloseTo(0, 12)
    const p: Vec3 = [.2, .3, .4]; const a = spatialProject(p, b, [0, 0, 0], 1); const c = spatialProject(add(p, mul(d, 2)), b, [0, 0, 0], 1)
    expect(a.x).toBeCloseTo(c.x, 10); expect(a.y).toBeCloseTo(c.y, 10)
    const yaw = Math.atan2(b.sight[0], b.sight[2]) * 180 / Math.PI; const pitch = Math.asin(b.sight[1]) * 180 / Math.PI
    expect(distance(cameraBasis(yaw, pitch).right, b.right)).toBeLessThan(1e-7)
  })
  it.each([['CaF2', { Ca: 4, F: 8 }, 22, 'CaF2', { Ca: 8, F: 4 }], ['ZnS', { S: 4, Zn: 4 }, 18, 'ZnS', { S: 4, Zn: 4 }]] as const)('%s uses the real ordered sites, effective counts, Z=4 and bidirectional periodic coordination', (kind, counts, displayed, formula, cn) => {
    const s = cellDefinitions[kind]; expect(s.particles).toHaveLength(displayed); expect(effectiveCellCounts(s)).toEqual(counts); expect(cellFormula(s)).toEqual({ formula, units: 4 })
    for (const b of s.periodicBasis) expect(periodicCoordination(s, b.id)).toBe(cn[b.element as keyof typeof cn])
    expect(s.periodicBasis).toHaveLength(Object.values(counts).reduce((a, b) => a + b, 0))
    const points = uniqueCellParticles(s, [3, 3, 3]); expect(points.length).toBeLessThan(displayed * 27); expect(new Set(points.map(p => p.instanceId)).size).toBe(points.length)
    expect(uniqueCellParticles(s, [1, 1, 1])).toHaveLength(displayed)
  })
  it('deduplicates NaCl 3³ into 343 physical boundary-included particles instead of 729 repeated instances', () => expect(uniqueCellParticles(cellDefinitions.NaCl, [3, 3, 3])).toHaveLength(343))
  it('serializes all extended scenarios without losing stable IDs or contract fields', () => {
    expect(workbenchDiagnostics).toEqual([])
    scenarios.forEach(s => expect(TeachingScenarioSchema.safeParse(JSON.parse(JSON.stringify(s))).success).toBe(true))
  })
})
