import { titratePhosphate } from '../expansion/phosphate-equilibrium/phosphateModel'
import type { SimulationParameters, SimulationState } from './model'

export const phosphateInitialVolumeMl = 25
export const phosphateTitrantMolarity = .004
export const phosphateTitrationLimits = [4, 3.6] as const
const phosphateIds = ['phosphoric-acid', 'dihydrogen-phosphate', 'hydrogen-phosphate', 'phosphate'] as const

export interface PhosphateTitrationState extends SimulationState {
  phosphateTitration: ReturnType<typeof titratePhosphate> & {
    equivalents: number
    mixedVolumeMl: number
  }
}

export function isPhosphateTitrationState(state: SimulationState): state is PhosphateTitrationState {
  return 'phosphateTitration' in state
}

export function createPhosphateTitrationSampler({ first, second }: SimulationParameters) {
  const molarity = first / 1000
  function point(time: number) {
    const equivalents = molarity > 0 ? time * second : 0
    const solved = titratePhosphate(molarity, phosphateInitialVolumeMl, phosphateTitrantMolarity, equivalents)
    const mixedVolumeMl = phosphateInitialVolumeMl + solved.baseVolume
    const inventory = solved.fractions.map((fraction) => fraction * solved.total * mixedVolumeMl / 1000)
    const amounts = Object.fromEntries(phosphateIds.map((id, index) => [id, inventory[index]!]))
    const deprotonatedMol = inventory.reduce((sum, mol, index) => sum + mol * index, 0)
    return { amounts, deprotonatedMol, phosphateTitration: { ...solved, equivalents, mixedVolumeMl } }
  }
  const start = point(0)
  const end = point(1)
  return (progress: number): PhosphateTitrationState => {
    const time = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const current = time === 0 ? start : time === 1 ? end : point(time)
    return {
      time, fraction: time, initial: start.amounts, amounts: current.amounts,
      extent: current.deprotonatedMol - start.deprotonatedMol,
      endpoint: end.deprotonatedMol - start.deprotonatedMol,
      limitingSpecies: [], calculatedAtEquilibrium: true, phosphateTitration: current.phosphateTitration,
    }
  }
}
