import type { ComputedChart } from '../../charts/chartData'
import { gasCompetitionBoundary, gasCompetitionControls, gasCompetitionTopic, solveGasCompetition, type GasCompetitionInput } from './gasCompetitionModel'

export const competitionScans = {
  hydrogen: { title: '扫描氢气投料', label: '初始 H₂ 模型量' },
  volume: { title: '扫描相对容积', label: '相对容积' },
} as const
export type CompetitionScan = keyof typeof competitionScans
const controlKeys = Object.keys(gasCompetitionControls) as Array<keyof GasCompetitionInput>

export function makeCompetitionPlot(scan: CompetitionScan, input: GasCompetitionInput) {
  const { min, max, initial } = gasCompetitionControls[scan]
  const fixedControls = controlKeys.filter((key) => key !== scan)
  const positions = [...new Set([initial, ...Array.from({ length: 65 }, (_, index) => min + (max - min) * (index / 64))])]
    .sort((a, b) => a - b)
  const samples = positions.map((position) => {
    const current = { ...input, [scan]: position }
    return { coupled: solveGasCompetition(current), methaneOnly: solveGasCompetition(current, false) }
  })
  const points = positions.map((x, index) => {
    const { coupled, methaneOnly } = samples[index]!
    return {
      x, values: [coupled.amounts.methane, coupled.amounts.monoxide, methaneOnly.amounts.methane],
      diagnostics: [coupled.amounts.carbon, coupled.amounts.hydrogen, coupled.amounts.water, 100 * coupled.conversion,
        100 * coupled.methaneSelectivity, 100 * methaneOnly.conversion, coupled.methaneLogResidual, coupled.monoxideLogResidual!,
        coupled.conservation.carbon, coupled.conservation.hydrogen, coupled.conservation.oxygen],
    }
  })
  const chart = {
    points,
    preset: {
      title: 'CO₂ 加氢竞争平衡', version: 'ideal-coupled-gas-' + scan + '-v1',
      x: { label: competitionScans[scan].label }, y: { label: '平衡产物模型量' },
      series: [{ label: 'CH₄ · 双通道' }, { label: 'CO · 双通道' }, { label: 'CH₄ · 仅甲烷化' }],
      diagnostics: [{ label: '平衡 CO₂' }, { label: '平衡 H₂' }, { label: '平衡 H₂O' }, { label: '双通道 CO₂ 转化率', unit: '%' },
        { label: '双通道 CH₄ 选择性', unit: '%' }, { label: '仅甲烷化 CO₂ 转化率', unit: '%' },
        { label: '甲烷通道 log₁₀(Q₁/K₁)' }, { label: '一氧化碳通道 log₁₀(Q₂/K₂)' },
        { label: 'C 物料余差' }, { label: 'H 物料余差' }, { label: 'O 物料余差' }],
      assumptions: gasCompetitionBoundary,
      parameters: fixedControls.map((id) => ({ id, ...gasCompetitionControls[id] })),
      source: gasCompetitionTopic,
    },
    parameters: input,
    yRange: [0, input.carbon],
  } satisfies Pick<ComputedChart, 'parameters' | 'points' | 'preset' | 'yRange'>
  return { chart, samples, positions, initialIndex: positions.indexOf(initial) }
}
