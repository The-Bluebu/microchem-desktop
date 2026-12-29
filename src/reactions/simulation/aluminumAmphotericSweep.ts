import { amphotericPoint, type AmphotericParameters, type AmphotericPoint } from '../expansion/aluminum-amphoteric/amphotericModel'
import type { SimulationParameters, SimulationState } from './model'

export const aluminumSweepLimits = [4, 10] as const
export const aluminumSweepTotalMmol = 1

export interface AluminumAmphotericSweepState extends SimulationState {
  aluminumAmphoteric: AmphotericPoint
  aluminumParameters: AmphotericParameters
}

export function isAluminumAmphotericSweepState(state: SimulationState): state is AluminumAmphotericSweepState {
  return 'aluminumAmphoteric' in state
}

function amounts(point: AmphotericPoint) {
  return {
    'aluminium-hydroxide': point.solidAluminum / 1000,
    'aluminium-ion': point.acidAluminum / 1000,
    tetrahydroxoaluminate: point.alkalineAluminum / 1000,
    hydroxide: point.baseRetained / 1000,
  }
}

export function createAluminumAmphotericSweepSampler({ first, second }: SimulationParameters) {
  const parameters: AmphotericParameters = {
    aluminumMmol: aluminumSweepTotalMmol, first: 'acid',
    firstEquivalents: first, oppositeEquivalents: second,
  }
  const start = amphotericPoint(parameters, 0)
  const end = amphotericPoint(parameters, 1)
  const initial = amounts(start)
  return (progress: number): AluminumAmphotericSweepState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const point = time === 0 ? start : time === 1 ? end : amphotericPoint(parameters, time)
    return {
      time, fraction: time, initial, amounts: amounts(point),
      extent: (point.acidAluminum + point.alkalineAluminum) / 1000,
      endpoint: (end.acidAluminum + end.alkalineAluminum) / 1000,
      limitingSpecies: [], calculatedAtEquilibrium: false,
      aluminumAmphoteric: point, aluminumParameters: parameters,
    }
  }
}
