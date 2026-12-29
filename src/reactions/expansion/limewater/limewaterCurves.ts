import type { ComputedChart } from '../../charts/chartData'
import { defaultLimewater, limewaterSources, limewaterState, limewaterSteps, type LimewaterSetup } from './limewaterModel'

type Field = ComputedChart['preset']['parameters'][number] & { id: keyof LimewaterSetup }

export const limewaterFields: readonly Field[] = [
  { id: 'calciumMmolPerL', label: '起始总钙', unit: 'mmol/L', initial: defaultLimewater.calciumMmolPerL, min: .5, max: 4, step: .1 },
  {
    id: 'alkalinityOffsetMmolPerL', label: '起始碱度偏移', unit: 'mmol/L 电荷当量',
    initial: defaultLimewater.alkalinityOffsetMmolPerL, min: -1, max: 1, step: .1,
  },
  {
    id: 'carbonMaximumMmolPerL', label: '总投碳上限', unit: 'mmol/L',
    initial: defaultLimewater.carbonMaximumMmolPerL, min: 1, max: 26, step: 1,
  },
]

export const limewaterAssumptions = '25 °C 理想固定体积、单一方解石相。中性 CO₂ 作为总无机碳投料，随后碳守在水相与固相。用 c/c° 近似活度，c° 为 1 mol/L。'

export function limewaterCurves(setup: LimewaterSetup) {
  const samples = Array.from({ length: limewaterSteps + 1 }, (_, index) =>
    limewaterState(setup, setup.carbonMaximumMmolPerL * (index / limewaterSteps)))
  const peakIndex = samples.reduce((previous, item, index) => item.solid > samples[previous]!.solid ? index : previous, 0)
  const parameters = { ...setup }
  const calciums: ComputedChart = {
    kind: 'speciation',
    parameters,
    preset: {
      title: '二氧化碳与石灰水的过量效应',
      version: 'closed-limewater-calcite-v1',
      assumptions: limewaterAssumptions + ' 常数来源 ' + limewaterSources.map(({ url }) => url).join(' '),
      x: { label: '累计总投碳', unit: 'mmol/L' },
      y: { label: '钙形态折算量', unit: 'mmol/L' },
      series: [{ label: '固体 CaCO₃', unit: 'mmol/L' }, { label: '溶解 Ca²⁺', unit: 'mmol/L' }],
      diagnostics: [
        { label: 'pH' }, { label: '水相 CO₂*', unit: 'mmol/L' }, { label: '水相 HCO₃⁻', unit: 'mmol/L' },
        { label: '水相 CO₃²⁻', unit: 'mmol/L' }, { label: '方解石饱和比 Q/Ksp' },
        { label: '水相碱度', unit: 'mmol/L 电荷当量' }, { label: '总电荷残差', unit: 'mol/L 电荷当量' },
        { label: '碳物料残差', unit: 'mol/L' }, { label: '钙物料残差', unit: 'mol/L' },
        { label: '碱度账目残差', unit: 'mol/L 电荷当量' },
      ],
      parameters: limewaterFields,
    },
    marker: samples[peakIndex]!.solid > 0 ? { x: samples[peakIndex]!.carbonMmolPerL, label: '峰值' } : undefined,
    yRange: [0, Math.ceil(setup.calciumMmolPerL)],
    points: samples.map(({ carbonMmolPerL, solid, calcium, pH, neutral, bicarbonate, carbonate, saturationRatio,
      alkalinity, charge, carbonResidual, calciumResidual, alkalinityResidual }) => ({
      x: carbonMmolPerL,
      values: [solid * 1000, calcium * 1000],
      diagnostics: [pH, neutral * 1000, bicarbonate * 1000, carbonate * 1000, saturationRatio,
        alkalinity * 1000, charge, carbonResidual, calciumResidual, alkalinityResidual],
    })),
  }
  const ph: ComputedChart = {
    ...calciums,
    kind: 'titration',
    preset: { ...calciums.preset, y: { label: 'pH' }, series: [{ label: 'pH' }], diagnostics: [] },
    yRange: [0, 14],
    points: samples.map(({ carbonMmolPerL, pH }) => ({ x: carbonMmolPerL, values: [pH], diagnostics: [] })),
  }
  return { samples, calciums, ph, peakIndex }
}
