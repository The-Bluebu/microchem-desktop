import type { BondOrder, ElementSymbol, MolecularAtom, MolecularGraph } from './schema'
import { GRAPH_SCHEMA_VERSION, MolecularGraphSchema } from './schema'

// Pedagogical order for the supported first set: central main-group atoms first,
// then H and terminal atoms. This displays NH3/NH4 rather than H3N/H4N.
const FORMULA_ORDER = ['C', 'N', 'P', 'S', 'H', 'O', 'F', 'Cl'] as const

export function cloneGraph(graph: MolecularGraph): MolecularGraph {
  return structuredClone(graph)
}

export function graphFormula(graph: MolecularGraph): string {
  const counts = new Map<string, number>()
  graph.atoms.forEach((atom) => counts.set(atom.element, (counts.get(atom.element) ?? 0) + 1))
  const entries = [...counts.entries()].sort(([left], [right]) => {
    const leftIndex = FORMULA_ORDER.indexOf(left as (typeof FORMULA_ORDER)[number])
    const rightIndex = FORMULA_ORDER.indexOf(right as (typeof FORMULA_ORDER)[number])
    return (leftIndex < 0 ? 99 : leftIndex) - (rightIndex < 0 ? 99 : rightIndex)
  })
  return entries.map(([element, count]) => `${element}${count === 1 ? '' : count}`).join('') || '—'
}

export function netCharge(graph: MolecularGraph): number {
  return graph.atoms.reduce((sum, atom) => sum + atom.formalCharge, 0)
}

export function atomBondOrder(graph: MolecularGraph, atomId: string): number {
  return graph.bonds.reduce((sum, bond) => bond.atom1Id === atomId || bond.atom2Id === atomId ? sum + bond.order : sum, 0)
}

export function atomDegree(graph: MolecularGraph, atomId: string): number {
  return graph.bonds.filter((bond) => bond.atom1Id === atomId || bond.atom2Id === atomId).length
}

export function neighborIds(graph: MolecularGraph, atomId: string): string[] {
  return graph.bonds.flatMap((bond) => bond.atom1Id === atomId ? [bond.atom2Id] : bond.atom2Id === atomId ? [bond.atom1Id] : [])
}

export function makeAtom(element: ElementSymbol, index: number, x?: number, y?: number): MolecularAtom {
  const column = index % 5
  const row = Math.floor(index / 5)
  return { id: `a-${crypto.randomUUID()}`, element, x: x ?? 120 + column * 88, y: y ?? 110 + row * 88, lonePairs: 0, formalCharge: 0 }
}

export function addAtom(graph: MolecularGraph, element: ElementSymbol, x?: number, y?: number): MolecularGraph {
  return { ...cloneGraph(graph), atoms: [...graph.atoms, makeAtom(element, graph.atoms.length, x, y)] }
}

export function removeAtom(graph: MolecularGraph, atomId: string): MolecularGraph {
  return { ...cloneGraph(graph), atoms: graph.atoms.filter((atom) => atom.id !== atomId), bonds: graph.bonds.filter((bond) => bond.atom1Id !== atomId && bond.atom2Id !== atomId) }
}

export function moveAtom(graph: MolecularGraph, atomId: string, x: number, y: number): MolecularGraph {
  return { ...cloneGraph(graph), atoms: graph.atoms.map((atom) => atom.id === atomId ? { ...atom, x, y } : atom) }
}

export function setAtomProperty(graph: MolecularGraph, atomId: string, patch: Partial<Pick<MolecularAtom, 'lonePairs' | 'formalCharge'>>): MolecularGraph {
  return { ...cloneGraph(graph), atoms: graph.atoms.map((atom) => atom.id === atomId ? { ...atom, ...patch } : atom) }
}

export function setBond(graph: MolecularGraph, atom1Id: string, atom2Id: string, order: BondOrder): MolecularGraph {
  if (atom1Id === atom2Id) return graph
  const existing = graph.bonds.find((bond) => [bond.atom1Id, bond.atom2Id].includes(atom1Id) && [bond.atom1Id, bond.atom2Id].includes(atom2Id))
  if (existing) return { ...cloneGraph(graph), bonds: graph.bonds.map((bond) => bond.id === existing.id ? { ...bond, order } : bond) }
  return { ...cloneGraph(graph), bonds: [...graph.bonds, { id: `b-${crypto.randomUUID()}`, atom1Id, atom2Id, order }] }
}

