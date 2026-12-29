import { nativeSamples } from './native-samples'
import { esterControls } from './ester-equilibrium/esterEquilibriumModel'
import { inventory } from '../../native61/labs5'
import { experiments } from './registry'
import {
  type SavableExperiment, isSavableExperiment, validateCheckpointParameters,
} from './experimentCheckpoint'
import { compareElectrolytes, type DilutionParameters } from './electrolytes/electrolyteModel'
import { planDimer, type DimerInput } from './nitrogen-dimer/nitrogenDimerModel'
import { phosphateAtPh, titratePhosphate } from './phosphate-equilibrium/phosphateModel'
import { bufferPoint, doseAt, partitionPoint, targetAt } from './ammonia-buffer/ammoniaModel'
import { fuelCellPoint, type FuelCellInventory } from './fuel-cell/fuelCellModel'
import { daniellPoint, type DaniellSettings } from './daniell-cell/daniellCellModel'
import { limewaterState } from './limewater/limewaterModel'
import { solveFirstOrder } from './kinetics/kineticsModel'

export interface AgentParameterField {
  id: string
  label: string
  unit?: string
  defaultValue?: number | boolean | string
  min?: number
  max?: number
  step?: number
  options?: readonly (number | string)[]
}

export interface NativeExperimentSample {
  values: Record<string, unknown>
  checks?: Record<string, unknown>
  progressLabel: string
  method: string
  assumptions: string
  sources: readonly { title: string; url?: string; locator?: string }[]
}

export interface NativeExperimentAdapter {
  modelId: SavableExperiment
  fields: readonly AgentParameterField[]
  sample(parameters: Record<string, unknown>, progress: number, signal: AbortSignal): NativeExperimentSample | Promise<NativeExperimentSample>
}

const adapters: Partial<Record<SavableExperiment, NativeExperimentAdapter>> = {}
function register(adapter: NativeExperimentAdapter) { adapters[adapter.modelId] = adapter }

register({
  modelId: 'electrolytes',
  fields: [
    { id: 'initial', label: '起始分析浓度', unit: 'mol/L', defaultValue: .01, options: [.1, .01, .001, .0001] },
    { id: 'decades', label: '目标稀释指数', defaultValue: 4, min: 1, max: 6, step: 1 },
    { id: 'mode', label: '教学模式', defaultValue: 'dilution', options: ['comparison', 'dilution'] },
    { id: 'plot', label: '图表', defaultValue: 'pH', options: ['fraction', 'anion', 'pH'] },
  ],
  sample(parameters, progress) {
    const input = { initial: Number(parameters.initial), decades: Number(parameters.decades) } satisfies DilutionParameters
    const result = compareElectrolytes(input, progress)
    return {
      values: { analyticalConcentrationMolL: result.analytical, dilutionFactor: result.dilution,
        hclPH: result.strong.pH, aceticAcidPH: result.weak.pH, acetateConcentrationMolL: result.weak.acetate,
        acetateFraction: result.weak.fraction },
      checks: { strongChargeResidualMolL: result.strong.chargeResidual, weakChargeResidualMolL: result.weak.chargeResidual, weakMassResidualMolL: result.weak.massResidual },
      progressLabel: `${(progress * 100).toFixed(0)}% 稀释路径`, method: 'compareElectrolytes · 本机理想酸碱平衡求解',
      assumptions: '25 °C 理想稀溶液；以 c/c° 近似活度；忽略外界 CO₂、活度系数及非加和体积效应。播放进度不代表实际反应速率。',
      sources: [{ title: 'OpenStax Chemistry 2e §14.3', url: 'https://openstax.org/books/chemistry-2e/pages/14-3-relative-strengths-of-acids-and-bases', locator: 'HCl、乙酸解离与 Kₐ' }, { title: 'OpenStax Chemistry 2e §14.2', url: 'https://openstax.org/books/chemistry-2e/pages/14-2-ph-and-poh', locator: '25 °C 水离子积' }],
    }
  },
})

