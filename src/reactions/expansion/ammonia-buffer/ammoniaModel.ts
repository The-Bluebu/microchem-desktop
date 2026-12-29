import { solveAqueousAcidBase } from '../../core/aqueous'
import { waterKw } from '../electrolytes/electrolyteModel'
import { ammoniumKa } from '../hydrolysis/hydrolysisModel'

export const ammoniumPka = -Math.log10(ammoniumKa)
export const gasConstant = 8.31446261815324
export const temperatureK = 298.15
export const henryHcp = .59
export const totalOptions = [1, 5, 10] as const
export const volumeRatios = [0, 1, 30, 100, 300] as const
export const fractions = [.25, .5, .75] as const
export const doseLimit = .65
export const pHRange = [7, 11] as const
export const bufferEquation = 'NH₄⁺(aq) + H₂O(l) ⇌ NH₃(aq) + H₃O⁺(aq)'
export const gasEquation = 'NH₃(aq) ⇌ NH₃(g)'

export const ammoniaReferences = [
  { id: 'buffer', title: 'OpenStax Chemistry 2e §14.6', locator: '缓冲液的弱酸与共轭碱及同剂量 pH 对比，以 NH₃/NH₄⁺ 为示例之一',
    url: 'https://openstax.org/books/chemistry-2e/pages/14-6-buffers' },
  { id: 'ammonia-kb', title: 'OpenStax Chemistry 2e 附录 I、表 I1', locator: '25 °C 的氨 K_b = 1.8 × 10⁻⁵',
    url: 'https://openstax.org/books/chemistry-2e/pages/i-ionization-constants-of-weak-bases' },
  { id: 'kw', title: 'OpenStax Chemistry 2e §14.2', locator: '25 °C 的 K_w = 1.0 × 10⁻¹⁴',
    url: 'https://openstax.org/books/chemistry-2e/pages/14-2-ph-and-poh' },
  { id: 'henry', title: 'Sander 的 Henry 常数汇编 · Ammonia，7664-41-7', locator: 'Burkholder et al. (2019) 行，298.15 K，Hscp = 0.59 mol/(m³·Pa)',
    url: 'https://henrys-law.org/henry/casrn/7664-41-7' },
] as const
export const aqueousBoundary = '理想稀水相、25 °C、固定液相体积，计入水的自电离。酸碱输入为虚拟当量。横轴是相互独立的平衡样点。'
export const gasBoundary = '封闭总氨、25 °C、理想气体和稀水相。pH 由理想背景电荷约束，液面上方与水相都取达到平衡的模型状态。省略开放逸散、传质速率、水蒸气和非理想活度。'

export interface BufferParameters { totalMmol: number; initialAmmoniumFraction: number }
export interface HeadspaceParameters { totalMmol: number; gasToLiquidVolume: number }

function checkTotal(totalMmol: number) {
  if (!(totalMmol >= .1 && totalMmol <= 20)) throw new RangeError('每教材计量基准的总氨量须在 0.1–20 mmol。')
}

function solve(totalMolPerL: number, positive: number, negative: number) {
  return solveAqueousAcidBase({
    kw: waterKw,
    families: totalMolPerL > 0 ? [{ id: 'ammonium', total: totalMolPerL, fullyProtonatedCharge: 1, ka: [ammoniumKa] }] : [],
    spectators: [
      { id: 'positive-background', charge: 1, concentration: positive },
      { id: 'negative-background', charge: -1, concentration: negative },
    ],
  })
}

export function bufferPoint({ totalMmol, initialAmmoniumFraction }: BufferParameters, signedAcidEquivalents: number) {
  if (!(signedAcidEquivalents >= -1 && signedAcidEquivalents <= 1)) {
    throw new RangeError('酸碱当量须为 −1 至 1。')
  }
  const dose = signedAcidEquivalents * totalMmol
  return {
    ...bufferPointWithDoses({ totalMmol, initialAmmoniumFraction }, Math.max(0, dose), Math.max(0, -dose)),
    signedAcidEquivalents,
  }
}

export function bufferPointWithDoses({ totalMmol, initialAmmoniumFraction }: BufferParameters, acidMmol: number, baseMmol: number) {
  checkTotal(totalMmol)
  if (!(initialAmmoniumFraction >= .1 && initialAmmoniumFraction <= .9)
    || !(acidMmol >= 0 && acidMmol <= totalMmol && baseMmol >= 0 && baseMmol <= totalMmol)) {
    throw new RangeError('初始铵根形式分数须为 0.1–0.9，酸、碱的加入量各不得超过总氨量。')
  }
  const totalMolPerL = totalMmol / 1000
  const acid = acidMmol / 1000
  const base = baseMmol / 1000
  const initial = solve(totalMolPerL, 0, totalMolPerL * initialAmmoniumFraction)
  const present = solve(totalMolPerL, base, totalMolPerL * initialAmmoniumFraction + acid)
  const pureWater = solve(0, base, acid)
  const [nH4, nH3] = present.distributions[0]!.states
  return {
    signedAcidEquivalents: (acidMmol - baseMmol) / totalMmol, acidMmol, baseMmol, initialPH: initial.pH, bufferPH: present.pH,
    waterPH: pureWater.pH, bufferDeltaPH: present.pH - initial.pH, waterDeltaPH: pureWater.pH - 7,
    ammoniaMmol: nH3!.concentration * 1000, ammoniumMmol: nH4!.concentration * 1000,
    massResidualMmol: (present.distributions[0]!.massResidual) * 1000,
    chargeResidualMmol: present.chargeResidual * 1000,
  }
}
export type BufferPoint = ReturnType<typeof bufferPoint>

