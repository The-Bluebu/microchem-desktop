import { z } from 'zod'
import type { ComputedChart } from '../../charts/chartData'
import { gasConstant, temperatureK } from '../ammonia-buffer/ammoniaModel'

export const sulfurDistributionId = 'sulfurDistribution'
export const sulfurDistributionTitle = '封闭体系中硫(IV)的气液分配'

export const sulfurDistributionSource = {
  title: 'Goldberg 与 Parker（1985）· 水中二氧化硫的热力学',
  url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6658418/',
  locator: '298.15 K，过程 (D) 的中性 SO₂⁰ 溶解，过程 (A) 与 (B) 的酸解离；式 (7) 的中性物种活度与气相逸度之比',
}

export const sulfurComparisonSource = {
  title: 'Sander（2023）· Henry 常数汇编',
  url: 'https://henrys-law.org/henry/casrn/7446-09-5',
  locator: 'sulfur dioxide 条目的 Burkholder 等（2019）行，298.15 K',
}

export const sulfurPartitionConstants = {
  henryMolPerKgBar: 1.23,
  henryUncertaintyMolPerKgBar: .05,
  firstDissociationMolPerKg: .0139,
  secondDissociationMolPerKg: 6.72e-8,
  waterDensityKgPerL: 1,
} as const

const gasConstantLBar = gasConstant * .01
const { henryMolPerKgBar, waterDensityKgPerL, firstDissociationMolPerKg, secondDissociationMolPerKg } = sulfurPartitionConstants

export const sulfurPartitionBoundary = '298.15 K，封闭虚拟总硫，气体理想，稀水相取 1 kg/L。设定的 pH 代表理想外部条件。各样点是独立平衡。仅计入气相 SO₂、中性溶解 SO₂⁰、HSO₃⁻ 和 SO₃²⁻，省略焦亚硫酸根、氧化、动态传质和非理想性。'
export const sulfurPartitionSourceNote = '本模型采用 Goldberg 与 Parker 的中性溶解常数 1.23 ± 0.05 mol/(kg·bar)。在 1 kg/L 近似下等效为 0.0123 mol/(m³·Pa)，Sander 汇编的 Burkholder 等（2019）行为 0.013，约高 5.7%。两组值不混合。'

export const sulfurPartitionPH = { min: 2, max: 8, steps: 120 } as const
export const sulfurGasRatio = { id: 'gasRatio', label: '气相与水相的虚拟体积比', min: 0, max: 100, initial: 100, step: 1 } as const
export const defaultScanIndex = 20

export const sulfurDistributionCheckpointSchema = z.strictObject({
  gasRatio: z.number().int().min(sulfurGasRatio.min).max(sulfurGasRatio.max),
  prediction: z.enum(['none', 'gas', 'water']),
  revealed: z.boolean(),
  answerIndex: z.number().int().min(0).max(sulfurPartitionPH.steps),
  answerRatio: z.number().int().min(sulfurGasRatio.min).max(sulfurGasRatio.max),
}).refine(({ prediction, revealed }) => !revealed || prediction !== 'none')

export type SulfurDistributionSettings = z.infer<typeof sulfurDistributionCheckpointSchema>

export const defaultSulfurDistributionSettings: SulfurDistributionSettings = {
  gasRatio: sulfurGasRatio.initial,
  prediction: 'none',
  revealed: false,
  answerIndex: defaultScanIndex,
  answerRatio: sulfurGasRatio.initial,
}

export function sulfurPartitionPHAt(index: number) {
  if (!Number.isInteger(index) || index < 0 || index > sulfurPartitionPH.steps) throw new RangeError('pH 样点索引超出模型范围。')
  return sulfurPartitionPH.min + index / 20
}

