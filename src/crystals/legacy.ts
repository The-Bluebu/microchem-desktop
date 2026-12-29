import { cellDefinitions } from '../workbench/cells'
import type { CrystalStructure } from './schema'

/** Stable adapter only; existing scenarios, renderers and assessment IDs stay unchanged. */
export function adaptLegacyCell(lattice: keyof typeof cellDefinitions): CrystalStructure {
  const old = cellDefinitions[lattice]
  const spaceGroupNumber = ({ SC: 221, BCC: 229, FCC: 225, CsCl: 221, NaCl: 225, diamond: 227, CaF2: 225, ZnS: 216 })[lattice]
  const basis = old.periodicBasis.map(p => ({ ...p, sourceSiteId: p.id, occupancy: 1, disorderGroup: null }))
  const counts: Record<string, number> = {}; basis.forEach(p => { counts[p.element] = (counts[p.element] ?? 0) + 1 })
  return { schemaVersion: '1.0.0', id: `legacy-${lattice}`, conceptId: `legacy-ideal-${lattice}`, nameZh: `${lattice} 旧版理想模型`, nameEn: lattice, formula: old.formula, aliases: [], sourceNumbers: [], category: '旧版兼容', phase: lattice === 'ZnS' ? '闪锌矿' : lattice, hydrate: 'unknown', prototype: lattice, crystalSystem: 'cubic', cell: { convention: 'conventional', setting: 'legacy explicit basis', origin: 'legacy explicit origin', a: 1, b: 1, c: 1, alpha: 90, beta: 90, gamma: 90, unit: 'normalized', matrix: [[1,0,0],[0,1,0],[0,0,1]], volume: 1, spaceGroupNumber, spaceGroup: `No. ${spaceGroupNumber}`, symmetryOperations: [] }, asymmetricUnit: [], basis, counts, originalComposition: old.formula, z: null, connections: [], sourceKind: 'ideal', validation: 'ideal', source: null, conditions: { temperatureK: null, cellTemperatureK: null, pressureKPa: null }, limits: ['兼容旧理想几何；无实验长度，不作为已审核实验结构。'], capabilities: { view: true, selection: true, supercell: true, exportPng: true, bonds: false, hydrogenBonds: false, coordination: false, molecularGroups: false, atomLimit: 4000 } }
}
