import { solveAqueousAcidBase } from '../core/aqueous'
import type { SceneKind } from '../data/flagships'
import { waterKw } from '../expansion/electrolytes/electrolyteModel'
import type { SimulationParameters, SimulationState } from './model'

export const amines = {
  'aniline-dilution': { id: 'aniline', acid: 'anilinium', kb: 4.3e-10, label: '加水（mL）', max: 200, dose: 90 },
  'methylamine-acid': { id: 'methylamine', acid: 'methylammonium', kb: 4.4e-4, label: '强酸当量（µmol）', max: 8, dose: 8 },
  'dimethylamine-salt': { id: 'dimethylamine', acid: 'dimethylammonium', kb: 5.9e-4, label: '共轭酸盐（µmol）', max: 8, dose: 4 },
} as const
export type AmineKind = keyof typeof amines
export function isAmine(kind: SceneKind): kind is AmineKind {
  return Object.hasOwn(amines, kind)
}

function solve(kind: AmineKind, base: number, dose: number) {
  const config = amines[kind]
  const volume = kind === 'aniline-dilution' ? (10 + dose) / 1000 : .001
  const salt = kind === 'dimethylamine-salt' ? dose : 0
  const chloride = kind === 'aniline-dilution' ? 0 : dose
  const total = (base + salt) * 1e-6 / volume
  const result = solveAqueousAcidBase({
    kw: waterKw,
    families: [{ id: config.id, total, fullyProtonatedCharge: 1, ka: [waterKw / config.kb] }],
    spectators: [{ id: 'chloride', charge: -1, concentration: chloride * 1e-6 / volume }],
  })
  const [bh, b] = result.distributions[0]!.states
  const bound = bh!.concentration * volume
  return {
    kind, dose, volume, chloride, pH: result.pH, oh: result.hydroxide, hydrogen: result.hydrogen,
    free: b!.concentration * volume, bound, net: bound - salt * 1e-6,
    fraction: total ? bh!.fraction : null, charge: result.chargeResidual,
    quotient: total ? bh!.concentration * result.hydroxide / b!.concentration : undefined,
  }
}

export interface AmineFrame extends SimulationState {
  amine: ReturnType<typeof solve>
}

export function hasAmine(state: SimulationState): state is AmineFrame {
  return 'amine' in state
}

export function amineSampler(kind: AmineKind, { first, second }: SimulationParameters) {
  const config = amines[kind]
  const totalDose = Math.max(0, Math.min(second, config.max))
  const start = solve(kind, first, 0)
  const end = solve(kind, first, totalDose)
  const inventory = (p: AmineFrame['amine']) => ({
    [config.id]: p.free, [config.acid]: p.bound, chloride: p.chloride * 1e-6,
    hydroxide: p.oh * p.volume, hydronium: p.hydrogen * p.volume,
  })
  const initial = inventory(start)
  return (progress: number): AmineFrame => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(progress, 1)) : 0
    const p = time === 0 ? start : time === 1 ? end : solve(kind, first, totalDose * time)
    return {
      time, fraction: time, initial, amounts: inventory(p), amine: p,
      extent: p.net - start.net, endpoint: end.net - start.net, limitingSpecies: [],
      calculatedAtEquilibrium: true, reactionQuotient: p.quotient,
    }
  }
}

export function amineCsv(sample: (time: number) => SimulationState) {
  const rows = Array.from({ length: 101 }, (_, i) => {
    const state = sample(i / 100)
    if (!hasAmine(state)) throw new Error('缺少胺族平衡读数')
    const p = state.amine
    return [i, p.kind, p.volume, p.chloride, p.pH, p.free, p.bound, p.net, p.oh, p.fraction, p.charge].join(',')
  })
  return ['progress_pct,model,volume_L,chloride_umol,pH,B_mol,BH_mol,net_BH_mol,OH_M,BH_fraction,charge_residual_M', ...rows].join('\r\n')
}