export function sulfurPartitionAt(pH: number, gasRatio: number) {
  if (!Number.isFinite(pH) || pH < sulfurPartitionPH.min || pH > sulfurPartitionPH.max
    || !Number.isFinite(gasRatio) || gasRatio < sulfurGasRatio.min || gasRatio > sulfurGasRatio.max) {
    throw new RangeError('指定 pH 或虚拟气相体积比超出模型范围。')
  }
  // n(g) divided by n(neutral, aq) after cancelling their common SO2 partial pressure.
  const gasRelativeToNeutral = gasRatio / (gasConstantLBar * temperatureK * henryMolPerKgBar * waterDensityKgPerL)
  const hydrogenMolPerKg = 10 ** -pH
  const hydrogenSulfiteRelativeToNeutral = firstDissociationMolPerKg / hydrogenMolPerKg
  const sulfiteRelativeToNeutral = hydrogenSulfiteRelativeToNeutral * secondDissociationMolPerKg / hydrogenMolPerKg
  const weight = gasRelativeToNeutral + 1 + hydrogenSulfiteRelativeToNeutral + sulfiteRelativeToNeutral
  const gas = gasRelativeToNeutral / weight
  const neutral = 1 / weight
  const hydrogenSulfite = hydrogenSulfiteRelativeToNeutral / weight
  const sulfite = sulfiteRelativeToNeutral / weight
  const aqueous = neutral + hydrogenSulfite + sulfite
  return {
    gas, neutral, hydrogenSulfite, sulfite, aqueous,
    gasWithoutDissociation: gasRelativeToNeutral / (1 + gasRelativeToNeutral),
    massResidual: gas + aqueous - 1,
    dominantPhase: gas > aqueous ? 'gas' as const : 'water' as const,
  }
}

export function sulfurPartitionChart(gasRatio: number): Pick<ComputedChart, 'preset' | 'parameters' | 'points' | 'yRange'> {
  return {
    preset: {
      title: sulfurDistributionTitle,
      version: 'closed-sulfur-iv-partition-v1',
      x: { label: '设定 pH' },
      y: { label: '总 S(IV) 的分配', unit: '%' },
      series: ['气相 SO₂', '气相 SO₂（忽略水相解离）', '水相总量'].map((label) => ({ label, unit: '%' })),
      diagnostics: [
        ...['水相 SO₂⁰', '水相 HSO₃⁻', '水相 SO₃²⁻'].map((label) => ({ label, unit: '%' })),
        { label: '总硫比例余差' },
      ],
      parameters: [
        sulfurGasRatio,
        { id: 'temperatureK', label: '温度', unit: 'K', initial: temperatureK, min: temperatureK, max: temperatureK, step: 1 },
        { id: 'henry', label: '中性溶解常数', unit: 'mol/(kg·bar)', initial: henryMolPerKgBar, min: henryMolPerKgBar, max: henryMolPerKgBar, step: 1 },
        { id: 'firstKa', label: '一级解离常数', unit: 'mol/kg', initial: firstDissociationMolPerKg, min: firstDissociationMolPerKg, max: firstDissociationMolPerKg, step: 1 },
        { id: 'secondKa', label: '二级解离常数', unit: 'mol/kg', initial: secondDissociationMolPerKg, min: secondDissociationMolPerKg, max: secondDissociationMolPerKg, step: 1 },
      ],
      assumptions: sulfurPartitionBoundary,
      source: sulfurDistributionSource,
    },
    parameters: { gasRatio, temperatureK, henry: henryMolPerKgBar, firstKa: firstDissociationMolPerKg, secondKa: secondDissociationMolPerKg },
    yRange: [0, 100],
    points: Array.from({ length: sulfurPartitionPH.steps + 1 }, (_, i) => {
      const x = sulfurPartitionPHAt(i)
      const { gas, gasWithoutDissociation, aqueous, neutral, hydrogenSulfite, sulfite, massResidual } = sulfurPartitionAt(x, gasRatio)
      return {
        x,
        values: [100 * gas, 100 * gasWithoutDissociation, 100 * aqueous],
        diagnostics: [100 * neutral, 100 * hydrogenSulfite, 100 * sulfite, massResidual],
      }
    }),
  }
}
