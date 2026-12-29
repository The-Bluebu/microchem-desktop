import type { ComputedChart } from '../../charts/chartData'
import { crystallizationAt, crystallizationSources, gramsPer100Water, initialCrystallization, interpolationNodes, kclMeasurements,
  type CrystallizationInput } from './crystallization'

export const comparisonSteps = 120
export const paths = [
  { id: 'cooling', title: '定水量冷却' },
  { id: 'evaporation', title: '恒温蒸发' },
] as const

type Field = ComputedChart['preset']['parameters'][number] & { id: keyof CrystallizationInput }
export const crystallizationFields: readonly Field[] = [
  { id: 'startC', label: '共同起始温度', unit: '°C', min: 50, max: 93, step: 1, initial: initialCrystallization.startC },
  { id: 'endCoolingC', label: '冷却终点温度', unit: '°C', min: 26, max: 50, step: 1, initial: initialCrystallization.endCoolingC },
  { id: 'initialWaterG', label: '共同起始水质量', unit: 'g', min: 25, max: 250, step: 1, initial: initialCrystallization.initialWaterG },
  { id: 'soluteG', label: '共同氯化钾投料', unit: 'g', min: 0, max: 150, step: 1, initial: initialCrystallization.soluteG },
  { id: 'endWaterPercent', label: '蒸发终点剩余水', unit: '%', min: 20, max: 100, step: 1, initial: initialCrystallization.endWaterPercent },
]

export const crystallizationAssumptions = '纯水与无水 KCl。用 USGS 1978 年第 703 页表 1 的实验节点在溶液质量分数基准上分段线性插值，去除明确标出的异常点。逐帧按平衡质量账计算；不考虑过饱和持续时间、成核、生长和杂质。'

const basePreset: Pick<ComputedChart['preset'], 'title' | 'version' | 'assumptions'> = {
  title: '氯化钾结晶与溶解度',
  version: 'equilibrium-kcl-crystallization-v1',
  assumptions: crystallizationAssumptions + ' ' + crystallizationSources[0].url,
}

export const solubilityChart: Pick<ComputedChart, 'preset' | 'points' | 'yRange'> = {
  preset: {
    ...basePreset, x: { label: '温度', unit: '°C' }, y: { label: 'KCl 饱和溶液质量分数', unit: '%' },
    series: [{ label: '实验节点间线性插值', unit: '%' }], diagnostics: [], parameters: [],
  },
  points: interpolationNodes.map(({ temperatureC, massPercent }) => ({ x: temperatureC, values: [massPercent], diagnostics: [] })),
  yRange: [25, 35.5],
}

export function comparePaths(input: CrystallizationInput) {
  const samples = Array.from({ length: comparisonSteps + 1 }, (_, index) => crystallizationAt(input, index / comparisonSteps))
  const maximum = Math.max(...samples.flatMap((item) => paths.map(({ id }) => item[id].gainedSolidG)))
  const comparison: ComputedChart = {
    kind: 'speciation',
    preset: {
      ...basePreset, x: { label: '教学路径进度', unit: '%' }, y: { label: '相对起点新析晶量', unit: 'g' },
      series: paths.map(({ title }) => ({ label: title + '新析晶', unit: 'g' })),
      diagnostics: paths.flatMap(({ title }) => [
        { label: title + '温度', unit: '°C' }, { label: title + '水质量', unit: 'g' },
        { label: title + '溶解态氯化钾', unit: 'g' }, { label: title + '固态氯化钾', unit: 'g' },
        { label: title + '移去的水', unit: 'g' }, { label: title + '饱和容量', unit: 'g' },
        { label: title + '液相氯化钾质量分数', unit: '%' }, { label: title + '平衡溶解度原表基准', unit: '%' },
        { label: title + '是否恰在采用的实测点（1 是，0 插值）' }, { label: title + '水残差', unit: 'g' }, { label: title + '溶质残差', unit: 'g' },
      ]),
      parameters: crystallizationFields,
    },
    points: samples.map((sample) => ({
      x: sample.progress * 100,
      values: paths.map(({ id }) => sample[id].gainedSolidG),
      diagnostics: paths.flatMap(({ id }) => {
        const data = sample[id]
        return [
          data.temperatureC, data.waterG, data.dissolvedG, data.solidG, data.removedWaterG, data.capacity,
          data.liquidMassPercent, data.solubility.massPercent, Number(data.solubility.basis === 'measured'), data.waterResidualG, data.soluteResidualG,
        ]
      }),
    })),
    parameters: { ...input },
    yRange: [0, Math.max(5, Math.ceil(maximum / 5) * 5)],
  }
  return { samples, comparison }
}

export function measurementCsv() {
  const title = '原表位置,来源,温度（°C）,实验原值（g KCl / 100 g 饱和溶液）,换算值（g KCl / 100 g 水）,插值使用'
  const rows = kclMeasurements.map(({ temperatureC, massPercent, used }) =>
    ['第 703 页表 1', crystallizationSources[0].url, temperatureC.toFixed(2), massPercent.toFixed(2),
      gramsPer100Water(massPercent).toFixed(2), used ? '采用' : '异常原值保留'].join(','))
  return '\uFEFF' + [title, ...rows].join('\r\n') + '\r\n'
}
