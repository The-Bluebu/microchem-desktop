import { faradayConstant } from '../water-electrolysis/waterElectrolysisModel'

export const fuelCellModelId = 'ideal-proton-exchange-hydrogen-fuel-cell-v1'

export const fuelCellSources = [
  { title: '美国能源部 · Fuel Cells', url: 'https://www.energy.gov/eere/fuelcells/fuel-cells',
    locator: 'How Fuel Cells Work，阳极电子经外电路，质子经电解质，阴极生成水' },
  { title: '美国能源部 · Types of Fuel Cells', url: 'https://www.energy.gov/eere/fuelcells/types-fuel-cells',
    locator: 'Polymer Electrolyte Membrane Fuel Cells，质子交换膜属于聚合物电解质膜' },
  { title: 'OpenStax Chemistry 2e · §17.5', url: 'https://openstax.org/books/chemistry-2e/pages/17-5-batteries-and-fuel-cells',
    locator: 'Fuel Cells，小节半反应、总反应和图 17.14' },
] as const

export const fuelCellBoundary = '酸性质子交换膜的虚拟净计量。只跟踪有限的氢、氧模型库存，产物按液态水计量。实际水相受条件影响。模型省略副反应、气体穿膜、动力学、热与能量输出。播放只表示推进模型账目。'

export const fuelCellEquations = {
  anode: '2 H₂(g) → 4 H⁺ + 4 e⁻',
  cathode: 'O₂(g) + 4 H⁺ + 4 e⁻ → 2 H₂O(l)',
  net: '2 H₂(g) + O₂(g) → 2 H₂O(l)',
} as const

export const fuelCellControls = [
  { id: 'hydrogen', label: '虚拟 H₂ 库存', min: 0, max: 12, step: .5 },
  { id: 'oxygen', label: '虚拟 O₂ 库存', min: 0, max: 8, step: .5 },
] as const

export type FuelCellInventory = Record<typeof fuelCellControls[number]['id'], number>

export const fuelCellCases = [
  { id: 'matched', label: '恰好消耗', inventory: { hydrogen: 4, oxygen: 2 } },
  { id: 'oxygen-limited', label: '氧受限', inventory: { hydrogen: 4, oxygen: 1 } },
  { id: 'hydrogen-limited', label: '氢受限', inventory: { hydrogen: 2, oxygen: 2 } },
] as const satisfies ReadonlyArray<{ id: string; label: string; inventory: FuelCellInventory }>

export function fuelCellPoint(inventory: FuelCellInventory, progress: number) {
  for (const { id, min, max, label } of fuelCellControls) {
    if (!(inventory[id] >= min && inventory[id] <= max)) throw new RangeError(`${label}须为 ${min}–${max} mmol 范围内的数值。`)
  }
  if (!(progress >= 0 && progress <= 1)) throw new RangeError('模型进度须在 0–1 之间。')

  const extentFromHydrogen = inventory.hydrogen / 2
  const extentFromOxygen = inventory.oxygen
  const maxExtent = Math.min(extentFromHydrogen, extentFromOxygen)
  const extent = progress * maxExtent
  const hydrogenConsumed = 2 * extent
  const oxygenConsumed = extent
  const waterProduced = 2 * extent
  const electronReleased = 2 * hydrogenConsumed
  const electronReceived = 4 * oxygenConsumed
  const protonProduced = 2 * hydrogenConsumed
  const protonConsumed = 2 * waterProduced
  const hydrogenRemaining = inventory.hydrogen - hydrogenConsumed
  const oxygenRemaining = inventory.oxygen - oxygenConsumed

  return {
    maxExtent, extent, hydrogenConsumed, oxygenConsumed, waterProduced, hydrogenRemaining, oxygenRemaining,
    electronReleased, electronReceived, protonProduced, protonConsumed,
    circuitCharge: electronReleased * faradayConstant / 1000,
    limiting: extentFromHydrogen === extentFromOxygen ? 'matched' as const
      : extentFromHydrogen < extentFromOxygen ? 'hydrogen-limited' as const : 'oxygen-limited' as const,
    residuals: {
      hydrogen: 2 * (hydrogenRemaining + waterProduced - inventory.hydrogen),
      oxygen: 2 * oxygenRemaining + waterProduced - 2 * inventory.oxygen,
      electrons: electronReleased - electronReceived,
      protons: protonProduced - protonConsumed,
      cathodeCharge: protonConsumed - electronReceived,
    },
  }
}

export function fuelCellCsv(inventory: FuelCellInventory) {
  const metadata = [
    ['模型', fuelCellModelId], ['模型边界', fuelCellBoundary],
    ...fuelCellSources.map(({ title, url, locator }) => ['出处', title, url, locator]),
    ['净反应', fuelCellEquations.net], ['初始 H₂ mmol', inventory.hydrogen], ['初始 O₂ mmol', inventory.oxygen],
  ]
  const columns = ['进度 %', '反应进度 mmol', '剩余 H₂ mmol', '剩余 O₂ mmol', '生成 H₂O(l) mmol',
    '阳极放出 e⁻ mmol', '阴极接收 e⁻ mmol', '阳极生成 H⁺ mmol', '阴极消耗 H⁺ mmol',
    '外路电荷 C', '氢原子余差 mmol', '氧原子余差 mmol', '电子余差 mmol', '质子余差 mmol', '阴极电荷余差 mmol']
  const rows = Array.from({ length: 101 }, (_, sample) => {
    const point = fuelCellPoint(inventory, sample / 100)
    return [sample, point.extent, point.hydrogenRemaining, point.oxygenRemaining, point.waterProduced,
      point.electronReleased, point.electronReceived, point.protonProduced, point.protonConsumed, point.circuitCharge,
      ...Object.values(point.residuals)]
  })
  const cell = (value: string | number) => typeof value === 'number' ? String(value) : '"' + value.replaceAll('"', '""') + '"'
  return '\uFEFF' + [...metadata, columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