register({
  modelId: 'nitrogenDimer',
  fields: [
    { id: 'nitrogenMmol', label: 'NO₂ 计量总量', unit: 'mmol', defaultValue: 30, min: 5, max: 50, step: 1 },
    { id: 'kelvin', label: '扰动后温度', unit: 'K', defaultValue: 298.15, min: 285, max: 345, step: .05 },
    { id: 'volume', label: '容器体积', unit: 'L', defaultValue: 1.5, min: 1.5, max: 7, step: .1 },
    { id: 'prediction', label: '教师预测', defaultValue: 'none', options: ['none', 'forward', 'reverse', 'unchanged'] },
    { id: 'revealed', label: '揭示结论', defaultValue: false },
  ],
  sample(parameters, progress) {
    const input: DimerInput = { nitrogenMmol: Number(parameters.nitrogenMmol), kelvin: Number(parameters.kelvin), volume: Number(parameters.volume) }
    const plan = planDimer(input)
    const point = plan.pointAt(progress)
    return {
      values: { no2Mmol: point.monomerMmol, n2o4Mmol: point.dimerMmol, no2PartialPressureBar: point.monomerBar,
        n2o4PartialPressureBar: point.dimerBar, totalPressureBar: point.totalBar, reactionQuotient: point.quotient,
        equilibriumConstant: plan.equilibrium.constant, direction: plan.direction },
      checks: { nitrogenResidualMmol: point.nitrogenResidual }, progressLabel: `${(progress * 100).toFixed(0)}% 向新平衡的教学插值`,
      method: 'planDimer · 本机理想气相平衡与守恒模型',
      assumptions: 'NO₂ ⇌ N₂O₄ 的理想气相模型；平衡常数由内置热力学数据计算。插值是教学状态，不是实测速率轨迹。',
      sources: [{ title: '内置二氧化氮二聚热力学数据', locator: 'nitrogenDimerModel 使用的受控数据表' }],
    }
  },
})

register({
  modelId: 'phosphate',
  fields: [
    { id: 'total', label: '磷酸族分析浓度', unit: 'mol/L', defaultValue: .01, min: .001, max: .05, step: .001 },
    { id: 'acid', label: '磷酸体积', unit: 'mL', defaultValue: 25, min: 20, max: 50, step: 5 },
    { id: 'base', label: '强碱分析浓度', unit: 'mol/L', defaultValue: .01, min: .005, max: .05, step: .001 },
    { id: 'mode', label: '扫描方式', defaultValue: 'ph', options: ['ph', 'titration'] },
  ],
  sample(parameters, progress) {
    const mode = String(parameters.mode)
    const position = mode === 'ph' ? progress * 14 : progress * 3.6
    const result = mode === 'ph'
      ? phosphateAtPh(Number(parameters.total), position)
      : titratePhosphate(Number(parameters.total), Number(parameters.acid), Number(parameters.base), position)
    return {
      values: { pH: result.pH, speciesFractions: result.fractions, phosphateSpecies: ['H₃PO₄', 'H₂PO₄⁻', 'HPO₄²⁻', 'PO₄³⁻'],
        scanValue: position, ...(mode === 'titration' && 'baseVolume' in result ? { baseVolumeMl: result.baseVolume } : {}) },
      checks: { chargeResidualMolL: result.chargeResidual, phosphateMassResidualMolL: result.phosphateResidual },
      progressLabel: mode === 'ph' ? `设定 pH ${position.toFixed(2)}` : `${position.toFixed(3)} mol/mol 强碱当量`,
      method: 'phosphateAtPh / titratePhosphate · 本机多元酸平衡求解',
      assumptions: '25 °C 理想稀溶液，计入水自电离，省略活度校正、沉淀与络合。',
      sources: [{ title: 'OpenStax Chemistry 2e · Appendix H', url: 'https://openstax.org/books/chemistry-2e/pages/h-ionization-constants-of-weak-acids', locator: '磷酸逐级电离常数' }],
    }
  },
})

