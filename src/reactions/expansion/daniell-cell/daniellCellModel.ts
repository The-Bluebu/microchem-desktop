import { faradayConstant } from '../water-electrolysis/waterElectrolysisModel'

export const daniellCellModelId = 'ideal-zinc-copper-cell-bridge-ledgers-v1'
export const daniellSources = [
  { title: 'OpenStax Chemistry 2e · §17.2 原电池',
    url: 'https://openstax.org/books/chemistry-2e/pages/17-2-galvanic-cells',
    locator: '图 17.3 及惰性盐桥段落，解释外路电子迁移与液相电荷补偿' },
  { title: 'OpenStax Chemistry 2e · §17.3 电极电势',
    url: 'https://openstax.org/books/chemistry-2e/pages/17-3-electrode-and-cell-potentials',
    locator: '表 17.1 的 Cu²⁺/Cu 与 Zn²⁺/Zn 半反应，确定所选原电池的正向净式' },
] as const

export const daniellBoundary = '固定方向的理想净计量。两槽原有硫酸根视为旁观离子，盐桥只跟踪净补偿的 K⁺ 与 NO₃⁻。库存用来推演理论上限，初始水相假定电中性。模型省略真实盐桥内的多种离子扩散、活度、电压、电流和反应速率。断开任一路时，稳态模型取净反应进度为零。'

export const daniellEquations = {
  anode: 'Zn(s) → Zn²⁺(aq) + 2 e⁻',
  cathode: 'Cu²⁺(aq) + 2 e⁻ → Cu(s)',
  net: 'Zn(s) + Cu²⁺(aq) → Zn²⁺(aq) + Cu(s)',
} as const

export const daniellControls = [
  { id: 'zinc', label: '起始 Zn(s)', min: 0, max: 12, step: .25 },
  { id: 'copper', label: '起始 Cu²⁺(aq)', min: 0, max: 12, step: .25 },
  { id: 'bridge', label: '可迁移盐桥库存', min: 0, max: 24, step: .5 },
] as const
type InventoryKey = (typeof daniellControls)[number]['id']
type Inventory = Record<InventoryKey, number>
export type DaniellSettings = Inventory & { circuitClosed: boolean; bridgeConnected: boolean }
export const daniellCases = [
  { id: 'copper', label: '铜离子受限', inventory: { zinc: 5, copper: 4, bridge: 12 } },
  { id: 'bridge', label: '盐桥库存受限', inventory: { zinc: 5, copper: 4, bridge: 4 } },
  { id: 'zinc', label: '锌金属受限', inventory: { zinc: 1, copper: 4, bridge: 12 } },
] as const satisfies ReadonlyArray<{ id: InventoryKey; label: string; inventory: Inventory }>
export const defaultDaniellSettings: DaniellSettings = {
  ...daniellCases[0].inventory, circuitClosed: true, bridgeConnected: true,
}

const initialZincIons = 2

export function daniellPoint(settings: DaniellSettings, progress: number) {
  for (const { id, min, max } of daniellControls) {
    if (!(settings[id] >= min && settings[id] <= max)) throw new RangeError('虚拟库存超出模型范围。')
  }
  if (!(progress >= 0 && progress <= 1)) throw new RangeError('模型进度须在 0–1 之间。')

  const candidates: Inventory = { zinc: settings.zinc, copper: settings.copper, bridge: settings.bridge / 2 }
  const theoreticalExtent = Math.min(...Object.values(candidates))
  const capacityLimits = daniellControls.map(({ id }) => id).filter((id) => candidates[id] === theoreticalExtent)
  const conducting = settings.circuitClosed && settings.bridgeConnected
  const maxExtent = conducting ? theoreticalExtent : 0
  const extent = progress * maxExtent
  const zincRemaining = settings.zinc - extent
  const zincIons = initialZincIons + extent
  const copperIons = settings.copper - extent
  const copperAdded = extent
  const electronReleased = 2 * (settings.zinc - zincRemaining)
  const electronReceived = 2 * copperAdded
  const anodeNitrate = 2 * extent
  const cathodePotassium = 2 * extent
  const remainingNitrate = settings.bridge - anodeNitrate
  const remainingPotassium = settings.bridge - cathodePotassium

  return {
    maxExtent, theoreticalExtent, extent, capacityLimits, conducting, zincRemaining, zincIons, copperIons, copperAdded,
    anodeNitrate, cathodePotassium, remainingNitrate, remainingPotassium, electronReleased, electronReceived,
    circuitCharge: electronReceived * faradayConstant / 1000,
    residuals: {
      zinc: zincRemaining + zincIons - initialZincIons - settings.zinc,
      copper: copperIons + copperAdded - settings.copper,
      nitrate: remainingNitrate + anodeNitrate - settings.bridge,
      potassium: remainingPotassium + cathodePotassium - settings.bridge,
      electrons: electronReleased - electronReceived,
      anodeCharge: 2 * zincIons - 2 * initialZincIons - anodeNitrate,
      cathodeCharge: 2 * copperIons - 2 * settings.copper + cathodePotassium,
      bridgeCharge: remainingPotassium - remainingNitrate,
    },
  }
}

export function daniellCsv(settings: DaniellSettings) {
  const metadata = [
    ['模型', daniellCellModelId], ['模型边界', daniellBoundary], ['净反应', daniellEquations.net],
    ...daniellSources.map(({ title, url, locator }) => ['出处', title, url, locator]),
    ['起始 Zn mmol', settings.zinc], ['起始 Cu²⁺ mmol', settings.copper], ['起始盐桥离子对 mmol', settings.bridge],
    ['外电路', settings.circuitClosed ? '闭合' : '断开'], ['盐桥', settings.bridgeConnected ? '连通' : '断开'],
  ]
  const columns = ['进度 %', '反应进度 mmol', '剩余 Zn(s) mmol', '阳极 Zn²⁺(aq) mmol', '阴极 Cu²⁺(aq) mmol',
    '铜片新增 Cu(s) mmol', '外路放出 e⁻ mmol', '外路接收 e⁻ mmol', '阳极方向 NO₃⁻ mmol', '阴极方向 K⁺ mmol',
    '剩余 NO₃⁻ mmol', '剩余 K⁺ mmol', '外电路累计电荷 C', 'Zn 余差 mmol', 'Cu 余差 mmol', '硝酸根余差 mmol',
    '钾余差 mmol', '外路电子余差 mmol', '阳极液电荷余差 mmol', '阴极液电荷余差 mmol', '盐桥余差 mmol']
  const rows = Array.from({ length: 101 }, (_, sample) => {
    const point = daniellPoint(settings, sample / 100)
    return [sample, point.extent, point.zincRemaining, point.zincIons, point.copperIons, point.copperAdded,
      point.electronReleased, point.electronReceived, point.anodeNitrate, point.cathodePotassium, point.remainingNitrate,
      point.remainingPotassium, point.circuitCharge, ...Object.values(point.residuals)]
  })
  return '\uFEFF' + [...metadata, columns, ...rows].map((row) => row.map((value) => typeof value === 'number'
    ? String(Number(value.toFixed(9))) : '"' + value.replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n'
}
