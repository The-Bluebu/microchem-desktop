import { prepareStoichiometry } from '../../core'
import { reviewedElectrochemicalSeries } from '../../data/reviewed-electrochemical-series'
import type { SimulationParameters, SimulationState } from '../model'

export const alkalineZincManganeseSpecies = {
  zinc: 'zinc-metal',
  manganeseDioxide: 'manganese-dioxide',
  zincOxide: 'zinc-oxide',
  manganeseOxyhydroxide: 'manganese-oxyhydroxide',
  water: 'water',
} as const

const sourceReaction = reviewedElectrochemicalSeries.find(({ id }) => id === 'rx-reviewed-alkaline-zinc-manganese-net')
if (!sourceReaction) throw new Error('缺少碱性锌锰电池一电子段的来源条目。')
export const alkalineZincManganeseReaction = sourceReaction

export const alkalineZincManganeseModel = {
  ionPath: { carrier: 'OH⁻', from: 'cathode', to: 'anode' },
  externalPath: { carrier: 'e⁻', from: 'anode', to: 'cathode' },
  cathodeWaterBudgetMicromoles: 5,
  maximumElectrodeInventoryMicromoles: 4,
} as const

export const alkalineZincManganeseCases = {
  zincLimited: { first: 1, second: 3 },
  manganeseDioxideLimited: { first: 3, second: 4 },
} as const

export interface AlkalineZincManganeseState extends SimulationState {
  carrierLedger: {
    electronsMol: { releasedAtAnode: number; receivedAtCathode: number }
    hydroxideMol: { producedAtCathode: number; consumedAtAnode: number }
    waterMol: {
      cathodeBudget: number
      cathodeConsumed: number
      cathodeRemaining: number
      anodeProduced: number
      netConsumed: number
    }
    residualsMol: {
      zincAtoms: number
      manganeseAtoms: number
      oxygenAtoms: number
      hydrogenAtoms: number
      waterLedger: number
      electrons: number
      hydroxide: number
      anodeCharge: number
      cathodeCharge: number
    }
  }
}

export function isAlkalineZincManganeseState(state: SimulationState): state is AlkalineZincManganeseState {
  return 'carrierLedger' in state
}

export function createAlkalineZincManganeseSampler({ first, second }: Pick<SimulationParameters, 'first' | 'second'>) {
  const { maximumElectrodeInventoryMicromoles, cathodeWaterBudgetMicromoles } = alkalineZincManganeseModel
  for (const inventory of [first, second]) {
    if (!Number.isFinite(inventory) || inventory < 0 || inventory > maximumElectrodeInventoryMicromoles) {
      throw new RangeError('电极虚拟库存须为 0 至 4 µmol。')
    }
  }
  const species = alkalineZincManganeseSpecies
  const initial = {
    [species.zinc]: first * 1e-6,
    [species.manganeseDioxide]: second * 1e-6,
    [species.water]: cathodeWaterBudgetMicromoles * 1e-6,
    [species.zincOxide]: 0,
    [species.manganeseOxyhydroxide]: 0,
  }
  const net = prepareStoichiometry(alkalineZincManganeseReaction, initial)

  return (progress: number): AlkalineZincManganeseState => {
    const time = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0
    const fraction = time * time * (3 - 2 * time)
    const { extent, amounts, limitingSpecies } = net.sample(net.maxExtent * fraction)

    // Per Zn: the anode sends two electrons and consumes two hydroxides.
    const releasedAtAnode = 2 * extent
    const consumedAtAnode = 2 * extent
    const anodeProduced = extent
    // The two MnO₂ conversions each receive one electron and consume one water.
    const receivedAtCathode = amounts[species.manganeseOxyhydroxide]!
    const producedAtCathode = receivedAtCathode
    const cathodeConsumed = receivedAtCathode
    const cathodeRemaining = initial.water - cathodeConsumed

    const water = amounts[species.water]!
    const zinc = amounts[species.zinc]!
    const zincOxide = amounts[species.zincOxide]!
    const manganeseDioxide = amounts[species.manganeseDioxide]!
    const manganeseOxyhydroxide = amounts[species.manganeseOxyhydroxide]!

    return {
      time, fraction, extent, endpoint: net.maxExtent, amounts, initial, limitingSpecies,
      calculatedAtEquilibrium: false,
      carrierLedger: {
        electronsMol: { releasedAtAnode, receivedAtCathode },
        hydroxideMol: { producedAtCathode, consumedAtAnode },
        waterMol: {
          cathodeBudget: initial.water,
          cathodeConsumed,
          cathodeRemaining,
          anodeProduced,
          netConsumed: cathodeConsumed - anodeProduced,
        },
        residualsMol: {
          zincAtoms: zinc + zincOxide - initial[species.zinc],
          manganeseAtoms: manganeseDioxide + manganeseOxyhydroxide - initial[species.manganeseDioxide],
          oxygenAtoms: zincOxide + 2 * (manganeseDioxide + manganeseOxyhydroxide) + water
            - (2 * initial[species.manganeseDioxide] + initial.water),
          hydrogenAtoms: manganeseOxyhydroxide + 2 * water - 2 * initial.water,
          waterLedger: cathodeRemaining + anodeProduced - water,
          electrons: releasedAtAnode - receivedAtCathode,
          hydroxide: producedAtCathode - consumedAtAnode,
          anodeCharge: releasedAtAnode - consumedAtAnode,
          cathodeCharge: producedAtCathode - receivedAtCathode,
        },
      },
    }
  }
}
