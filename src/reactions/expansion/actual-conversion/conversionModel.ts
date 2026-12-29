import { z } from 'zod'

export const conversionSource = {
  title: 'H. S. Isbell and W. W. Pigman · J. Research of the National Bureau of Standards 18 (1937)',
  locator: '表 10，印刷页 179（PDF 第 39 页），α-d-Glucose 与 β-d-Glucose 的 Observed reading 列和 ∞ 行',
  url: 'https://nvlpubs.nist.gov/nistpubs/jres/18/jresv18n2p141_A1b.pdf#page=39',
}

export const conversionDatasetIds = ['alpha-cold', 'alpha-room', 'beta-cold', 'beta-room'] as const
export const conversionQuantities = ['conversion', 'rotation'] as const
export const conversionCheckpointSchema = z.strictObject({
  dataset: z.enum(conversionDatasetIds),
  quantity: z.enum(conversionQuantities),
  reveal: z.boolean(),
})
export type ConversionSettings = z.infer<typeof conversionCheckpointSchema>
export type ConversionDatasetId = ConversionSettings['dataset']
export type ConversionQuantity = ConversionSettings['quantity']
type Observation = readonly [minute: number, instrument: number]

interface Dataset {
  start: 'α' | 'β'
  temperatureC: number
  equilibriumInstrument: number
  amplitude: number
  base10Rate: number
  specificFactor: number
  observations: readonly Observation[]
}

// Table 10 is transcribed from the facsimile, including the last observed row and its separate ∞ row.
// Its exponent uses base 10. It does not use the natural-log rate constant.
export const conversionData = {
  'alpha-cold': {
    start: 'α', temperatureC: 0.2, equilibriumInstrument: 23.74, amplitude: 27.05,
    base10Rate: .000741, specificFactor: 2.1946,
    observations: [
      [2.70, 50.67], [3.89, 50.60], [6.84, 50.46], [10.58, 50.31], [15.44, 50.08],
      [24.91, 49.61], [41.48, 48.90], [60.08, 48.14], [90.80, 46.93], [120.34, 45.84],
      [182.52, 43.63], [240.68, 41.81], [299.05, 40.10], [409.4, 37.34], [556.0, 34.34],
      [747.4, 31.44], [1352.1, 26.50],
    ],
  },
  'alpha-room': {
    start: 'α', temperatureC: 20, equilibriumInstrument: 23.94, amplitude: 27.01,
    base10Rate: .00632, specificFactor: 2.2013,
    observations: [
      [1.59, 50.33], [2.56, 49.98], [4.76, 49.15], [7.44, 48.13], [9.93, 47.29],
      [16.36, 45.19], [20.63, 43.92], [25.51, 42.53], [30.03, 41.39], [39.94, 39.07],
      [49.83, 37.01], [59.95, 35.27], [75.01, 33.08], [89.84, 31.28], [120.94, 28.62],
      [169.19, 26.31],
    ],
  },
  'beta-cold': {
    start: 'β', temperatureC: 0.2, equilibriumInstrument: 23.66, amplitude: -15.29,
    base10Rate: .000738, specificFactor: 2.2020,
    observations: [
      [3.02, 8.45], [4.59, 8.48], [10.01, 8.68], [21.83, 8.92], [39.84, 9.39],
      [59.90, 9.85], [90.00, 10.56], [120.17, 11.19], [181.9, 12.45], [246.8, 13.61],
      [302.6, 14.56], [390.4, 15.80], [544.6, 17.60], [1366.3, 22.09],
    ],
  },
  'beta-room': {
    start: 'β', temperatureC: 20, equilibriumInstrument: 23.98, amplitude: -15.45,
    base10Rate: .00625, specificFactor: 2.1927,
    observations: [
      [1.48, 8.86], [2.46, 9.06], [4.96, 9.57], [9.91, 10.57], [14.96, 11.52],
      [19.96, 12.39], [29.95, 13.96], [45.32, 15.95], [60.04, 17.53], [90.07, 19.81],
      [120.20, 21.30], [183.95, 22.93],
    ],
  },
} as const satisfies Record<ConversionDatasetId, Dataset>