register({
  modelId: 'ammoniaBuffer',
  fields: [
    { id: 'totalMmol', label: '总氨量', unit: 'mmol', defaultValue: 5, options: [1, 5, 10] },
    { id: 'initialAmmoniumFraction', label: '初始铵根形式分数', defaultValue: .5, options: [.25, .5, .75] },
    { id: 'gasToLiquidVolume', label: '气液体积比', defaultValue: 30, options: [0, 1, 30, 100, 300] },
    { id: 'mode', label: '实验模式', defaultValue: 'buffer', options: ['buffer', 'gas'] },
  ],
  sample(parameters, progress) {
    const input = { totalMmol: Number(parameters.totalMmol), initialAmmoniumFraction: Number(parameters.initialAmmoniumFraction) }
    const mode = String(parameters.mode)
    const result = mode === 'buffer' ? bufferPoint(input, doseAt(progress))
      : partitionPoint({ totalMmol: input.totalMmol, gasToLiquidVolume: Number(parameters.gasToLiquidVolume) }, targetAt(progress))
    const record = result as unknown as Record<string, unknown>
    return {
      values: Object.fromEntries(Object.entries(record).filter(([, value]) => typeof value === 'number')),
      checks: { massResidualMmol: Number(record.massResidualMmol ?? 0), chargeResidualMmol: Number(record.chargeResidualMmol ?? 0) },
      progressLabel: mode === 'buffer' ? `净酸当量 ${((progress * 2 - 1) * .65).toFixed(3)}` : `设定 pH ${targetAt(progress).toFixed(2)}`,
      method: 'bufferPoint / partitionPoint · 本机氨水相与气液平衡模型',
      assumptions: mode === 'buffer' ? '25 °C 理想稀水相；每个样点是独立平衡，不表示实验动力学。' : '封闭总氨、理想气体和稀水相平衡；省略开放逸散、传质速率和非理想活度。',
      sources: [{ title: 'Ammonia buffer native model', locator: 'src/reactions/expansion/ammonia-buffer/ammoniaModel.ts' }],
    }
  },
})

register({
  modelId: 'fuelCell',
  fields: [
    { id: 'hydrogen', label: '虚拟 H₂ 库存', unit: 'mmol', defaultValue: 4, min: 0, max: 12, step: .5 },
    { id: 'oxygen', label: '虚拟 O₂ 库存', unit: 'mmol', defaultValue: 2, min: 0, max: 8, step: .5 },
    { id: 'showLimit', label: '显示限量物', defaultValue: false },
  ],
  sample(parameters, progress) {
    const result = fuelCellPoint({ hydrogen: Number(parameters.hydrogen), oxygen: Number(parameters.oxygen) } satisfies FuelCellInventory, progress)
    return { values: { extentMmol: result.extent, hydrogenRemainingMmol: result.hydrogenRemaining, oxygenRemainingMmol: result.oxygenRemaining,
      waterProducedMmol: result.waterProduced, circuitChargeC: result.circuitCharge, limiting: result.limiting },
      checks: result.residuals, progressLabel: `${(progress * 100).toFixed(0)}% 虚拟净计量进度`, method: 'fuelCellPoint · 本机燃料电池守恒账本',
      assumptions: '酸性质子交换膜的虚拟净计量；省略副反应、扩散、动力学、热、电压和电流。进度不代表实测电量。',
      sources: [{ title: 'U.S. Department of Energy · Fuel Cells', url: 'https://www.energy.gov/eere/fuelcells/fuel-cells', locator: '燃料电池半反应与离子/电子路径' }], }
  },
})

register({
  modelId: 'daniellCell',
  fields: [
    { id: 'zinc', label: '起始 Zn(s)', unit: 'mmol', defaultValue: 5, min: 0, max: 12, step: .25 },
    { id: 'copper', label: '起始 Cu²⁺(aq)', unit: 'mmol', defaultValue: 4, min: 0, max: 12, step: .25 },
    { id: 'bridge', label: '盐桥离子对库存', unit: 'mmol', defaultValue: 12, min: 0, max: 24, step: .5 },
    { id: 'circuitClosed', label: '外电路闭合', defaultValue: true },
    { id: 'bridgeConnected', label: '盐桥连通', defaultValue: true },
    { id: 'revealLimit', label: '显示限制条件', defaultValue: false },
  ],
  sample(parameters, progress) {
    const result = daniellPoint({ zinc: Number(parameters.zinc), copper: Number(parameters.copper), bridge: Number(parameters.bridge),
      circuitClosed: Boolean(parameters.circuitClosed), bridgeConnected: Boolean(parameters.bridgeConnected) } satisfies DaniellSettings, progress)
    return { values: { extentMmol: result.extent, zincRemainingMmol: result.zincRemaining, zincIonMmol: result.zincIons,
      copperIonRemainingMmol: result.copperIons, copperDepositedMmol: result.copperAdded, limiting: result.capacityLimits,
      circuitChargeC: result.circuitCharge, conducting: result.conducting }, checks: result.residuals,
      progressLabel: `${(progress * 100).toFixed(0)}% 虚拟净计量进度`, method: 'daniellPoint · 本机锌铜电池物料与电荷账本',
      assumptions: '固定方向理想净计量；盐桥只追踪 K⁺/NO₃⁻ 净补偿。省略真实离子扩散、活度、电势、电流与速率。',
      sources: [{ title: 'OpenStax Chemistry 2e · §17.2 Galvanic Cells', url: 'https://openstax.org/books/chemistry-2e/pages/17-2-galvanic-cells', locator: '原电池与盐桥' }], }
  },
})

