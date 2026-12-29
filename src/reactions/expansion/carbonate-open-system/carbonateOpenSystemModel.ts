import { z } from 'zod'
import { limewaterConstants, limewaterSources, limewaterState } from '../limewater/limewaterModel'

export const carbonateOpenSystemModelId = 'carbonateOpenSystem'
export const carbonateOpenSources = [
  {
    title: 'U.S. Geological Survey · PHREEQC User’s Guide, Attachment B',
    locator: 'phreeqc.dat。SOLUTION_SPECIES 的碳酸根逐级质子化，以及 PHASES 的 Calcite 和 CO₂(g) 条目',
    url: 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm',
  },
  limewaterSources[1],
] as const

export const carbonateOpenBoundary = '25 °C、固定液体体积、单一方解石相，按稀溶液近似把活度换算为浓度，气体逸度近似取分压。封闭分支无头空间，预装无机碳限在水相和固相。开放分支连接恒分压气库，只交换中性 CO₂。忽略离子对、其他固相、盐度影响及气液传质速率。图中每点是独立平衡态。'

export const carbonateOpenConstants = {
  ...limewaterConstants,
  logHenry: -1.468,
  henryMolPerLAtm: 10 ** -1.468,
} as const

export const carbonateOpenControls = {
  calcium: { min: .5, max: 4, step: .1 },
  initialSolid: { min: 0, max: .5, step: .05 },
  preloadedCarbon: { min: 0, max: 20, step: .1 },
} as const
const chartModes = ['calcium', 'pH', 'carbon'] as const

function range({ min, max }: { min: number; max: number }) {
  return z.number().finite().min(min).max(max)
}

export const carbonateOpenSystemCheckpointSchema = z.strictObject({
  calcium: range(carbonateOpenControls.calcium),
  initialSolid: range(carbonateOpenControls.initialSolid),
  preloadedCarbon: range(carbonateOpenControls.preloadedCarbon),
  chart: z.enum(chartModes),
})
export type CarbonateOpenSettings = z.infer<typeof carbonateOpenSystemCheckpointSchema>

export const defaultCarbonateOpenSettings: CarbonateOpenSettings = {
  calcium: 2, initialSolid: .4, preloadedCarbon: 0, chart: 'calcium',
}

export const carbonatePressureLogAxis = Array.from({ length: 48 }, (_, index) => (index - 60) / 10)
export const defaultCarbonatePressureIndex = 26

const pressureMin = carbonatePressureLogAxis[0]!
const pressureMax = carbonatePressureLogAxis.at(-1)!

function rootOfIncreasing(evaluate: (logHydrogen: number) => number) {
  let low = -16
  let high = 1
  if (!(evaluate(low) < 0 && evaluate(high) > 0)) {
    throw new RangeError('开放碳酸盐体系超出适用的求根范围。')
  }
  for (let i = 0; i < 60; i += 1) {
    const mid = low + (high - low) / 2
    if (mid === low || mid === high) break
    if (evaluate(mid) < 0) low = mid
    else high = mid
  }
  return low + (high - low) / 2
}

export function compareCarbonateBoundaries(input: CarbonateOpenSettings) {
  const { calcium, initialSolid, preloadedCarbon } = carbonateOpenSystemCheckpointSchema.parse(input)
  const initialCarbonMmol = initialSolid + preloadedCarbon
  const initialAqueousCalciumMmol = calcium - initialSolid
  const totalCalcium = calcium / 1000
  const initialCarbon = initialCarbonMmol / 1000
  const { ka1, ka2, ksp, kw, henryMolPerLAtm } = carbonateOpenConstants
  const closed = limewaterState({
    calciumMmolPerL: calcium,
    alkalinityOffsetMmolPerL: 0,
    carbonMaximumMmolPerL: Math.max(1, initialCarbonMmol),
  }, initialCarbonMmol)

  function openAt(logPressure: number) {
    if (!Number.isFinite(logPressure) || logPressure < pressureMin || logPressure > pressureMax) {
      throw new RangeError('二氧化碳分压超出当前模型范围。')
    }
    const pressureAtm = 10 ** logPressure
    const neutral = henryMolPerLAtm * pressureAtm
    const bicarbonateFactor = ka1 * neutral
    const carbonateFactor = ka2 * bicarbonateFactor

    const at = (logHydrogen: number, saturated: boolean) => {
      const hydrogen = 10 ** logHydrogen
      const hydroxide = kw / hydrogen
      const bicarbonate = bicarbonateFactor / hydrogen
      const carbonate = carbonateFactor / hydrogen ** 2
      const dissolvedCalcium = saturated ? ksp / carbonate : totalCalcium
      const chargeResidual = hydrogen + 2 * dissolvedCalcium - hydroxide - bicarbonate - 2 * carbonate
      return { hydrogen, hydroxide, bicarbonate, carbonate, calcium: dissolvedCalcium, chargeResidual }
    }
    const noSolidLogHydrogen = rootOfIncreasing((x) => at(x, false).chargeResidual)
    const hasSolid = totalCalcium * at(noSolidLogHydrogen, false).carbonate > ksp
    const logHydrogen = hasSolid ? rootOfIncreasing((x) => at(x, true).chargeResidual) : noSolidLogHydrogen
    const water = at(logHydrogen, hasSolid)
    const solid = totalCalcium - water.calcium
    const dissolvedTotal = neutral + water.bicarbonate + water.carbonate
    const totalInternalCarbon = dissolvedTotal + solid
    const gasCarbonInput = totalInternalCarbon - initialCarbon
    const alkalinity = water.bicarbonate + 2 * water.carbonate + water.hydroxide - water.hydrogen

    return {
      ...water, logPressure, pressureAtm, pH: -logHydrogen,
      neutral, solid, dissolvedTotal, totalInternalCarbon, gasCarbonInput, alkalinity,
      saturationRatio: water.calcium * water.carbonate / ksp,
      calciumResidual: water.calcium + solid - totalCalcium,
      carbonResidual: totalInternalCarbon - gasCarbonInput - initialCarbon,
      alkalinityResidual: alkalinity + 2 * solid - 2 * totalCalcium,
    }
  }

  return { closed, openAt, initialCarbonMmol, initialAqueousCalciumMmol }
}

