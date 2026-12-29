import type { ComputedChart } from '../../charts/chartData'
import { chlorideKsp, iodideKsp, solveSelectivePrecipitation, sourceJ } from '../selective/selectiveModel'

export const exchangeId = 'ideal-solid-silver-halide-exchange-v1'
export const exchangeConstant = chlorideKsp / iodideKsp
export const exchangeSteps = 120
export const exchangeBoundary = '25 °C、固定体积，初始只投 AgCl 固相，扫描中引入 I⁻，以等量 Na⁺ 做电荷记账。每个样点单独求解平衡。忽略活度修正、络合、光化学、固相动力学与其余相。'
export const exchangeSource = { ...sourceJ, locator: sourceJ.locator + '；本净式由两条溶度积反应相加得到。' }

export function silverExchangeAt(initialMillimolar: number, iodideEquivalents: number) {
  if (!(initialMillimolar >= .1 && initialMillimolar <= 3 && iodideEquivalents >= 0 && iodideEquivalents <= 2)) {
    throw new RangeError('初始总银量适用 0.1–3 mmol/L；碘离子供给适用 0–2 模型当量。')
  }
  const initial = initialMillimolar / 1000
  const iodineTotal = initial * iodideEquivalents
  const { silver, chloride, iodide, silverResidual } = solveSelectivePrecipitation(initial, iodineTotal, initial)
  return {
    iodideEquivalents, iodineTotal, silver,
    chlorideFree: chloride.dissolved, iodideFree: iodide.dissolved,
    chlorideSolid: chloride.solid, iodideSolid: iodide.solid,
    chlorideSaturation: chloride.saturation, iodideSaturation: iodide.saturation,
    exchangeQuotient: iodide.dissolved > 0 ? chloride.dissolved / iodide.dissolved : undefined,
    silverResidual, chlorineResidual: chloride.massResidual, iodineResidual: iodide.massResidual,
    chargeResidual: silver + iodineTotal - chloride.dissolved - iodide.dissolved,
  }
}

export function silverExchangeSeries(initialMillimolar: number, endIodideEquivalents: number) {
  const samples = Array.from({ length: exchangeSteps + 1 }, (_, index) =>
    silverExchangeAt(initialMillimolar, endIodideEquivalents * index / exchangeSteps))
  const chart: Pick<ComputedChart, 'preset' | 'parameters' | 'points' | 'yRange'> = {
    preset: {
      title: '氯化银与碘化银的固相转化', version: exchangeId, assumptions: exchangeBoundary, source: exchangeSource,
      x: { label: 'I⁻ 投入量相对初始总银量的倍数' }, y: { label: '固相折算量', unit: 'mmol/L' },
      series: [{ label: 'AgCl 固相', unit: 'mmol/L' }, { label: 'AgI 固相', unit: 'mmol/L' }],
      parameters: [
        { id: 'initialMillimolar', label: '初始 AgCl 折算量', unit: 'mmol/L', initial: 1, min: .1, max: 3, step: .1 },
        { id: 'endIodideEquivalents', label: 'I⁻ 扫描上限倍数', initial: 1.5, min: .1, max: 2, step: .1 },
      ],
      diagnostics: [
        ...['Ag⁺', 'Cl⁻', 'I⁻', 'Na⁺'].map((label) => ({ label, unit: 'mol/L' })),
        { label: 'AgCl Qsp/Ksp' }, { label: 'AgI Qsp/Ksp' },
        ...['Ag 物料残差', 'Cl 物料残差', 'I 物料残差', '电荷残差'].map((label) => ({ label, unit: 'mol/L' })),
      ],
    },
    parameters: { initialMillimolar, endIodideEquivalents },
    points: samples.map((point) => ({
      x: point.iodideEquivalents,
      values: [point.chlorideSolid * 1000, point.iodideSolid * 1000],
      diagnostics: [point.silver, point.chlorideFree, point.iodideFree, point.iodineTotal,
        point.chlorideSaturation, point.iodideSaturation, point.silverResidual, point.chlorineResidual,
        point.iodineResidual, point.chargeResidual],
    })),
    yRange: [0, initialMillimolar],
  }
  return { samples, chart }
}
