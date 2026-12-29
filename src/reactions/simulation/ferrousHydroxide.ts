import { createIronHydroxideModel } from '../expansion/iron-hydroxide/ironHydroxideModel'
import type { SimulationParameters, SimulationState } from './model'

export function createFerrousHydroxideSampler({ first, second }: SimulationParameters) {
  const model = createIronHydroxideModel({ ferrousMmol: first / 1000, oxygenMmol: second / 1000 })
  const amounts = (point: ReturnType<typeof model.at>) => ({
    'iron-ii-hydroxide': point.ferrousMmol / 1000,
    'iron-iii-hydroxide': point.ferricMmol / 1000,
    oxygen: point.oxygenMmol / 1000,
    water: point.waterMmol / 1000,
  })
  const initial = amounts(model.at(0))
  return (progress: number): SimulationState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const fraction = time * time * (3 - 2 * time)
    const point = model.at(fraction)
    return {
      time, fraction, initial, amounts: amounts(point), extent: point.extentMmol / 1000,
      endpoint: model.extentMaxMmol / 1000, limitingSpecies: [...model.limitingSpecies],
      calculatedAtEquilibrium: false, electronMol: point.electronsLostMmol / 1000,
    }
  }
}
