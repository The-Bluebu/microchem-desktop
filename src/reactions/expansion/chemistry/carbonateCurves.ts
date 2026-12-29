import type { ComputedChart } from '../../charts/chartData'
import {
  carbonateConstants, carbonateDoseMaximum, carbonateDoseSteps, carbonateSources, carbonateState, type CarbonateInput,
} from './carbonate'

export const carbonSpecies = ['CO₂*', 'HCO₃⁻', 'CO₃²⁻'] as const

export const carbonBoundaries = {
  retained: '封闭水相',
  external: '与外界气相平衡',
} as const

export const carbonAssumptions = {
  retained: '封闭水相模型，全量无机碳留在水中，忽略气相空间。体积固定，输入为每摩尔起始碳酸盐的强酸分析当量。',
  external: '与给定 CO₂ 分压气相达到平衡。将 25 °C 分子 CO₂ 的亨利溶解度近似用于水合总量 CO₂*，忽略两者的小差。净交换量由起始碳与当前水相的差给出。体积固定。',
} as const

export function carbonateCurves(input: Omit<CarbonateInput, 'acidEquivalents'>) {
  const samples = Array.from({ length: carbonateDoseSteps + 1 }, (_, index) => {
    const dose = (index * carbonateDoseMaximum) / carbonateDoseSteps
    return { dose, ...carbonateState({ ...input, acidEquivalents: dose }) }
  })
  const common: Pick<ComputedChart, 'preset' | 'parameters'> = {
    preset: {
      title: '碳酸盐逐步酸化',
      version: 'ideal-carbonate-stepwise-v1',
      source: input.boundary === 'external' ? carbonateSources[2] : carbonateSources[0],
      assumptions: '25 °C。' + carbonAssumptions[input.boundary]
        + ' 二元碳酸族 Kₐ₁ = 4.3e-7，Kₐ₂ = 4.7e-11。OpenStax Chemistry 2e §14.2、§14.5。'
        + (input.boundary === 'external' ? ' 亨利常数源自 NIST Chemistry WebBook，Carbon dioxide。' : ''),
      x: { label: '加入酸量', unit: '当量' },
      y: { label: '水相无机碳组成', unit: '%' },
      series: carbonSpecies.map((label) => ({ label, unit: '%' })),
      diagnostics: [
        { label: 'pH' },
        { label: 'CO₂* 水相浓度', unit: 'mmol/L' },
        { label: 'HCO₃⁻ 水相浓度', unit: 'mmol/L' },
        { label: 'CO₃²⁻ 水相浓度', unit: 'mmol/L' },
        { label: '水相总无机碳', unit: 'mmol/L' },
        { label: '净逸出碳，负值为吸收', unit: 'mmol/L' },
        { label: '电荷残差', unit: 'mol/L' },
        { label: '碳账目残差', unit: 'mol/L' },
      ],
      parameters: [
        { id: 'initial', label: '起始碳酸盐分析浓度', unit: 'mmol/L', initial: 10, min: 1, max: 20, step: 1 },
        ...(input.boundary === 'external' ? [
          { id: 'co2Microbar', label: '外界 CO₂ 分压', unit: 'µbar', initial: 400, min: 10, max: 20_000, step: 10 },
        ] : []),
      ],
    },
    parameters: { initial: input.initialMmolPerL, co2Microbar: input.co2Microbar },
  }
  const species: ComputedChart = {
    ...common,
    kind: 'speciation',
    yRange: [0, 100],
    points: samples.map((sample) => ({
      x: sample.dose,
      values: [sample.neutral, sample.bicarbonate, sample.carbonate].map((amount) => 100 * amount / sample.dissolved),
      diagnostics: [sample.pH, ...[sample.neutral, sample.bicarbonate, sample.carbonate, sample.dissolved, sample.netOut]
        .map((amount) => amount * 1000), sample.chargeResidual, sample.carbonResidual],
    })),
  }
  const pH: ComputedChart = {
    ...common,
    preset: {
      ...common.preset,
      y: { label: 'pH' },
      series: [{ label: 'pH' }],
      diagnostics: [],
    },
    kind: 'titration',
    yRange: [0, 14],
    points: samples.map((sample) => ({ x: sample.dose, values: [sample.pH], diagnostics: [] })),
  }
  return { samples, species, pH, temperatureC: carbonateConstants.temperatureC }
}
