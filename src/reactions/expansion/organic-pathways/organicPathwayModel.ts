import { reviewedOrganicStructure } from '../../data/reviewed-organic-structure'

type Element = 'C' | 'H' | 'O' | 'Br'

interface Atom {
  id: string
  element: Element
  charge: number
}

export interface Bond {
  a: string
  b: string
  order: 1 | 2
}

interface BondGraph {
  atoms: readonly Atom[]
  bonds: readonly Bond[]
}

export type PathwayId = 'substitution' | 'elimination'
export const trackedAtoms = ['C2', 'C3', 'Br', 'O', 'H31'] as const
export type TrackedAtom = typeof trackedAtoms[number]

const atom = (id: string, element: Element, charge = 0): Atom => ({ id, element, charge })
const bond = (a: string, b: string, order: 1 | 2 = 1): Bond => ({ a, b, order })
const key = ({ a, b }: Bond) => [a, b].sort().join('/')
const substrateHydrogens = [
  ['C1', 'H11', 'H12', 'H13'], ['C2', 'H2'], ['C3', 'H31', 'H32'], ['C4', 'H41', 'H42', 'H43'],
] as const

const substrate: BondGraph = {
  atoms: [atom('C1', 'C'), atom('C2', 'C'), atom('C3', 'C'), atom('C4', 'C'), atom('Br', 'Br'),
    ...substrateHydrogens.flatMap(([, ...hydrogens]) => hydrogens.map((id) => atom(id, 'H')))],
  bonds: [bond('C1', 'C2'), bond('C2', 'C3'), bond('C3', 'C4'), bond('C2', 'Br'),
    ...substrateHydrogens.flatMap(([carbon, ...hydrogens]) => hydrogens.map((id) => bond(carbon, id)))],
}

const hydroxide: BondGraph = { atoms: [atom('O', 'O', -1), atom('HO', 'H')], bonds: [bond('O', 'HO')] }
const ethoxide: BondGraph = {
  atoms: [atom('O', 'O', -1), atom('E1', 'C'), atom('E2', 'C'), atom('HE11', 'H'), atom('HE12', 'H'),
    atom('HE21', 'H'), atom('HE22', 'H'), atom('HE23', 'H')],
  bonds: [bond('O', 'E1'), bond('E1', 'E2'), bond('E1', 'HE11'), bond('E1', 'HE12'), bond('E2', 'HE21'),
    bond('E2', 'HE22'), bond('E2', 'HE23')],
}

function findRecord(suffix: string) {
  const record = reviewedOrganicStructure.find(({ id }) => id === `rx-reviewed-${suffix}`)
  if (!record) throw new Error('取代与消去资料编号未登记。')
  return record
}

const definitions = {
  substitution: {
    title: '取代 · SN2', record: findRecord('sn2-bromobutane-inversion'), partner: hydroxide,
    remove: [bond('C2', 'Br')], replace: [bond('C2', 'O')],
    before: '(S)-2-溴丁烷与氢氧根', after: '(R)-丁-2-醇与溴离子',
    stereo: 'SN2 表示双分子亲核取代。这个实例的 C2 发生构型反转，教材给出的端点构型为 S 和 R。二维图表示连接关系，端点标签给出立体构型。',
  },
  elimination: {
    title: '消去 · E2', record: findRecord('e2-bromobutane-but-2-ene'), partner: ethoxide,
    remove: [bond('C2', 'Br'), bond('C3', 'H31'), bond('C2', 'C3')], replace: [bond('O', 'H31'), bond('C2', 'C3', 2)],
    before: '2-溴丁烷与乙氧基负离子', after: '丁-2-烯、乙醇与溴离子',
    stereo: 'E2 表示双分子消去。图中 E1、E2 是乙氧基的两个碳编号。选取形成丁-2-烯的一条支路，C2 和 C3 成为双键碳。产物的 E/Z 构型和支路比例另行研究。',
  },
} as const

function buildPathway(id: PathwayId) {
  const definition = definitions[id]
  const start: BondGraph = {
    atoms: [...substrate.atoms, ...definition.partner.atoms],
    bonds: [...substrate.bonds, ...definition.partner.bonds],
  }
  const replaced = new Set(definition.remove.map(key))
  const end: BondGraph = {
    atoms: start.atoms.map((entry) => ({ ...entry, charge: entry.id === 'Br' ? -1 : 0 })),
    bonds: [...start.bonds.filter((entry) => !replaced.has(key(entry))), ...definition.replace],
  }
  return { ...definition, id, start, end, changes: changedBonds(start, end) }
}

export interface BondChange {
  a: string
  b: string
  from: 0 | 1 | 2
  to: 0 | 1 | 2
}

function changedBonds(start: BondGraph, end: BondGraph): BondChange[] {
  const before = new Map(start.bonds.map((item) => [key(item), item]))
  const after = new Map(end.bonds.map((item) => [key(item), item]))
  return Array.from(new Set([...before.keys(), ...after.keys()])).flatMap((pair) => {
    const first = before.get(pair)
    const last = after.get(pair)
    const from = first?.order ?? 0
    const to = last?.order ?? 0
    return from === to ? [] : [{ a: (first ?? last)!.a, b: (first ?? last)!.b, from, to }]
  })
}

export const pathways = { substitution: buildPathway('substitution'), elimination: buildPathway('elimination') }

export function atomTally(atoms: readonly Atom[]) {
  const elements: Record<Element, number> = { C: 0, H: 0, O: 0, Br: 0 }
  let charge = 0
  for (const entry of atoms) {
    elements[entry.element] += 1
    charge += entry.charge
  }
  return { elements, charge }
}

export function linkedAtoms(graph: BondGraph, id: string) {
  return graph.bonds.filter(({ a, b }) => a === id || b === id)
    .map(({ a, b, order }) => ({ neighbor: a === id ? b : a, order }))
    .sort((first, second) => first.neighbor.localeCompare(second.neighbor))
}

export function connectedGroups(graph: BondGraph) {
  const pending = new Map(graph.atoms.map((entry) => [entry.id, entry]))
  const groups = []
  while (pending.size) {
    const first = pending.values().next().value!
    pending.delete(first.id)
    const group = [first]
    for (const entry of group) {
      for (const { neighbor } of linkedAtoms(graph, entry.id)) {
        const next = pending.get(neighbor)
        if (next) {
          pending.delete(neighbor)
          group.push(next)
        }
      }
    }
    groups.push(group)
  }
  return groups
}

export function atomLedger(path: typeof pathways[PathwayId], id: string) {
  return {
    before: linkedAtoms(path.start, id), after: linkedAtoms(path.end, id),
    chargeBefore: path.start.atoms.find((entry) => entry.id === id)?.charge ?? 0,
    chargeAfter: path.end.atoms.find((entry) => entry.id === id)?.charge ?? 0,
  }
}

export function mappingCsv() {
  const headers = ['支路', '反应式编号', '原子编号', '元素', '初态邻接（键级）', '末态邻接（键级）', '初态形式电荷', '末态形式电荷', '出处']
  const lines = Object.values(pathways).flatMap((path) => path.start.atoms.map(({ id, element }) => {
    const ledger = atomLedger(path, id)
    const connections = (neighbors: ReturnType<typeof linkedAtoms>) => neighbors.map(({ neighbor, order }) => `${neighbor}(${order})`).join(' ')
    return [path.title, path.record.id, id, element, connections(ledger.before), connections(ledger.after),
      ledger.chargeBefore, ledger.chargeAfter, path.record.sources?.[0]?.url ?? '']
  }))
  return '\uFEFF' + [headers, ...lines].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\r\n') + '\r\n'
}
