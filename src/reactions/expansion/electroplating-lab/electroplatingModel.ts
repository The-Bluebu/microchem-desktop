import { z } from 'zod'
import type { ComputedChart } from '../../charts/chartData'
import { faradayConstant, waterElectrolysisSources } from '../water-electrolysis/waterElectrolysisModel'

export const platingMetals = {
  copper: {
    label: '铜', electronCount: 2, molarMass: 63.546, bulkDensity: 8.96,
    halfReaction: 'Cu²⁺(aq) + 2 e⁻ → Cu(s)', stock: 'copperStock',
    source: { title: '英国皇家化学会 · 铜', locator: 'Fact box，室温密度、相对原子质量', url: 'https://periodic-table.rsc.org/element/29/copper' },
  },
  silver: {
    label: '银', electronCount: 1, molarMass: 107.868, bulkDensity: 10.5,
    halfReaction: 'Ag⁺(aq) + e⁻ → Ag(s)', stock: 'silverStock',
    source: { title: '英国皇家化学会 · 银', locator: 'Fact box，室温密度、相对原子质量', url: 'https://periodic-table.rsc.org/element/47/silver' },
  },
} as const
export const platingMetalIds = ['copper', 'silver'] as const
export type PlatingMetal = (typeof platingMetalIds)[number]

export const platingSources = [
  { title: 'OpenStax Chemistry 2e §17.7', locator: 'Electroplating 图 17.20 的银阴极半反应；Quantitative Aspects 与例 17.9 的电荷及质量换算', url: 'https://openstax.org/books/chemistry-2e/pages/17-7-electrolysis#CNX_Chem_17_07_Electroplate' },
  { title: 'OpenStax Chemistry 2e 附录 L', locator: '标准还原电位表的 Cu²⁺ + 2 e⁻ → Cu 一行', url: 'https://openstax.org/books/chemistry-2e/pages/l-standard-electrode-half-cell-potentials' },
  waterElectrolysisSources[1],
  platingMetals.copper.source,
  platingMetals.silver.source,
] as const

export const platingBoundary = '两条曲线代表各自独立的理想阴极，各施加同一模型电荷和预设效率。模型按有限的初始金属离子库存记账。库存耗尽后多余电荷仍记在账上，其归宿未建模。厚度按单面均匀致密的体相金属估算，实际效率、厚度分布、析气、传质和阳极均未建模。'

export const platingControls = {
  charge: { label: '总模型电荷', unit: 'C', min: 10, max: 400, step: 10, initial: 260 },
  efficiency: { label: '预设沉积效率', unit: '%', min: 0, max: 100, step: 5, initial: 80 },
  area: { label: '单面有效面积', unit: 'cm²', min: 1, max: 30, step: 1, initial: 12 },
  copperStock: { label: '初始铜离子', unit: 'mmol', min: 0, max: 6, step: .1, initial: 1.2 },
  silverStock: { label: '初始银离子', unit: 'mmol', min: 0, max: 6, step: .1, initial: 1.2 },
} as const
export const platingControlKeys = ['charge', 'efficiency', 'area', 'copperStock', 'silverStock'] as const
export const platingViews = ['mass', 'thickness'] as const
export type PlatingView = (typeof platingViews)[number]
export const platingViewLabels = {
  mass: { label: '沉积质量', unit: 'mg' },
  thickness: { label: '理想均匀镀层厚度', unit: 'μm' },
} as const
const bounded = ({ min, max }: { min: number; max: number }) => z.number().finite().min(min).max(max)
export const electroplatingCheckpointSchema = z.strictObject({
  charge: bounded(platingControls.charge),
  efficiency: bounded(platingControls.efficiency),
  area: bounded(platingControls.area),
  copperStock: bounded(platingControls.copperStock),
  silverStock: bounded(platingControls.silverStock),
  view: z.enum(platingViews),
})
export type PlatingSettings = z.infer<typeof electroplatingCheckpointSchema>
export const defaultPlatingSettings: PlatingSettings = {
  charge: platingControls.charge.initial, efficiency: platingControls.efficiency.initial, area: platingControls.area.initial,
  copperStock: platingControls.copperStock.initial, silverStock: platingControls.silverStock.initial, view: 'mass',
}

const chargePerMmolElectron = faradayConstant / 1000

