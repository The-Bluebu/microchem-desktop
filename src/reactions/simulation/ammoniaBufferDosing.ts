import { bufferPointWithDoses, type BufferPoint } from '../expansion/ammonia-buffer/ammoniaModel'
import type { SimulationParameters, SimulationState } from './model'

export const ammoniaBufferTotalMmol = 5
export const ammoniaBufferDosingLimits = [4, 4] as const
const recipe = { totalMmol: ammoniaBufferTotalMmol, initialAmmoniumFraction: .5 }

export interface AmmoniaBufferDosingState extends SimulationState {
  ammoniaBufferDosing: BufferPoint
}

export function isAmmoniaBufferDosingState(state: SimulationState): state is AmmoniaBufferDosingState {
  return 'ammoniaBufferDosing' in state
}

function inventory(point: BufferPoint) {
  return { ammonia: point.ammoniaMmol / 1000, ammonium: point.ammoniumMmol / 1000 }
}

export function createAmmoniaBufferDosingSampler({ first, second }: SimulationParameters) {
  const start = bufferPointWithDoses(recipe, 0, 0)
  const end = bufferPointWithDoses(recipe, first, second)
  const initial = inventory(start)
  return (progress: number): AmmoniaBufferDosingState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const point = time === 0 ? start : time === 1 ? end : bufferPointWithDoses(recipe, time * first, time * second)
    return {
      time, fraction: time, initial, amounts: inventory(point),
      extent: (point.ammoniaMmol - start.ammoniaMmol) / 1000,
      endpoint: (end.ammoniaMmol - start.ammoniaMmol) / 1000,
      limitingSpecies: [], calculatedAtEquilibrium: true, ammoniaBufferDosing: point,
    }
  }
}
