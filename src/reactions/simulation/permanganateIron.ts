import { createPermanganateModel } from '../expansion/permanganate/permanganateModel'
import type { SimulationParameters, SimulationState } from './model'

export function createPermanganateIronSampler({ first, second }: SimulationParameters) {
  const model = createPermanganateModel({ permanganate: .5 / 1000, ferrous: first / 1000, proton: second / 1000 })
  const convert = (amounts: Record<string, number>) =>
    Object.fromEntries(Object.entries(amounts).map(([id, mmol]) => [id, mmol / 1000]))
  const initial = convert(model.at(0).amounts)
  return (progress: number): SimulationState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const fraction = time * time * (3 - 2 * time)
    const result = model.at(fraction)
    return {
      time, fraction, initial, amounts: convert(result.amounts),
      extent: result.extentMmol / 1000, endpoint: model.extentMaxMmol / 1000,
      limitingSpecies: [...model.limiting], electronMol: result.electronsDonatedMmol / 1000,
      calculatedAtEquilibrium: false,
    }
  }
}