register({
  modelId: 'limewater',
  fields: [
    { id: 'calciumMmolPerL', label: '起始钙浓度', unit: 'mmol/L', defaultValue: 2, min: .5, max: 4, step: .1 },
    { id: 'alkalinityOffsetMmolPerL', label: '碱度偏移', unit: 'mmol/L 电荷当量', defaultValue: 0, min: -1, max: 1, step: .1 },
    { id: 'carbonMaximumMmolPerL', label: '终点总投碳', unit: 'mmol/L', defaultValue: 12, min: 1, max: 26, step: 1 },
    { id: 'plotMode', label: '显示变量', defaultValue: 'calciums', options: ['calciums', 'ph'] },
  ],
  sample(parameters, progress) {
    const maximum = Number(parameters.carbonMaximumMmolPerL)
    const result = limewaterState({ calciumMmolPerL: Number(parameters.calciumMmolPerL), alkalinityOffsetMmolPerL: Number(parameters.alkalinityOffsetMmolPerL), carbonMaximumMmolPerL: maximum }, progress * maximum)
    return { values: { pH: result.pH, carbonMmolPerL: result.carbonMmolPerL, solidCalciteMolL: result.solid,
      aqueousCalciumMolL: result.calcium, saturationRatio: result.saturationRatio },
      checks: { carbonResidualMolL: result.carbonResidual, calciumResidualMolL: result.calciumResidual, alkalinityResidualMolL: result.alkalinityResidual },
      progressLabel: `${result.carbonMmolPerL.toFixed(3)} mmol/L 总投碳`, method: 'limewaterState · 本机碳酸盐/方解石平衡求解',
      assumptions: '25 °C 理想固定体积、单一方解石相；总无机碳为投料，碳在水相与固相守恒；以 c/c° 近似活度。',
      sources: [{ title: 'USGS Professional Paper 1273-F', url: 'https://pubs.usgs.gov/pp/1273f/report.pdf#page=27', locator: '25 °C CO₂(aq)、HCO₃⁻与方解石平衡常数' }], }
  },
})

register({
  modelId: 'kinetics',
  fields: [
    { id: 't1', label: '条件 A 温度', unit: 'K', defaultValue: 300, min: 260, max: 350, step: 1 },
    { id: 'c1', label: '条件 A 初始浓度', unit: 'mol/L', defaultValue: .4, min: 0, max: 1, step: .01 },
    { id: 't2', label: '条件 B 温度', unit: 'K', defaultValue: 315, min: 260, max: 350, step: 1 },
    { id: 'c2', label: '条件 B 初始浓度', unit: 'mol/L', defaultValue: .4, min: 0, max: 1, step: .01 },
    { id: 'horizon', label: '观察时长', unit: 's', defaultValue: 60, options: [15, 30, 60, 120] },
    { id: 'variable', label: '曲线变量', defaultValue: 'rate', options: ['concentration', 'rate'] },
  ],
  sample(parameters, progress) {
    const seconds = progress * Number(parameters.horizon)
    const a = solveFirstOrder({ temperatureK: Number(parameters.t1), concentrationMolL: Number(parameters.c1) }).at(seconds)
    const b = solveFirstOrder({ temperatureK: Number(parameters.t2), concentrationMolL: Number(parameters.c2) }).at(seconds)
    return { values: { seconds, conditionA: a, conditionB: b }, checks: { conditionAMassBalanceResidualMol: a.massBalanceResidualMol, conditionBMassBalanceResidualMol: b.massBalanceResidualMol },
      progressLabel: `${seconds.toFixed(2)} s 原生一阶动力学模型状态`, method: 'solveFirstOrder · 本机 Arrhenius 与一阶积分速率模型',
      assumptions: '内置参考速率常数及活化能的教学模型；对数时间曲线与模型时间不同于真实课堂实验观测。',
      sources: [{ title: 'OpenStax Chemistry 2e · 12.3–12.5', url: 'https://openstax.org/books/chemistry-2e/pages/12-3-rate-laws', locator: '速率律、积分速率与碰撞理论教学模型' }], }
  },
})