export function carbonateOpenSystemCsv(input: CarbonateOpenSettings, selected: number) {
  const { closed, openAt, initialCarbonMmol, initialAqueousCalciumMmol } = compareCarbonateBoundaries(input)
  const rows: Array<Array<number | string>> = [
    ['模型', '方解石与开放二氧化碳气库'],
    ['边界', carbonateOpenBoundary],
    ['初始总钙（mmol/L）', input.calcium],
    ['初始方解石（mmol/L）', input.initialSolid],
    ['初始液相钙分析量（mmol/L）', initialAqueousCalciumMmol],
    ['总预装无机碳（mmol/L）', initialCarbonMmol],
    ['换算约定', '正气库净输入为吸收，负值为释放。开放状态的碳差即气相交换。'],
    ['平衡常数', 'pKa₁', carbonateOpenConstants.pKa1, 'pKa₂', carbonateOpenConstants.pKa2,
      'pKsp', carbonateOpenConstants.pKsp, '亨利 log K', carbonateOpenConstants.logHenry, 'pKw', carbonateOpenConstants.pKw],
    ...carbonateOpenSources.map(({ title, url, locator }) => ['来源', title, locator, url]),
    ['选中', 'log₁₀(pCO₂/atm)', 'pCO₂（atm）', '开放 pH', '封闭 pH', '开放 Ca²⁺（mmol/L）', '封闭 Ca²⁺（mmol/L）',
      '开放方解石（mmol/L）', '封闭方解石（mmol/L）', '开放 CO₂*（mmol/L）', '开放 HCO₃⁻（mmol/L）',
      '开放 CO₃²⁻（mmol/L）', '开放水固总碳（mmol/L）', '封闭水固总碳（mmol/L）', '开放气库净输入（mmol C/L）',
      '开放 Q/Ksp', '封闭 Q/Ksp', '开放 Ca 残差（mol/L）', '开放电荷残差（mol/L）', '开放含气库碳残差（mol/L）',
      '开放总碱度残差（mol/L）', '封闭 C 残差（mol/L）'],
  ]
  for (const [index, pressureLog] of carbonatePressureLogAxis.entries()) {
    const open = openAt(pressureLog)
    rows.push([
      index === selected ? '当前' : '',
      pressureLog, open.pressureAtm, open.pH, closed.pH, 1000 * open.calcium, 1000 * closed.calcium,
      1000 * open.solid, 1000 * closed.solid, 1000 * open.neutral, 1000 * open.bicarbonate, 1000 * open.carbonate,
      1000 * open.totalInternalCarbon, initialCarbonMmol, 1000 * open.gasCarbonInput, open.saturationRatio, closed.saturationRatio,
      open.calciumResidual, open.chargeResidual, open.carbonResidual, open.alkalinityResidual, closed.carbonResidual,
    ])
  }
  const quote = (cell: number | string) => typeof cell === 'number'
    ? String(Number(cell.toPrecision(13)))
    : '"' + cell.replaceAll('"', '""') + '"'
  return '\uFEFF' + rows.map((row) => row.map(quote).join(',')).join('\r\n') + '\r\n'
}
