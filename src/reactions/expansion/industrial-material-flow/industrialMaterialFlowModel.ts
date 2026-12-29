import { z } from 'zod'
import { molarMass, naclReferences, saturationGPer100GWater } from '../nacl-hydration/naclHydrationModel'

export const flowSources = [
  {
    title: 'RSC Education 与 Nuffield Foundation',
    locator: 'Separating sand and salt by filtering and evaporation，课堂实验与学生问题。依据溶解性差异分离砂和盐。',
    url: 'https://edu.rsc.org/experiments/separating-sand-and-salt-by-filtering-and-evaporation/386.article',
  },
  {
    title: 'The Salt Association · How Do You Make Salt?',
    locator: 'White Salt Production 下的 Solution Mining 与 Vacuum Evaporation Refinement。卤水先净化，再蒸发结晶并把固体与液体分开。',
    url: 'https://saltassociation.co.uk/education/make-salt/#whitesalt',
  },
  {
    ...naclReferences[2],
    locator: '溶解度数据用于纯水近似。25 °C，每 100 g 水可溶约 36.0 g NaCl。',
  },
  {
    title: 'PubChem CID 24261 · Silicon dioxide',
    locator: '石英模型按 SiO₂ 化学式单位换算，式量为 60.084 g/mol。',
    url: 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/24261/property/MolecularWeight/JSON',
  },
  {
    title: 'NIST Chemistry WebBook · Water',
    locator: '水的分子量为 18.0153 g/mol。',
    url: 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C7732185&Units=SI',
  },
] as const

export const flowBoundary = '模拟含砂岩盐的物理分离。以石英代表不溶颗粒，忽略硅的溶解和其它杂质。卤水按恒定 25 °C 的近似饱和比例计，水量减少后的过饱和盐计入固形物。滤液收集、砂截留、移水比例与各阶段进度均为教学量。工业资料用于对照流程；实际厂线的净化反应、加热、真空、分离设备和晶体夹带均未建模。'

export const flowElements = ['Na', 'Cl', 'Si', 'H', 'O'] as const
export type FlowElement = (typeof flowElements)[number]

export const flowControls = {
  saltG: { label: '进料氯化钠', unit: 'g', min: 0, max: 30, step: 1 },
  sandG: { label: '进料石英砂', unit: 'g', min: 0, max: 15, step: .5 },
  waterG: { label: '进料水', unit: 'g', min: 10, max: 100, step: 1 },
  brinePercent: { label: '卤水收集率', unit: '%', min: 50, max: 100, step: 1 },
  capturePercent: { label: '石英砂截留率', unit: '%', min: 0, max: 100, step: 1 },
  evaporationPercent: { label: '结晶槽移水比例', unit: '%', min: 0, max: 100, step: 1 },
} as const
export const flowControlKeys = ['saltG', 'sandG', 'waterG', 'brinePercent', 'capturePercent', 'evaporationPercent'] as const

function limit({ min, max }: { min: number; max: number }) {
  return z.number().finite().min(min).max(max)
}

export const industrialFlowCheckpointSchema = z.strictObject({
  saltG: limit(flowControls.saltG),
  sandG: limit(flowControls.sandG),
  waterG: limit(flowControls.waterG),
  brinePercent: limit(flowControls.brinePercent),
  capturePercent: limit(flowControls.capturePercent),
  evaporationPercent: limit(flowControls.evaporationPercent),
  bypass: z.boolean(),
  element: z.enum(flowElements),
})
export type FlowSettings = z.infer<typeof industrialFlowCheckpointSchema>
export const defaultFlowSettings: FlowSettings = {
  saltG: 12, sandG: 3, waterG: 50, brinePercent: 90, capturePercent: 95, evaporationPercent: 70, bypass: false, element: 'Si',
}

export const flowStreams = ['feed', 'reject', 'liquid', 'solids', 'removed'] as const
type Stream = (typeof flowStreams)[number]
export const flowStreamLabels: Record<Stream, string> = {
  feed: '原浆槽', reject: '分离残渣', liquid: '结晶槽液相', solids: '结晶槽固形物', removed: '移出的水',
}
interface Materials {
  saltG: number
  sandG: number
  waterG: number
}

const names = ['原料配液', '分离与转槽', '移水结晶'] as const
type FlowStage = 0 | 1 | 2
const cuts = [0, 1 / 3, 2 / 3, 1] as const
export const flowPositions = cuts

const dissolvedPerWater = saturationGPer100GWater / 100
const silicaMolarMass = 60.084
const waterMolarMass = 18.0153

function stageProgress(progress: number, stage: FlowStage) {
  return Math.max(0, Math.min(1, (progress - cuts[stage]) / (cuts[stage + 1]! - cuts[stage])))
}

export function flowElementLedger(material: Materials): Record<FlowElement, number> {
  const salt = material.saltG / molarMass * 1000
  const silica = material.sandG / silicaMolarMass * 1000
  const water = material.waterG / waterMolarMass * 1000
  return { Na: salt, Cl: salt, Si: silica, H: 2 * water, O: 2 * silica + water }
}