export function removeBond(graph: MolecularGraph, bondId: string): MolecularGraph {
  return { ...cloneGraph(graph), bonds: graph.bonds.filter((bond) => bond.id !== bondId) }
}

export function suggestedLayout(graph: MolecularGraph): MolecularGraph {
  if (graph.atoms.length < 2) return cloneGraph(graph)
  const centerX = 310
  const centerY = 215
  const radius = Math.min(155, 55 + graph.atoms.length * 9)
  return {
    ...cloneGraph(graph),
    atoms: graph.atoms.map((atom, index) => ({
      ...atom,
      x: centerX + radius * Math.cos((index * Math.PI * 2) / graph.atoms.length - Math.PI / 2),
      y: centerY + radius * Math.sin((index * Math.PI * 2) / graph.atoms.length - Math.PI / 2),
    })),
  }
}

export function normalizeFormula(formula: string): string {
  return formula.replace(/[₀-₉]/g, (value) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(value)))
}

function compatibleAtom(left: MolecularAtom, right: MolecularAtom, strict = false): boolean {
  return left.element === right.element && (!strict || (left.formalCharge === right.formalCharge && left.lonePairs === right.lonePairs))
}

function bondOrderBetween(graph: MolecularGraph, leftId: string, rightId: string): number {
  return graph.bonds.find((bond) => [bond.atom1Id, bond.atom2Id].includes(leftId) && [bond.atom1Id, bond.atom2Id].includes(rightId))?.order ?? 0
}

export function areIsomorphic(left: MolecularGraph, right: MolecularGraph, strict = false): boolean {
  if (left.atoms.length !== right.atoms.length || left.bonds.length !== right.bonds.length) return false
  const candidates = left.atoms.map((atom) => right.atoms.filter((candidate) => compatibleAtom(atom, candidate, strict) && atomDegree(left, atom.id) === atomDegree(right, candidate.id)))
  if (candidates.some((list) => list.length === 0)) return false
  const order = left.atoms.map((_, index) => index).sort((a, b) => candidates[a]!.length - candidates[b]!.length)
  const mapping = new Map<string, string>()
  const used = new Set<string>()
  const search = (position: number): boolean => {
    if (position === order.length) return true
    const leftAtom = left.atoms[order[position]!]!
    for (const rightAtom of candidates[order[position]!]!) {
      if (used.has(rightAtom.id)) continue
      let consistent = true
      for (const [mappedLeft, mappedRight] of mapping) {
        if (bondOrderBetween(left, leftAtom.id, mappedLeft) !== bondOrderBetween(right, rightAtom.id, mappedRight)) { consistent = false; break }
      }
      if (!consistent) continue
      mapping.set(leftAtom.id, rightAtom.id); used.add(rightAtom.id)
      if (search(position + 1)) return true
      mapping.delete(leftAtom.id); used.delete(rightAtom.id)
    }
    return false
  }
  return search(0)
}

export function containsSubstructure(graph: MolecularGraph, target: MolecularGraph): boolean {
  if (target.atoms.length > graph.atoms.length || target.bonds.length > graph.bonds.length) return false
  const subsetSize = target.atoms.length
  const choose = (start: number, picked: MolecularAtom[]): boolean => {
    if (picked.length === subsetSize) {
      const ids = new Set(picked.map((atom) => atom.id))
      const candidate: MolecularGraph = { schemaVersion: GRAPH_SCHEMA_VERSION, atoms: picked, bonds: graph.bonds.filter((bond) => ids.has(bond.atom1Id) && ids.has(bond.atom2Id)) }
      return areIsomorphic(candidate, target)
    }
    for (let index = start; index <= graph.atoms.length - (subsetSize - picked.length); index += 1) if (choose(index + 1, [...picked, graph.atoms[index]!])) return true
    return false
  }
  return choose(0, [])
}