export const defaultConversion: ConversionSettings = { dataset: 'alpha-room', quantity: 'conversion', reveal: false }
const specificAnchors = (temperatureC: number) => temperatureC === 20
  ? [conversionData['alpha-room'], conversionData['beta-room']] as const
  : [conversionData['alpha-cold'], conversionData['beta-cold']] as const

function specificIntercept(dataset: Dataset) {
  return (dataset.equilibriumInstrument + dataset.amplitude) * dataset.specificFactor
}

function apparentConversion(dataset: Dataset, instrument: number) {
  const [alphaDataset, betaDataset] = specificAnchors(dataset.temperatureC)
  const alpha = specificIntercept(alphaDataset)
  const beta = specificIntercept(betaDataset)
  const specificReading = instrument * dataset.specificFactor
  const initial = dataset.start === 'α' ? alpha : beta
  return 100 * (initial - specificReading) / (dataset.start === 'α' ? alpha - beta : beta - alpha)
}

function modeledInstrument(dataset: Dataset, minutes: number) {
  return dataset.equilibriumInstrument + dataset.amplitude * 10 ** (-dataset.base10Rate * minutes)
}

export function conversionTimeLimit(id: ConversionDatasetId) {
  return id.endsWith('cold') ? 1400 : 190
}

export function conversionPoint(id: ConversionDatasetId, minutes: number) {
  const dataset: Dataset = conversionData[id]
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > conversionTimeLimit(id)) {
    throw new RangeError('观察时刻超出该组资料的图示范围。')
  }
  const observed = dataset.observations.find(([time]) => Math.abs(time - minutes) < .000001)
  const fitted = modeledInstrument(dataset, minutes)
  return {
    minutes,
    modeledInstrument: fitted,
    modeledConversion: apparentConversion(dataset, fitted),
    observedInstrument: observed?.[1] ?? null,
    observedConversion: observed ? apparentConversion(dataset, observed[1]) : null,
    equilibriumInstrument: dataset.equilibriumInstrument,
    equilibriumConversion: apparentConversion(dataset, dataset.equilibriumInstrument),
  }
}

export function conversionSeries(id: ConversionDatasetId, quantity: ConversionQuantity) {
  const dataset = conversionData[id]
  const limit = conversionTimeLimit(id)
  const value = (instrument: number) => quantity === 'rotation' ? instrument : apparentConversion(dataset, instrument)
  return {
    limit,
    measured: dataset.observations.map(([minutes, reading]) => ({ minutes, value: value(reading) })),
    fit: Array.from({ length: 121 }, (_, index) => {
      const minutes = index * limit / 120
      return { minutes, value: value(modeledInstrument(dataset, minutes)) }
    }),
    equilibrium: value(dataset.equilibriumInstrument),
    yRange: quantity === 'conversion' ? [0, 70] as const : [0, 60] as const,
  }
}

const header = [
  '数据组','温度（°C）','记录类型','时间（min）','实测仪表读数（°S）','由读数折算的转化率（%）',
  '原文拟合读数（°S）','由拟合曲线折算的转化率（%）','来源',
]

export function conversionCsv(id: ConversionDatasetId) {
  const dataset = conversionData[id]
  const rows = dataset.observations.map(([minutes]) => {
    const value = conversionPoint(id, minutes)
    return [id, dataset.temperatureC, '表 10 实测', minutes, value.observedInstrument,
      value.observedConversion?.toFixed(5), value.modeledInstrument.toFixed(5), value.modeledConversion.toFixed(5), conversionSource.url]
  })
  rows.push([id, dataset.temperatureC, '表 10 平衡行', '∞', dataset.equilibriumInstrument,
    apparentConversion(dataset, dataset.equilibriumInstrument).toFixed(5), '', '', conversionSource.url])
  return '\uFEFF' + [header, ...rows].map((row) => row.join(',')).join('\r\n')
}
