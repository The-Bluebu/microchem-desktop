import { solveAqueousAcidBase } from '../../core/aqueous'

export const phosphateSource = {
  title: 'OpenStax Chemistry 2e · Appendix H',
  url: 'https://openstax.org/books/chemistry-2e/pages/h-ionization-constants-of-weak-acids',
  locator: 'Table H1 的 phosphoric 三行，25 °C 逐级电离常数',
}

export const phosphateKa = [7.5e-3, 6.2e-8, 4.2e-13] as const
export const phosphatePka = phosphateKa.map((value) => -Math.log10(value))
export const phosphateSpecies = ['H₃PO₄', 'H₂PO₄⁻', 'HPO₄²⁻', 'PO₄³⁻'] as const
export const phosphateBoundary = '25 °C 理想稀溶液，计入水自电离，省略活度校正、沉淀及络合。每个样点表示一次独立平衡。'
export const phosphateControls = {
  total: { label: '磷酸起始分析浓度', unit: 'mol/L', initial: .01, min: .001, max: .05, step: .001 },
  acid: { label: '磷酸起始体积', unit: 'mL', initial: 25, min: 20, max: 50, step: 5 },
  base: { label: '强碱分析浓度', unit: 'mol/L', initial: .01, min: .005, max: .05, step: .001 },
} as const
const kw = 1e-14

function solvePhosphate(total: number, countercharge: number) {
  const solved = solveAqueousAcidBase({
    kw,
    families: [{ id: 'phosphate-family', total, fullyProtonatedCharge: 0, ka: phosphateKa }],
    spectators: [{ id: 'background', concentration: Math.abs(countercharge), charge: countercharge < 0 ? -1 : 1 }],
  })
  const distribution = solved.distributions[0]!
  return {
    pH: solved.pH, fractions: distribution.states.map(({ fraction }) => fraction),
    chargeResidual: solved.chargeResidual, phosphateResidual: distribution.massResidual, total, countercharge,
  }
}

export function phosphateAtPh(total: number, targetPh: number) {
  if (!(targetPh >= 0 && targetPh <= 14)) throw new RangeError('设定 pH 必须在 0–14。')
  const h = 10 ** -targetPh
  const weights = [1]
  for (const ka of phosphateKa) weights.push(weights.at(-1)! * ka / h)
  const sum = weights.reduce((result, weight) => result + weight, 0)
  const weightedProtons = weights.reduce((result, weight, index) => result + index * weight, 0)
  return solvePhosphate(total, kw / h - h + total * weightedProtons / sum)
}

export function titratePhosphate(total: number, acidVolume: number, base: number, equivalents: number) {
  if (!(acidVolume > 0 && Number.isFinite(acidVolume) && base > 0 && Number.isFinite(base)
    && equivalents >= 0 && equivalents <= 3.6)) throw new RangeError('虚拟体积、浓度与当量超出模型范围。')
  const initialAmount = total * acidVolume
  const baseVolume = equivalents * initialAmount / base
  const mixedVolume = acidVolume + baseVolume
  return { ...solvePhosphate(initialAmount / mixedVolume, baseVolume * base / mixedVolume), baseVolume }
}