export function graphFromAtoms(elements: ElementSymbol[], bonds: Array<[number, number, BondOrder]>, lonePairs: Record<number, number> = {}, charges: Record<number, number> = {}): MolecularGraph {
  const atoms = elements.map((element, index) => ({ id: `a${index}`, element, x: 100 + (index % 5) * 90, y: 100 + Math.floor(index / 5) * 90, lonePairs: lonePairs[index] ?? 0, formalCharge: charges[index] ?? 0 }))
  return MolecularGraphSchema.parse({ schemaVersion: GRAPH_SCHEMA_VERSION, atoms, bonds: bonds.map(([left, right, order], index) => ({ id: `b${index}`, atom1Id: atoms[left]!.id, atom2Id: atoms[right]!.id, order })) })
}

export function graphToSerializableMolfile(graph: MolecularGraph): string {
  const atomLines = graph.atoms.map((atom) => `${atom.x.toFixed(4).padStart(10)}${(-atom.y).toFixed(4).padStart(10)}    0.0000 ${atom.element.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`)
  const indexById = new Map(graph.atoms.map((atom, index) => [atom.id, index + 1]))
  const bondLines = graph.bonds.map((bond) => `${String(indexById.get(bond.atom1Id)).padStart(3)}${String(indexById.get(bond.atom2Id)).padStart(3)}${String(bond.order).padStart(3)}  0  0  0  0`)
  const charged = graph.atoms.map((atom, index) => [index + 1, atom.formalCharge] as const).filter(([, charge]) => charge !== 0)
  const chargeLine = charged.length ? `M  CHG${String(charged.length).padStart(3)}${charged.map(([index, charge]) => `${String(index).padStart(4)}${String(charge).padStart(4)}`).join('')}` : ''
  return ['MicroChem Stage 3', '  Codex', '', `${String(graph.atoms.length).padStart(3)}${String(graph.bonds.length).padStart(3)}  0  0  0  0            999 V2000`, ...atomLines, ...bondLines, ...(chargeLine ? [chargeLine] : []), 'M  END'].join('\n')
}

export function graphFromMolfile(molfile: string): MolecularGraph | null {
  const lines = molfile.replace(/\r/g, '').split('\n')
  const countsIndex = lines.findIndex((line) => line.includes('V2000'))
  if (countsIndex < 0) return null
  const countsLine = lines[countsIndex]!
  const atomCount = Number(countsLine.slice(0, 3))
  const bondCount = Number(countsLine.slice(3, 6))
  if (!Number.isInteger(atomCount) || !Number.isInteger(bondCount)) return null
  const atoms = lines.slice(countsIndex + 1, countsIndex + 1 + atomCount).map((line, index) => ({ id: `a${index}`, element: line.slice(31, 34).trim(), x: Number(line.slice(0, 10)) * 55 + 300, y: -Number(line.slice(10, 20)) * 55 + 210, lonePairs: 0, formalCharge: 0 }))
  const supported = new Set(['H', 'C', 'N', 'O', 'F', 'P', 'S', 'Cl'])
  if (atoms.some((atom) => !supported.has(atom.element))) return null
  const bonds = lines.slice(countsIndex + 1 + atomCount, countsIndex + 1 + atomCount + bondCount).map((line, index) => ({ id: `b${index}`, atom1Id: atoms[Number(line.slice(0, 3)) - 1]?.id, atom2Id: atoms[Number(line.slice(3, 6)) - 1]?.id, order: Number(line.slice(6, 9)) }))
  for (const line of lines) if (line.startsWith('M  CHG')) {
    const count = Number(line.slice(6, 9))
    for (let index = 0; index < count; index += 1) {
      const atomIndex = Number(line.slice(9 + index * 8, 13 + index * 8)) - 1
      const charge = Number(line.slice(13 + index * 8, 17 + index * 8))
      if (atoms[atomIndex]) atoms[atomIndex]!.formalCharge = charge
    }
  }
  const result = MolecularGraphSchema.safeParse({ schemaVersion: GRAPH_SCHEMA_VERSION, atoms, bonds })
  return result.success ? result.data : null
}