nativeSamples.forEach(register)

export const nativeExperimentAdapters: Readonly<Partial<Record<SavableExperiment, NativeExperimentAdapter>>> = adapters
export const nativeExperimentRunIds = Object.keys(adapters) as SavableExperiment[]

const staticModels = new Set(['molecularShapes', 'crystalEvidence', 'esterEquilibrium'])
const noClock = new Set([...staticModels, 'thermogravimetryEvidence', 'formationEnthalpy', 'hypochlorousAcid'])
export const hasExperimentClock = (id: string) => isSavableExperiment(id) && !noClock.has(id)
export const hasExperimentPosition = (id: string) => isSavableExperiment(id) && !staticModels.has(id)

export function experimentCapabilityList() {
  return inventory.map(({ id, mode }) => {
    const adapter = adapters[id as SavableExperiment]
    return {
      id, title: experiments[id as keyof typeof experiments]?.title ?? id, mode,
      discoverable: true, nativeWorkbenchOpen: true, checkpointSchema: isSavableExperiment(id),
      agentParameterMetadata: adapter ? 'checkpoint_with_defaults_and_available_constraints' : 'checkpoint_only',
      agentRun: Boolean(adapter), agentStepSeekReset: hasExperimentPosition(id), agentPauseResume: hasExperimentClock(id),
      nativeResultRead: Boolean(adapter), snapshotSaveRestore: isSavableExperiment(id),
      manualOperationRequired: !adapter,
    }
  })
}

export function getNativeExperimentAdapter(modelId: string) {
  return isSavableExperiment(modelId) ? adapters[modelId] : undefined
}

export function inspectNativeExperiment(modelId: string) {
  if (!isSavableExperiment(modelId)) return undefined
  const adapter = adapters[modelId]
  const validation = validateCheckpointParameters(modelId, {})
  return {
    ...experimentCapabilityList().find(item => item.id === modelId)!,
    ...(adapter ? { fields: adapter.fields } : {}),
    checkpointParameterFields: validation.fieldNames,
    limitations: [
      hasExperimentClock(modelId) ? '仅能控制已挂载且允许播放的原生时间轴。进度不是实验实测时间。' :
        hasExperimentPosition(modelId) ? '仅支持离散取样，无连续播放。' : '静态模型，调整参数后重算，不提供播放或步进。',
      '参数缺省使用原生预设。只报告已声明的单位和范围，组合条件由原生校验决定。',
      ...(modelId === 'unknownReaction' ? ['仅内置读图例题。'] : []),
      ...(modelId === 'redoxBridge' ? ['仅内置双线桥例题，自由半式需手动。'] : []),
    ],
  }
}

export async function runNativeExperiment(modelId: string, parameters: Record<string, unknown>, progress: number, signal = new AbortController().signal) {
  const adapter = getNativeExperimentAdapter(modelId)
  if (!adapter) throw new Error(`实验“${modelId}”尚无 Agent 可调用的原生计算适配器；没有运行模拟。`)
  if (!Number.isFinite(progress) || progress < 0 || progress > 1) throw new RangeError('实验模型进度必须在 0–1 之间。')
  const defaults = Object.fromEntries(adapter.fields.filter(field => field.defaultValue !== undefined).map(field => [field.id, field.defaultValue]))
  const validated = validateCheckpointParameters(modelId, { ...defaults, ...parameters })
  if (!validated.success || !validated.data) throw new Error(`实验参数未通过原生 checkpoint 校验：${validated.message ?? '无效参数'}`)
  if (!hasExperimentPosition(modelId)) progress = modelId === 'esterEquilibrium'
    ? Number(validated.data.increase) / esterControls.increase.max : 0
  if (validated.data.lessonStage === 'predict' && progress !== 0) throw new Error('请先完成预测，或切换到探索模式。')
  signal.throwIfAborted()
  const sample = await adapter.sample(validated.data, progress, signal)
  signal.throwIfAborted()
  const assertFiniteJson = (value: unknown, path = 'result'): void => {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`本机模型在 ${path} 返回非有限数值；结果未提交。`)
    if (Array.isArray(value)) value.forEach((item, index) => assertFiniteJson(item, `${path}[${index}]`))
    else if (value && typeof value === 'object') Object.entries(value).forEach(([key, item]) => assertFiniteJson(item, `${path}.${key}`))
  }
  assertFiniteJson(sample)
  return { parameters: validated.data, progress, sample }
}
