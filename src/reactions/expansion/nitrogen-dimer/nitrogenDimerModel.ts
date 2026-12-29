import type { ComputedChart } from '../../charts/chartData'
import { dimerBoundary, dimerSource, dimerThermochemistry } from '../../data/nitrogen-dimer-evidence'

const { monomer, dimer } = dimerThermochemistry
const gasConstantJ = 8.31446261815324
const gasConstantLBar = gasConstantJ / 100
const standardPressureBar = 1
export const dimerReactionEnthalpy = dimer.enthalpyKJ - 2 * monomer.enthalpyKJ
export const dimerReactionEntropy = dimer.entropyJ - 2 * monomer.entropyJ

export const dimerBaseline = { kelvin: 298.15, volume: 3 } as const
export const dimerControls = {
  nitrogenMmol: { label: 'NO₂ 计量总量', unit: 'mmol', min: 5, max: 50, step: 1, initial: 30 },
  kelvin: { label: '扰动后温度', unit: 'K', min: 285, max: 345, step: .05, initial: 298.15 },
  volume: { label: '扰动后容器体积', unit: 'L', min: 1.5, max: 7, step: .1, initial: 1.5 },
} as const
export const dimerKeys = ['nitrogenMmol', 'kelvin', 'volume'] as const
export type DimerInput = Record<(typeof dimerKeys)[number], number>
export const defaultDimerInput: DimerInput = { nitrogenMmol: 30, kelvin: 298.15, volume: 1.5 }
export const dimerPredictions = ['none', 'forward', 'reverse', 'unchanged'] as const
export type DimerPrediction = (typeof dimerPredictions)[number]

interface DimerAmounts {
  monomerMmol: number
  dimerMmol: number
}

export function dimerConstant(kelvin: number) {
  const gibbsJ = dimerReactionEnthalpy * 1000 - kelvin * dimerReactionEntropy
  return Math.exp(-gibbsJ / (gasConstantJ * kelvin))
}

function amountsForPressure(input: DimerInput, amounts: DimerAmounts) {
  const barPerMmol = gasConstantLBar * input.kelvin / input.volume / 1000
  const monomerBar = amounts.monomerMmol * barPerMmol
  const dimerBar = amounts.dimerMmol * barPerMmol
  const q = (dimerBar / standardPressureBar) / (monomerBar / standardPressureBar) ** 2
  return {
    ...amounts, monomerBar, dimerBar, totalBar: monomerBar + dimerBar, quotient: q,
    monomerConcentration: amounts.monomerMmol / input.volume,
    nitrogenResidual: amounts.monomerMmol + 2 * amounts.dimerMmol - input.nitrogenMmol,
  }
}

export function solveDimer(input: DimerInput) {
  for (const id of dimerKeys) {
    const { min, max } = dimerControls[id]
    if (!(input[id] >= min && input[id] <= max)) throw new RangeError(dimerControls[id].label + '超出模型范围。')
  }
  const k = dimerConstant(input.kelvin)
  const coefficient = k * gasConstantLBar * input.kelvin / (input.volume * 1000 * standardPressureBar)
  // N = n(NO₂) + 2 n(N₂O₄) and n(N₂O₄) = coefficient × n(NO₂)².
  const monomerMmol = (2 * input.nitrogenMmol) / (1 + Math.sqrt(1 + 8 * coefficient * input.nitrogenMmol))
  const dimerMmol = coefficient * monomerMmol ** 2
  return { ...amountsForPressure(input, { monomerMmol, dimerMmol }), constant: k }
}

export function planDimer(input: DimerInput) {
  const baseline = solveDimer({ ...input, ...dimerBaseline })
  const equilibrium = solveDimer(input)
  const instant = amountsForPressure(input, baseline)
  const direction: Exclude<DimerPrediction, 'none'> = Math.abs(Math.log(instant.quotient / equilibrium.constant)) < 1e-10
    ? 'unchanged' : instant.quotient < equilibrium.constant ? 'forward' : 'reverse'
  return { baseline, equilibrium, instant, direction,
    pointAt(progress: number) {
      return amountsForPressure(input, {
        monomerMmol: baseline.monomerMmol + progress * (equilibrium.monomerMmol - baseline.monomerMmol),
        dimerMmol: baseline.dimerMmol + progress * (equilibrium.dimerMmol - baseline.dimerMmol),
      })
    } }
}

export const dimerSamples = 100
export type DimerChart = Pick<ComputedChart, 'parameters' | 'points' | 'preset' | 'yRange'>
export function dimerChart(input: DimerInput, plan: ReturnType<typeof planDimer>): DimerChart {
  return {
    points: Array.from({ length: dimerSamples + 1 }, (_, index) => {
      const point = plan.pointAt(index / dimerSamples)
      return { x: 100 * index / dimerSamples, values: [point.monomerMmol, point.dimerMmol],
        diagnostics: [point.monomerBar, point.dimerBar, point.totalBar, point.quotient, plan.equilibrium.constant,
          Math.log10(point.quotient / plan.equilibrium.constant), point.nitrogenResidual] }
    }),
    parameters: input,
    preset: {
      title: '二氧化氮二聚扰动后计量插值', version: 'nitrogen-dioxide-ideal-dimerization-v1',
      x: { label: '扰动后教学进度', unit: '%' }, y: { label: '气相物质的量', unit: 'mmol' },
      series: [{ label: 'NO₂', unit: 'mmol' }, { label: 'N₂O₄', unit: 'mmol' }],
      diagnostics: [{ label: 'NO₂ 分压', unit: 'bar' }, { label: 'N₂O₄ 分压', unit: 'bar' }, { label: '总压', unit: 'bar' },
        { label: '二聚反应商 Q' }, { label: '二聚平衡常数 K' }, { label: 'log₁₀(Q/K)' }, { label: '氮原子账目余差', unit: 'mmol' }],
      assumptions: dimerBoundary + ' NIST 热力学数据：' + [monomer.source.url, dimer.source.url].join('；'),
      parameters: dimerKeys.map((id) => ({ id, ...dimerControls[id] })),
      source: dimerSource,
    },
    yRange: [0, input.nitrogenMmol],
  }
}