export function partitionPoint({ totalMmol, gasToLiquidVolume }: HeadspaceParameters, imposedPH: number) {
  checkTotal(totalMmol)
  if (!(gasToLiquidVolume >= 0 && gasToLiquidVolume <= 300) || !(imposedPH >= pHRange[0] && imposedPH <= pHRange[1])) {
    throw new RangeError('pH 须为 7–11；虚拟气相与水相体积比须为 0–300。')
  }
  const h = 10 ** -imposedPH
  const ammoniaFraction = ammoniumKa / (ammoniumKa + h)
  const liquidM3 = 1e-3
  const gasM3 = gasToLiquidVolume * liquidM3
  const gasToAqueousNeutral = gasM3 / (gasConstant * temperatureK * henryHcp * liquidM3)
  const aqueousMolPerL = totalMmol / 1000 / (1 + ammoniaFraction * gasToAqueousNeutral)
  const offset = waterKw / h - h - aqueousMolPerL * (1 - ammoniaFraction)
  const result = solve(aqueousMolPerL, Math.max(0, offset), Math.max(0, -offset))
  const [nH4, nH3] = result.distributions[0]!.states
  const ammoniaMmol = nH3!.concentration * 1000
  const ammoniumMmol = nH4!.concentration * 1000
  const partialPa = (ammoniaMmol / 1000) / (henryHcp * liquidM3)
  const gasMmol = (partialPa * gasM3 / (gasConstant * temperatureK)) * 1000
  return {
    imposedPH, solvedPH: result.pH, ammoniaMmol, ammoniumMmol, gasMmol, gasToAqueousNeutral,
    massResidualMmol: totalMmol - ammoniaMmol - ammoniumMmol - gasMmol,
    chargeResidualMmol: result.chargeResidual * 1000,
  }
}
export type PartitionPoint = ReturnType<typeof partitionPoint>

export function doseAt(progress: number) {
  return (progress * 2 - 1) * doseLimit
}
export function targetAt(progress: number) {
  return pHRange[0] + progress * (pHRange[1] - pHRange[0])
}
export const samplePositions = Array.from({ length: 121 }, (_, index) => index / 120)

function formatCsv(fields: readonly (number | string)[]) {
  return fields.map((value) => typeof value === 'number' && value !== 0 ? value.toPrecision(12) : value).join(',')
}

export function ammoniaBufferCsv(parameters: BufferParameters) {
  const rows = samplePositions.map((progress) => {
    const p = bufferPoint(parameters, doseAt(progress))
    return formatCsv([p.signedAcidEquivalents, p.acidMmol, p.baseMmol, p.initialPH, p.bufferPH, p.waterPH, p.bufferDeltaPH,
      p.waterDeltaPH, p.ammoniaMmol, p.ammoniumMmol, p.massResidualMmol, p.chargeResidualMmol])
  })
  return '\uFEFF' + [
    '模型,ammonia-buffer-ideal-v1', '边界,' + aqueousBoundary, '总氨 mmol,' + parameters.totalMmol,
    '初始铵根形式份额,' + parameters.initialAmmoniumFraction, '铵根 pKa,' + ammoniumPka,
    ...ammoniaReferences.slice(0, 3).map(({ title, url }) => '来源,' + title + ',' + url), '',
    '净酸当量,累计酸 mmol,累计碱 mmol,缓冲初始 pH,缓冲 pH,纯水对照 pH,缓冲 ΔpH,纯水 ΔpH,NH₃(aq) mmol,NH₄⁺(aq) mmol,总氨残差 mmol,液相电荷残差 mmol',
    ...rows,
  ].join('\r\n') + '\r\n'
}

export function ammoniaGasCsv(parameters: HeadspaceParameters) {
  const rows = samplePositions.map((progress) => {
    const p = partitionPoint(parameters, targetAt(progress))
    const reference = partitionPoint({ ...parameters, gasToLiquidVolume: 0 }, targetAt(progress))
    return formatCsv([p.imposedPH, p.solvedPH, p.ammoniaMmol, p.ammoniumMmol, p.gasMmol, reference.ammoniaMmol,
      reference.ammoniumMmol, p.massResidualMmol, p.chargeResidualMmol])
  })
  return '\uFEFF' + [
    '模型,ammonia-water-gas-ideal-v1', '边界,' + gasBoundary, '总氨 mmol,' + parameters.totalMmol,
    '气相／水相体积比,' + parameters.gasToLiquidVolume, '参考温度 K,' + temperatureK,
    'Hscp mol/(m³·Pa),' + henryHcp, 'R Pa·m³/(mol·K),' + gasConstant, '铵根 pKa,' + ammoniumPka,
    ...ammoniaReferences.map(({ title, url }) => '来源,' + title + ',' + url), '',
    '设定 pH,实际模型 pH,NH₃(aq) mmol,NH₄⁺(aq) mmol,NH₃(g) mmol,无气相 NH₃(aq) mmol,无气相 NH₄⁺(aq) mmol,总氨残差 mmol,液相电荷残差 mmol',
    ...rows,
  ].join('\r\n') + '\r\n'
}
