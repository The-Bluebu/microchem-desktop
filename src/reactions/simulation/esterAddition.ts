import { defaultEsterInput, logReactionQuotient, solveEsterEquilibrium } from '../expansion/ester-equilibrium/esterEquilibriumModel'
import type { SimulationParameters, SimulationState } from './model'

const { logK, aceticAcid, ethanol, ester, water } = defaultEsterInput
const baseline = solveEsterEquilibrium({ aceticAcid, ethanol, ester, water }, logK).amounts
export const esterPlayerK = 10 ** logK
export const esterAdditionLimits = [4, 4] as const
export const esterInventoryLabels = [
  ['aceticAcid', '乙酸'], ['ethanol', '乙醇'], ['ester', '乙酸乙酯'], ['water', '水'],
] as const

function point(addedEthanol: number, addedWater: number) {
  const mixed = { ...baseline, ethanol: baseline.ethanol + addedEthanol, water: baseline.water + addedWater }
  const shifted = solveEsterEquilibrium(mixed, logK)
  return { addedEthanol, addedWater, mixed, mixedLogRatio: logReactionQuotient(mixed) - logK, ...shifted }
}

export interface EsterAdditionState extends SimulationState {
  esterAddition: ReturnType<typeof point>
}

export function isEsterAdditionState(state: SimulationState): state is EsterAdditionState {
  return 'esterAddition' in state
}

function inventory({ aceticAcid, ethanol, ester, water }: typeof baseline) {
  return { 'acetic-acid': aceticAcid, ethanol, 'ethyl-acetate': ester, water }
}

export function createEsterAdditionSampler({ first, second }: SimulationParameters) {
  const start = point(0, 0)
  const end = point(first, second)
  return (progress: number): EsterAdditionState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const current = time === 0 ? start : time === 1 ? end : point(time * first, time * second)
    return {
      time, fraction: time, initial: inventory(current.mixed), amounts: inventory(current.amounts),
      extent: current.extent, endpoint: end.extent, limitingSpecies: [], calculatedAtEquilibrium: true,
      reactionQuotient: esterPlayerK * 10 ** current.logResidual, esterAddition: current,
    }
  }
}