export function prepareIndustrialFlow(settings: FlowSettings) {
  const { saltG, sandG, waterG, brinePercent, capturePercent, evaporationPercent, bypass } = industrialFlowCheckpointSchema.parse(settings)
  const dissolvedAtEnd = Math.min(saltG, dissolvedPerWater * waterG)
  const solidSalt = saltG - dissolvedAtEnd
  const transferredFraction = bypass ? 1 : brinePercent / 100
  const capturedSand = bypass ? 0 : sandG * capturePercent / 100
  const incoming = flowElementLedger({ saltG, sandG, waterG })

  return {
    sample(progress: number) {
      if (!(progress >= 0 && progress <= 1)) throw new RangeError('工艺模型进度须在 0–1 之间。')
      const dissolution = stageProgress(progress, 0)
      const separation = stageProgress(progress, 1)
      const crystallization = stageProgress(progress, 2)
      const brineWater = waterG * transferredFraction * separation
      const brineSalt = dissolvedAtEnd * transferredFraction * separation
      const removedWater = brineWater * crystallization * evaporationPercent / 100
      const remainingWater = brineWater - removedWater
      const crystalsG = Math.max(0, brineSalt - dissolvedPerWater * remainingWater)
      const feedFraction = 1 - separation
      const dissolverSalt = dissolvedAtEnd * dissolution * feedFraction
      const streams = {
        feed: { saltG: saltG * feedFraction, sandG: sandG * feedFraction, waterG: waterG * feedFraction },
        reject: {
          saltG: (dissolvedAtEnd * (1 - transferredFraction) + (bypass ? 0 : solidSalt)) * separation,
          sandG: capturedSand * separation, waterG: waterG * (1 - transferredFraction) * separation,
        },
        liquid: { saltG: brineSalt - crystalsG, sandG: 0, waterG: remainingWater },
        solids: { saltG: crystalsG + (bypass ? solidSalt * separation : 0), sandG: (sandG - capturedSand) * separation, waterG: 0 },
        removed: { saltG: 0, sandG: 0, waterG: removedWater },
      } satisfies Record<Stream, Materials>
      const elementByStream = {
        feed: flowElementLedger(streams.feed), reject: flowElementLedger(streams.reject),
        liquid: flowElementLedger(streams.liquid), solids: flowElementLedger(streams.solids),
        removed: flowElementLedger(streams.removed),
      } satisfies Record<Stream, Record<FlowElement, number>>
      const residual = Object.fromEntries(flowElements.map((element) => [
        element, incoming[element] - flowStreams.reduce((total, stream) => total + elementByStream[stream][element], 0),
      ])) as Record<FlowElement, number>
      const solidMass = streams.solids.saltG + streams.solids.sandG
      return {
        stage: names[progress < 1 / 3 ? 0 : progress < 2 / 3 ? 1 : 2], streams, elementByStream, residual, incoming, crystalsG, dissolverSalt,
        purityPercent: solidMass > 0 ? 100 * streams.solids.saltG / solidMass : null,
        recoveryPercent: saltG > 0 ? 100 * streams.solids.saltG / saltG : null,
      }
    },
  }
}

export function industrialFlowCsv(settings: FlowSettings) {
  const model = prepareIndustrialFlow(settings)
  const rows: Array<Array<string | number>> = [
    ['模型', '岩盐提纯与元素流向'],
    ['边界', flowBoundary],
    ['流程', settings.bypass ? '绕过除杂' : '经过除杂'],
    ...flowControlKeys.map((key) => [flowControls[key].label, settings[key], flowControls[key].unit]),
    ...flowSources.map(({ title, url, locator }) => [title, url, locator]),
    ['进度 (%)', '流程段', ...flowStreams.flatMap((stream) => ['NaCl', 'SiO₂', '水'].map((item) => flowStreamLabels[stream] + ' ' + item + ' (g)')),
      ...flowStreams.flatMap((stream) => flowElements.map((item) => flowStreamLabels[stream] + ' ' + item + ' (mmol 原子)')),
      ...flowElements.map((item) => item + ' 守恒余差 (mmol 原子)'), '干固形物 NaCl 质量分数 (%)', 'NaCl 回收率 (%)'],
  ]
  const points = [...new Set([...Array.from({ length: 101 }, (_, index) => index / 100), ...flowPositions])].sort((a, b) => a - b)
  for (const progress of points) {
    const state = model.sample(progress)
    rows.push([100 * progress, state.stage,
      ...flowStreams.flatMap((stream) => [state.streams[stream].saltG, state.streams[stream].sandG, state.streams[stream].waterG]),
      ...flowStreams.flatMap((stream) => flowElements.map((item) => state.elementByStream[stream][item])),
      ...flowElements.map((item) => state.residual[item]), state.purityPercent ?? '', state.recoveryPercent ?? ''])
  }
  const escape = (value: string | number) => {
    const cell = typeof value === 'number' ? String(Number(value.toPrecision(11))) : value
    return /[",\r\n]/.test(cell) ? '"' + cell.replaceAll('"', '""') + '"' : cell
  }
  return '\uFEFF' + rows.map((row) => row.map(escape).join(',')).join('\r\n') + '\r\n'
}
