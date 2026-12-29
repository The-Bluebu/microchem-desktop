import { solveAqueousAcidBase } from '../../core/aqueous'

export const carbonateConstants = {
  temperatureC: 25,
  ka1: 4.3e-7,
  ka2: 4.7e-11,
  kw: 1e-14,
  henryMolPerLBar: .034,
} as const

export const carbonateSources = [
  {
    title: 'OpenStax Chemistry 2e §14.5 Polyprotic Acids',
    locator: 'Carbonic acid 两级解离及 Example 14.19 溶解 CO₂ 的质子平衡',
    url: 'https://openstax.org/books/chemistry-2e/pages/14-5-polyprotic-acids',
  },
  {
    title: 'OpenStax Chemistry 2e §14.2 pH and pOH',
    locator: '水的离子积及 25 °C 水溶液标度',
    url: 'https://openstax.org/books/chemistry-2e/pages/14-2-ph-and-poh',
  },
  {
    title: 'NIST Chemistry WebBook · Carbon dioxide',
    locator: 'Henry’s Law data，298.15 K 下取 0.034 mol/(kg·bar)，按水密度约 1 kg/L 换算',
    url: 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C124389&Mask=10#Solubility',
  },
] as const

export type CarbonBoundary = 'retained' | 'external'

export interface CarbonateInput {
  boundary: CarbonBoundary
  initialMmolPerL: number
  acidEquivalents: number
  /** Used only in the external-boundary model. 1 µbar = 10^-6 bar. */
  co2Microbar: number
}

export const carbonateDoseMaximum = 2.5
export const carbonateDoseSteps = 250
export const carbonateDefaultInput: CarbonateInput = {
  boundary: 'retained', initialMmolPerL: 10, acidEquivalents: 0, co2Microbar: 400,
}

const carbonFamily = {
  id: 'dissolved-inorganic-carbon',
  fullyProtonatedCharge: 0,
  ka: [carbonateConstants.ka1, carbonateConstants.ka2],
}

function within(value: number, lower: number, upper: number, label: string) {
  if (!Number.isFinite(value) || value < lower || value > upper) {
    throw new RangeError(label + '需在 ' + lower + ' 至 ' + upper + ' 之间。')
  }
}

function carbonAtExternalPressure(co2: number, sodium: number, counterion: number) {
  const { ka1, ka2, kw } = carbonateConstants
  function at(logHydrogen: number) {
    const hydrogen = 10 ** logHydrogen
    const hydroxide = kw / hydrogen
    const bicarbonate = ka1 * co2 / hydrogen
    const carbonate = ka2 * bicarbonate / hydrogen
    return {
      neutral: co2, bicarbonate, carbonate, hydrogen, hydroxide, pH: -logHydrogen,
      chargeResidual: hydrogen + sodium - counterion - hydroxide - bicarbonate - 2 * carbonate,
    }
  }

  // With CO₂ activity clamped by the gas reservoir, electroneutrality is
  // strictly increasing in log[H+]. The UI ranges bracket its unique root.
  let lower = -16
  let upper = 1
  if (at(lower).chargeResidual >= 0 || at(upper).chargeResidual <= 0) {
    throw new Error('气相边界和给定分析量超出求根范围。')
  }
  for (let iteration = 0; iteration < 64; iteration += 1) {
    const middle = lower + (upper - lower) / 2
    if (middle === lower || middle === upper) break
    if (at(middle).chargeResidual < 0) lower = middle
    else upper = middle
  }
  return at(lower + (upper - lower) / 2)
}

export function carbonateState(input: CarbonateInput) {
  within(input.initialMmolPerL, 1, 20, '起始碳酸盐分析浓度（mmol/L）')
  within(input.acidEquivalents, 0, carbonateDoseMaximum, '加酸当量')
  const initial = input.initialMmolPerL / 1000
  const sodium = initial * 2
  const counterion = initial * input.acidEquivalents

  function retainedCarbon() {
    const { distributions, hydrogen, hydroxide, pH, chargeResidual } = solveAqueousAcidBase({
      kw: carbonateConstants.kw,
      families: [{ ...carbonFamily, total: initial }],
      spectators: [
        { id: 'sodium', concentration: sodium, charge: 1 },
        { id: 'chloride', concentration: counterion, charge: -1 },
      ],
    })
    const [neutral, bicarbonate, carbonate] = distributions[0]!.states
    return {
      neutral: neutral!.concentration, bicarbonate: bicarbonate!.concentration, carbonate: carbonate!.concentration,
      hydrogen, hydroxide, pH, chargeResidual,
    }
  }

  const dissolvedState = (() => {
    if (input.boundary === 'retained') return retainedCarbon()
    if (input.boundary !== 'external') throw new Error('未知的碳交换边界。')
    within(input.co2Microbar, 10, 20_000, '外界二氧化碳分压（µbar）')
    const co2 = carbonateConstants.henryMolPerLBar * input.co2Microbar / 1e6
    return carbonAtExternalPressure(co2, sodium, counterion)
  })()
  const { neutral, bicarbonate, carbonate } = dissolvedState
  const dissolved = neutral + bicarbonate + carbonate
  const netOut = input.boundary === 'external' ? initial - dissolved : 0
  return {
    ...dissolvedState,
    dissolved, netOut, sodium, counterion, initial,
    carbonResidual: (dissolved + netOut) - initial,
  }
}
