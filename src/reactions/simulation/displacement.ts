import type { SimulationState } from './model'
import type { SceneKind } from '../data/flagships'

export function displacementPair(kind: SceneKind) {
  if (kind === 'iron-copper-displacement') return {
    metal: 'iron-metal', ion: 'cupric', released: 'ferrous', deposit: 'copper-metal',
    labels: ['Fe', 'Cu²⁺', 'Fe²⁺', 'Cu'], valence: 2,
  } as const
  if (kind === 'copper-silver-cell-net') return {
    metal: 'copper-metal', ion: 'silver-ion', released: 'cupric', deposit: 'silver-metal',
    labels: ['Cu', 'Ag⁺', 'Cu²⁺', 'Ag'], valence: 1,
  } as const
}

export type DisplacementPair = NonNullable<ReturnType<typeof displacementPair>>

export function displacementInventory(pair: DisplacementPair, state: SimulationState) {
  function get(id: string) {
    const n = state.amounts[id]
    if (n === undefined) throw new Error('缺少置换库存 ' + id)
    return n
  }
  const metal = get(pair.metal), ion = get(pair.ion), released = get(pair.released), deposit = get(pair.deposit)
  return { metal, ion, released, deposit, cations: ion + released, positive: pair.valence * ion + 2 * released,
    donated: 2 * released, accepted: pair.valence * deposit }
}

export function displacementCsv(pair: DisplacementPair, sampler: (progress: number) => SimulationState) {
  const header = ['progress', ...pair.labels.map(label => label + '_mol'), 'cation_mol', 'positive_charge_mol_e', 'donated_mol_e', 'accepted_mol_e']
  const rows = Array.from({ length: 101 }, (_, i) => {
    const p = displacementInventory(pair, sampler(i / 100))
    return [i / 100, p.metal, p.ion, p.released, p.deposit, p.cations, p.positive, p.donated, p.accepted].join(',')
  })
  return '\uFEFF' + [header.join(','), ...rows].join('\r\n')
}
