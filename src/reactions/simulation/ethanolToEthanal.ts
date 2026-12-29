import { prepareStoichiometry } from '../core'
import { oxidationReactions } from '../expansion/ethanol-oxidation/ethanolOxidationModel'
import type { SimulationParameters, SimulationState } from './model'

export function createEthanolToEthanalSampler({ first, second }: SimulationParameters) {
  const initial = { ethanol: first * 1e-6, oxygen: second * 1e-6 }
  const inventory = prepareStoichiometry(oxidationReactions[0], initial)
  return (progress: number): SimulationState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const fraction = time * time * (3 - 2 * time)
    const { amounts, extent } = inventory.sample(fraction * inventory.maxExtent)
    return {
      time, fraction, initial, amounts, extent,
      endpoint: inventory.maxExtent, limitingSpecies: [...inventory.limitingSpecies],
      electronMol: 2 * (amounts.ethanal ?? 0), calculatedAtEquilibrium: false,
    }
  }
}
