import { hydrateState, type HydrationState } from '../expansion/nacl-hydration/naclHydrationModel'
import type { SimulationParameters, SimulationState } from './model'

export interface HydrationFrame extends SimulationState {
  hydration: HydrationState
}

export function isHydrationFrame(state: SimulationState): state is HydrationFrame {
  return 'hydration' in state
}

function inventory(p: HydrationState) {
  return { 'sodium-chloride': p.solidMmol / 1000, 'sodium-ion': p.sodiumMmol / 1000, chloride: p.chlorideMmol / 1000 }
}

export function createHydrationSampler({ first, second }: SimulationParameters) {
  const params = { saltG: first, waterG: 10 + Math.min(90, Math.max(0, second)), layers: 2 } as const
  const initial = inventory(hydrateState(params, 0))
  const endpoint = hydrateState(params, 1).sodiumMmol / 1000
  return (progress: number): HydrationFrame => {
    const time = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0
    const hydration = hydrateState(params, time)
    return {
      time, fraction: time, initial, amounts: inventory(hydration), hydration,
      extent: hydration.sodiumMmol / 1000, endpoint, limitingSpecies: [], calculatedAtEquilibrium: false,
    }
  }
}
