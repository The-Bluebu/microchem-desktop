import { limewaterState } from '../expansion/limewater/limewaterModel'
import type { SimulationParameters, SimulationState } from './model'

export const limewaterSweepLimits = [4, 26] as const
export const limewaterSweepVolumeL = 1

export interface LimewaterCarbonSweepState extends SimulationState {
  limewaterCarbonSweep: ReturnType<typeof limewaterState>
}

export function isLimewaterCarbonSweepState(state: SimulationState): state is LimewaterCarbonSweepState {
  return 'limewaterCarbonSweep' in state
}

function amounts(point: ReturnType<typeof limewaterState>) {
  return {
    'calcium-carbonate': point.solid * limewaterSweepVolumeL,
    'calcium-ion': point.calcium * limewaterSweepVolumeL,
    'carbon-dioxide': point.neutral * limewaterSweepVolumeL,
    'hydrogen-carbonate': point.bicarbonate * limewaterSweepVolumeL,
    carbonate: point.carbonate * limewaterSweepVolumeL,
  }
}

export function createLimewaterCarbonSweepSampler({ first, second }: SimulationParameters) {
  const setup = { calciumMmolPerL: first, alkalinityOffsetMmolPerL: 0, carbonMaximumMmolPerL: second }
  const start = limewaterState(setup, 0)
  const end = limewaterState(setup, second)
  const initial = amounts(start)
  return (progress: number): LimewaterCarbonSweepState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const point = time === 0 || second === 0 ? start : time === 1 ? end : limewaterState(setup, time * second)
    return {
      time, fraction: time, initial, amounts: amounts(point),
      extent: point.solid * limewaterSweepVolumeL, endpoint: end.solid * limewaterSweepVolumeL,
      limitingSpecies: [], calculatedAtEquilibrium: true, reactionQuotient: point.ionProduct,
      limewaterCarbonSweep: point,
    }
  }
}