export function prepareElectroplating(rawSettings: PlatingSettings) {
  const settings = electroplatingCheckpointSchema.parse(rawSettings)
  const efficiency = settings.efficiency / 100

  function stockLimitCharge(metal: PlatingMetal) {
    const { electronCount, stock } = platingMetals[metal]
    return efficiency === 0 ? null : settings[stock] * electronCount * chargePerMmolElectron / efficiency
  }

  function deposit(metal: PlatingMetal, totalCharge: number) {
    const { electronCount, molarMass, bulkDensity, stock } = platingMetals[metal]
    const initialIons = settings[stock]
    const eligibleCharge = totalCharge * efficiency
    const metalMmol = Math.min(initialIons, eligibleCharge / (electronCount * chargePerMmolElectron))
    const ionsLeftMmol = initialIons - metalMmol
    const depositedElectronMmol = metalMmol * electronCount
    const depositionCharge = depositedElectronMmol * chargePerMmolElectron
    const efficiencyLossCharge = totalCharge - eligibleCharge
    const stockLossCharge = Math.max(0, eligibleCharge - depositionCharge)
    const mass = metalMmol * molarMass
    const thickness = 10 * mass / (bulkDensity * settings.area)
    return {
      metalMmol, ionsLeftMmol, depositedElectronMmol, depositionCharge, efficiencyLossCharge, stockLossCharge,
      mass, thickness, chargeResidual: totalCharge - depositionCharge - efficiencyLossCharge - stockLossCharge,
      inventoryResidual: metalMmol + ionsLeftMmol - initialIons,
    }
  }

  return {
    stockLimitCharge,
    sample(progress: number) {
      if (!(progress >= 0 && progress <= 1)) throw new RangeError('取样进度须在 0–100% 范围内。')
      const totalCharge = settings.charge * progress
      return {
        totalCharge, totalElectronMmol: totalCharge / chargePerMmolElectron,
        copper: deposit('copper', totalCharge), silver: deposit('silver', totalCharge),
      }
    },
  }
}

export const platingSamples = 100
type PlatingChart = Pick<ComputedChart, 'preset' | 'points' | 'parameters' | 'yRange'>
export function electroplatingChart(settings: PlatingSettings, model = prepareElectroplating(settings)): PlatingChart {
  const column = platingViewLabels[settings.view]
  const progresses = new Set(Array.from({ length: platingSamples + 1 }, (_, index) => index / platingSamples))
  for (const metal of platingMetalIds) {
    const limit = model.stockLimitCharge(metal)
    if (limit !== null && limit > 0 && limit < settings.charge) progresses.add(limit / settings.charge)
  }
  const points = [...progresses].sort((a, b) => a - b).map((progress) => {
    const point = model.sample(progress)
    return {
      x: point.totalCharge,
      values: platingMetalIds.map((metal) => point[metal][settings.view]),
      diagnostics: [point.totalElectronMmol, ...platingMetalIds.flatMap((metal) => {
        const record = point[metal]
        return [record.metalMmol, record.ionsLeftMmol, record.mass, record.thickness, record.depositionCharge,
          record.efficiencyLossCharge, record.stockLossCharge, record.chargeResidual, record.inventoryResidual]
      })],
    }
  })
  return {
    preset: {
      title: '同电荷下的铜银阴极计量', version: 'finite-cathodic-plating-v1',
      x: { label: '已施加模型电荷', unit: 'C' }, y: column,
      series: platingMetalIds.map((metal) => ({ label: platingMetals[metal].label + column.label, unit: column.unit })),
      diagnostics: [{ label: '电子总量', unit: 'mmol' }, ...platingMetalIds.flatMap((metal) => {
        const prefix = platingMetals[metal].label
        return [
          { label: prefix + '沉积量', unit: 'mmol' }, { label: prefix + '余离子', unit: 'mmol' },
          { label: prefix + '沉积质量', unit: 'mg' }, { label: prefix + '均匀膜厚估计', unit: 'μm' },
          { label: prefix + '计入沉积电荷', unit: 'C' }, { label: prefix + '预设效率未计入电荷', unit: 'C' },
          { label: prefix + '库存上限未计入电荷', unit: 'C' }, { label: prefix + '电荷余差', unit: 'C' },
          { label: prefix + '金属物料余差', unit: 'mmol' },
        ]
      })],
      parameters: platingControlKeys.map((id) => ({ id, ...platingControls[id] })),
      assumptions: platingBoundary + ' 其余出处 ' + platingSources.slice(1).map(({ url }) => url).join('；') + '。',
      source: platingSources[0],
    },
    parameters: Object.fromEntries(platingControlKeys.map((id) => [id, settings[id]])),
    points,
    yRange: [0, Math.max(1, ...points.at(-1)!.values) * 1.1],
  }
}
