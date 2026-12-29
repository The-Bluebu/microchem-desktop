import { solveAqueousAcidBase } from '../core/aqueous'
import { acetateKa, waterKw } from '../expansion/electrolytes/electrolyteModel'
import type { SimulationParameters, SimulationState } from './model'

const initialVolumeL = .01

function solvePoint(acidMol: number, saltMol: number, volumeL: number) {
  const sodium = saltMol / volumeL
  const total = (acidMol + saltMol) / volumeL
  const solved = solveAqueousAcidBase({
    kw: waterKw,
    families: [{ id: 'acetic-acid', total, fullyProtonatedCharge: 0, ka: [acetateKa] }],
    spectators: [{ id: 'sodium', charge: 1, concentration: sodium }],
  })
  const [undissociated, acetate] = solved.distributions[0]!.states
  return {
    pH: solved.pH, volumeL, hydrogen: solved.hydrogen, hydroxide: solved.hydroxide, sodium,
    acidConcentration: undissociated!.concentration, acetateConcentration: acetate!.concentration,
    acetateFraction: total > 0 ? acetate!.fraction : null,
    netAcetateMol: acetate!.concentration * volumeL - saltMol,
    chargeResidual: solved.chargeResidual,
    massResidual: solved.distributions[0]!.massResidual * volumeL,
  }
}

export interface AceticAcidDilutionState extends SimulationState {
  aceticDilution: ReturnType<typeof solvePoint>
}

export function isAceticAcidDilutionState(state: SimulationState): state is AceticAcidDilutionState {
  return 'aceticDilution' in state
}

export function createAceticAcidDilutionSampler({ first, second, volume }: SimulationParameters) {
  const acidMol = first * 1e-6
  const saltMol = second * 1e-6
  const finalVolume = initialVolumeL * Math.max(1, volume)
  const start = solvePoint(acidMol, saltMol, initialVolumeL)
  const end = solvePoint(acidMol, saltMol, finalVolume)
  const inventory = (point: ReturnType<typeof solvePoint>) => ({
    'acetic-acid': point.acidConcentration * point.volumeL,
    acetate: point.acetateConcentration * point.volumeL,
    hydronium: point.hydrogen * point.volumeL,
    sodium: saltMol,
  })
  const initial = inventory(start)
  return (progress: number): AceticAcidDilutionState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const point = time === 0 ? start : time === 1 ? end
      : solvePoint(acidMol, saltMol, initialVolumeL + time * (finalVolume - initialVolumeL))
    return {
      time, fraction: time, initial, amounts: inventory(point),
      extent: point.netAcetateMol - start.netAcetateMol, endpoint: end.netAcetateMol - start.netAcetateMol,
      limitingSpecies: [], calculatedAtEquilibrium: true,
      reactionQuotient: point.acidConcentration > 0 ? point.hydrogen * point.acetateConcentration / point.acidConcentration : undefined,
      aceticDilution: point,
    }
  }
}
