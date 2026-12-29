import { crystalRows, loadCrystalModels } from './crystal-evidence/crystalEvidenceModel'
import { loadModel, measureMolecularAngle, measureMolecularRange, molecules } from './molecular-shapes/molecularShapesModel'
import { carbonateDefaultInput } from './chemistry/carbonate'
import { carbonateCurves } from './chemistry/carbonateCurves'
import { carbonateOpenControls, carbonatePressureLogAxis, compareCarbonateBoundaries, defaultCarbonateOpenSettings } from './carbonate-open-system/carbonateOpenSystemModel'
import { hydrolysisPoint } from './hydrolysis/hydrolysisModel'
import { initialSelectiveLesson } from './selective/selectiveCheckpoint'
import { presets, selectiveSweep } from './selective/selectiveModel'
import { silverExchangeSeries } from './silver-exchange/silverExchangeModel'
import { defaultSilverInputs, ligandControls, ligandScans, silverCompetitionSeries } from './silver-complexation/silverComplexationModel'
import { createBariumScan, defaultBariumInputs } from './barium-sulfate/bariumSulfateModel'
import { gasCompetitionBoundary, gasCompetitionControls, defaultGasCompetition } from './gas-competition/gasCompetitionModel'
import { makeCompetitionPlot } from './gas-competition/gasCompetitionPlot'
import { sulfurCatalysisLimits, planSulfurCatalysis } from './sulfur-catalysis/sulfurCatalysisModel'
import { defaultFormationEnthalpySelection, formationEnthalpyAtExtent, maxFormationEnthalpyExtent, readFormationEnthalpy } from './formation-enthalpy/formationEnthalpyModel'
import { defaultHypochlorousAcidSettings, hypochlorousAt, hypochlorousSamples } from './hypochlorous-acid/hypochlorousAcidModel'
import { iceBrineAtTemperature } from '../simulation/ice-brine-phase/iceBrinePhaseModel'
import { defaultSulfurDistributionSettings, sulfurPartitionAt, sulfurPartitionPH, sulfurPartitionPHAt } from './sulfur-distribution/sulfurDistributionModel'
import { defaultSulfurAqueousSettings, sulfurDistributionAt, sulfurOxidationAt, sulfurPhSamples } from './sulfur-aqueous/sulfurAqueousModel'
import { indicatorAssumptions, indicatorSource, indicatorControls, defaultIndicatorErrorSettings, equivalentVolume, indicators, indicatorBounds, indicatorTitrationPoint } from './indicator-error/indicatorModel'
import { ironBounds, createIronHydroxideModel, defaultIronInputs } from './iron-hydroxide/ironHydroxideModel'
import { ironCycleBoundary, ironCycleControls, defaultIronCycle, prepareIronCycle } from './iron-redox-cycle/ironRedoxCycleModel'
import { corrosionControls, corrosionPoint, defaultCorrosionSettings } from './iron-corrosion/ironCorrosionModel'
import { amphotericPoint, defaultAmphoteric } from './aluminum-amphoteric/amphotericModel'
import { bridgeEquation, initialRedoxBridge, planRedoxBridge } from './redox-bridge/redoxBridgeModel'
import { createPermanganateModel, defaultPermanganateInputs } from './permanganate/permanganateModel'
import { defaultHydration, hydrateState } from './nacl-hydration/naclHydrationModel'
import { electrolysisPoint, modelMaximumElectronMmol } from './water-electrolysis/waterElectrolysisModel'
import { platingSources, platingBoundary, platingControls, defaultPlatingSettings, prepareElectroplating } from './electroplating-lab/electroplatingModel'
import { copperControls, defaultCopperInputs, makeCopperRefiningModel } from './copper-refining/copperRefiningModel'
import { copperNitrateControls, compareCopperNitrate, defaultCopperNitrate } from './copper-nitrate/copperNitrateModel'
import { peroxideControls, defaultPeroxide, planPeroxide } from './sodium-peroxide/peroxideModel'
import { thermogravimetryBounds, createThermogravimetryModel, thermogravimetryDefaults } from './thermogravimetry/thermogravimetryModel'
import { calciteDigitizationBoundary, calciteEvidenceSource, calciteEvidencePoints } from './thermogravimetry-evidence/calciteEvidence'
import { initialCrystallization, interpolationNodes } from './crystallization/crystallization'
import { crystallizationFields, comparePaths } from './crystallization/crystalCharts'
import { initialCrystallizationLesson } from './crystallization/crystallizationCheckpoint'
import { extractionControls, defaultExtraction, extractionPoint, planExtraction } from './liquid-extraction/extractionModel'
import { flowControls, defaultFlowSettings, prepareIndustrialFlow } from './industrial-material-flow/industrialMaterialFlowModel'
import { conversionSource, conversionPoint, conversionTimeLimit, defaultConversion } from './actual-conversion/conversionModel'
import { atomLedger, pathways } from './organic-pathways/organicPathwayModel'
import { esterControls, compareEsterEquilibrium, defaultEsterInput } from './ester-equilibrium/esterEquilibriumModel'
import { oxidationControls, defaultOxidation, planOxidation } from './ethanol-oxidation/ethanolOxidationModel'
import { completedUnits, condensationState, defaultPolymerInput, vinylState } from './polymer-model/polymerModel'
import { exampleReadingCase, readingPlan } from './unknown-reaction/unknownReactionModel'
import { routeLedger, routePlan } from './organic-route/organicRouteModel'
import { defaultStructurePropertySettings, projectVector, vectorConstruction } from './structure-property/structurePropertyModel'
import { z } from 'zod'
import { checkpointSchemas, type SavableExperiment } from './experimentCheckpoint'
import { nearestSample, temperatureAt, bridgeStage } from './experimentPositions'
import type { NativeExperimentAdapter, AgentParameterField } from './agent-capabilities'

function at<T>(samples: readonly T[], progress: number): T {
  return samples[Math.round(progress * (samples.length - 1))]!
}
const grid = (t: number, steps: number) => Math.round(t * steps) / steps

type Control = { label?: string; title?: string; unit?: string; min?: number; max?: number; step?: number }
const controls: Partial<Record<SavableExperiment, Record<string, Control>>> = {
  carbonateOpenSystem: carbonateOpenControls,
  ironHydroxide: ironBounds,
  ironRedoxCycle: ironCycleControls,
  ironCorrosion: corrosionControls,
  gasCompetition: gasCompetitionControls,
  silverComplexation: ligandControls,
  electroplatingLab: platingControls,
  copperRefining: copperControls,
  copperNitrate: copperNitrateControls,
  sodiumPeroxide: peroxideControls,
  thermogravimetry: thermogravimetryBounds,
  extraction: extractionControls,
  industrialMaterialFlow: flowControls,
  esterEquilibrium: esterControls,
  ethanolOxidation: oxidationControls,
  sulfurCatalysis: sulfurCatalysisLimits,
  crystallization: Object.fromEntries(crystallizationFields.map(f => [f.id, f])),
  indicatorError: Object.fromEntries(indicatorControls.map(f => [f.key, f])),
  carbonate: { initial: { unit: 'mmol/L', step: 1 }, pressure: { unit: 'µbar', step: 10 } },
  selective: { chloride: { min: 0, max: .01, unit: 'mol/L' }, iodide: { min: 0, max: .01, unit: 'mol/L' } },
  silverExchange: { initialMillimolar: { unit: 'mmol/L', step: .1 }, endIodideEquivalents: { step: .1 } },
  bariumSulfate: { barium: { unit: 'µmol/L', step: 1 }, sulfate: { unit: 'µmol/L', step: 1 } },
  naclHydration: { saltG: { unit: 'g', step: .5 }, waterG: { unit: 'g', step: 1 } },
  permanganate: { permanganate: { step: .1 }, ferrous: { step: .25 }, proton: { step: .5 } },
  amphoteric: { firstEquivalents: { step: .25 }, oppositeEquivalents: { step: .25 } },
}
const boundaries: Partial<Record<SavableExperiment, string>> = {
  thermogravimetryEvidence: calciteDigitizationBoundary, indicatorError: indicatorAssumptions,
  electroplatingLab: platingBoundary, ironRedoxCycle: ironCycleBoundary, gasCompetition: gasCompetitionBoundary,
}
const references: Partial<Record<SavableExperiment, readonly {title: string; url?: string; locator?: string}[]>> = {
  thermogravimetryEvidence: [calciteEvidenceSource], conversionEvidence: [conversionSource],
  indicatorError: [indicatorSource], electroplatingLab: platingSources,
}

type Input<K extends SavableExperiment> = z.output<(typeof checkpointSchemas)[K]>
function model<K extends SavableExperiment>(modelId: K, defaults: Input<K>, method: string, notes: string,
  compute: (parameters: Input<K>, progress: number, signal: AbortSignal) => unknown): NativeExperimentAdapter {
  const schema = checkpointSchemas[modelId]
  const fields: AgentParameterField[] = Object.entries(schema.shape).map(([id, field]) => {
    const spec = z.toJSONSchema(field as z.ZodType, { unrepresentable: 'any' })
    const options = spec.enum ?? (spec.const !== undefined ? [spec.const] : spec.anyOf?.map(option => option.const))
    const initial = (defaults as Record<string, string | number | boolean>)[id]
    const control = controls[modelId]?.[id]
    const unit = control?.unit || (['ironRedoxCycle', 'permanganate', 'copperNitrate', 'ethanolOxidation'].includes(modelId) && typeof initial === 'number' ? 'mmol' : undefined)
    return { id, label: control?.label ?? control?.title ?? id, ...(unit ? { unit } : {}), ...(initial === undefined ? {} : { defaultValue: initial }),
      ...(typeof spec.minimum === 'number' ? { min: spec.minimum } : {}),
      ...(typeof spec.maximum === 'number' ? { max: spec.maximum } : {}),
      ...(spec.type === 'integer' ? { step: 1 } : {}),
      ...(control?.min !== undefined ? { min: control.min } : {}),
      ...(control?.max !== undefined ? { max: control.max } : {}),
      ...(control?.step !== undefined ? { step: control.step } : {}),
      ...(options?.length && options.every(v => typeof v === 'string' || typeof v === 'number') ? { options } : {}) }
  })
  return { modelId, fields, async sample(parameters, t, signal) {
    const raw = await compute(parameters as Input<K>, t, signal)
    // Map ledgers would silently disappear in JSON. Reject non-finite readings before transport.
    const value: unknown = JSON.parse(JSON.stringify(raw, (_, v: unknown) => {
      if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('本机样点无有限读数。')
      if (v instanceof Map) return Object.fromEntries(v)
      if (typeof v === 'function' || v instanceof Set) throw new Error('实验返回了无法记录的状态。')
      return v
    }))
    if (value == null) throw new Error('本机模型没有返回对应样点。')
    return { values: typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : { point: value }, progressLabel: notes, method,
      assumptions: (boundaries[modelId] ?? notes) + '。原生教学模型或资料读数，进度不代表实测时间。',
      sources: references[modelId] ?? [{ title: modelId + ' · 原生实验', locator: method }] }
  } }
}

export const nativeSamples = [
  model('molecularShapes', { active: 'ch4', left: -1, right: -1 }, 'measureMolecularRange', '内置 XYZ 坐标键角，-1 表示未选择，配体编号从 1 开始',
    async (p, _t, signal) => {
      const loaded = await loadModel(p.active, signal)
      if ('error' in loaded) throw new Error(loaded.error)
      const selected = measureMolecularAngle(loaded.model, [p.left, p.right])
      const range = measureMolecularRange(loaded.model)
      if (!range || (p.right !== -1 && selected === undefined)) throw new Error('本地结构未能产生有效角度。')
      return { source: molecules[p.active].xyzPath, rangeDegrees: range, selectedDegrees: selected ?? null }
    }),
  model('crystalEvidence', { material: 'diamond', shell: 1, revealed: false }, 'crystalRows', '内置晶胞壳层距离与第一壳键角，单位按晶胞标明',
    async p => {
      const rows = crystalRows(await loadCrystalModels(), [p.material], p.shell)
      return { rows: rows.map(({ model, center, neighbors, angles, count, shown, weighted }) => ({
        id: model.id, center: center.id, unit: model.cell.unit, distances: neighbors.map(n => n.distance),
        firstShellAnglesDegrees: angles, count, shown, weighted,
      })) }
    }),
  model('carbonate', { boundary: carbonateDefaultInput.boundary, initial: carbonateDefaultInput.initialMmolPerL, pressure: carbonateDefaultInput.co2Microbar, view: 'species' }, 'carbonateCurves', '强酸当量扫描，初始 mmol/L，CO₂ 分压 µbar',
    (p, t) => at(carbonateCurves({ boundary: p.boundary, initialMmolPerL: p.initial, co2Microbar: p.pressure }).samples, t)),
  model('carbonateOpenSystem', defaultCarbonateOpenSettings, 'compareCarbonateBoundaries', '开放气库分压扫描',
    (p, t) => compareCarbonateBoundaries(p).openAt(at(carbonatePressureLogAxis, t))),
  model('hydrolysis', { prediction: 'unset' }, 'hydrolysisPoint', '盐水解模型',
    (_p, t) => hydrolysisPoint(t)),
  model('selective', { ...presets[0].parameters, presetId: presets[0].id, chart: 'fraction', ...initialSelectiveLesson }, 'selectiveSweep', '卤离子 mol/L，修改配方请指定 custom，探索模式',
    (p, t) => selectiveSweep(p).sample(t).state),
  model('silverExchange', { initialMillimolar: 1, endIodideEquivalents: 1.5 }, 'silverExchangeSeries', '银盐固相转化，浓度 mmol/L',
    (p, t) => at(silverExchangeSeries(p.initialMillimolar, p.endIodideEquivalents).samples, t)),
  model('silverComplexation', { ...defaultSilverInputs, scan: 'chloride' }, 'silverCompetitionSeries', '氯和氨的浓度扫描',
    (p, t) => {
      const { scan, ...input } = p
      const { samples, positions } = silverCompetitionSeries(input, scan)
      const index = nearestSample(positions, t * ligandControls[ligandScans[scan].key].max)
      return { concentrationMmolL: positions[index], point: samples[index] }
    }),
  model('bariumSulfate', { ...defaultBariumInputs, mode: 'mixing', view: 'material' }, 'createBariumScan', 'BaSO₄ 平衡扫描',
    (p, t) => createBariumScan({ barium: p.barium, sulfate: p.sulfate }, p.mode)(grid(t, 500))),
  model('gasCompetition', { ...defaultGasCompetition, scan: 'hydrogen' }, 'makeCompetitionPlot', '理想气相竞争与单反应对照',
    (p, t) => {
      const { scan, ...input } = p
      const { samples, positions } = makeCompetitionPlot(scan, input)
      return { position: at(positions, t), point: at(samples, t) }
    }),
  model('sulfurCatalysis', { temperature: 750, dioxide: 24, oxygen: 12, multiplier: 4, revealed: false }, 'planSulfurCatalysis', '原生催化教学路径，温度 K',
    (p, t) => {
      const plan = planSulfurCatalysis(p)
      return { ordinary: plan.pointAt(t * 12, false), catalyzed: plan.pointAt(t * 12, true) }
    }),
  model('formationEnthalpy', defaultFormationEnthalpySelection('barium-sulfate'), 'formationEnthalpyAtExtent', '标准生成焓资料计算，反应进度 mol',
    (p, t) => formationEnthalpyAtExtent(readFormationEnthalpy(p), t * maxFormationEnthalpyExtent)),
  model('hypochlorousAcid', defaultHypochlorousAcidSettings, 'hypochlorousAt', '次氯酸形态随指定 pH 的分布',
    (_p, t) => hypochlorousAt(at(hypochlorousSamples, t))),
  model('iceBrineCooling', { primary: 5, comparison: 15 }, 'temperatureAt', '两份盐水质量分数 %，温度 °C',
    (p, t) => {
      const temperatureC = temperatureAt(Math.round(t * 80))
      return { temperatureC, primary: iceBrineAtTemperature(p.primary, temperatureC), comparison: iceBrineAtTemperature(p.comparison, temperatureC) }
    }),
  model('sulfurDistribution', defaultSulfurDistributionSettings, 'sulfurPartitionAt', '封闭气液分配',
    (p, t) => sulfurPartitionAt(sulfurPartitionPHAt(Math.round(t * sulfurPartitionPH.steps)), p.gasRatio)),
  model('sulfurAqueous', defaultSulfurAqueousSettings, 'sulfurDistributionAt', '形态分配或形式电子计量',
    (p, t) => p.mode === 'distribution' ? sulfurDistributionAt(at(sulfurPhSamples, t)) : sulfurOxidationAt(p.sulfur, p.slots, Math.round(t * p.sulfur))),
  model('indicatorError', defaultIndicatorErrorSettings, 'equivalentVolume', '滴定曲线与指示剂变色区间',
    (p, t) => {
      const volumeMl = 2 * t * equivalentVolume(p)
      return { volumeMl, point: indicatorTitrationPoint(p, volumeMl), bounds: indicatorBounds(p, indicators.find(item => item.id === p.indicator)!) }
    }),
  model('ironHydroxide', defaultIronInputs, 'createIronHydroxideModel', '亚铁氧化计量',
    (p, t) => createIronHydroxideModel(p).at(grid(t, 450))),
  model('ironRedoxCycle', defaultIronCycle, 'prepareIronCycle', '分阶段铁价态与原子账',
    (p, t) => prepareIronCycle(p).sample(t)),
  model('ironCorrosion', { ...defaultCorrosionSettings, showAnswer: false }, 'corrosionPoint', '保护与暴露对照',
    (p, t) => corrosionPoint(p, t)),
  model('amphoteric', defaultAmphoteric, 'amphotericPoint', '两性分段计量',
    (p, t) => amphotericPoint(p, t)),
  model('redoxBridge', initialRedoxBridge, 'planRedoxBridge', '原生例题电子计量与双线桥，非自由半式模式',
    (p, t) => {
      const plan = planRedoxBridge(p)
      return { stage: bridgeStage(t), donated: plan.donated, accepted: plan.accepted, residual: plan.residual, net: plan.net ? bridgeEquation(plan.net) : null }
    }),
  model('permanganate', { ...defaultPermanganateInputs, kind: 'reactants' }, 'createPermanganateModel', '酸性氧化还原计量',
    (p, t) => createPermanganateModel({ permanganate: p.permanganate, ferrous: p.ferrous, proton: p.proton }).at(grid(t, 450))),
  model('naclHydration', { ...defaultHydration, showWaters: true }, 'hydrateState', '盐和水质量 g，水合为示意',
    (p, t) => {
      const { ions, ...balances } = hydrateState(p, t)
      return { ...balances, depictedIonCount: ions.length, hydrationShown: p.showWaters }
    }),
  model('waterElectrolysis', {}, 'electrolysisPoint', '按电子 mmol 计量',
    (_p, t) => electrolysisPoint(t * modelMaximumElectronMmol)),
  model('electroplatingLab', defaultPlatingSettings, 'prepareElectroplating', '电镀计量',
    (p, t) => prepareElectroplating(p).sample(t)),
  model('copperRefining', { ...defaultCopperInputs, showAnswer: false }, 'makeCopperRefiningModel', '电解精炼库存与电子账',
    (p, t) => makeCopperRefiningModel(p).at(t)),
  model('copperNitrate', { ...defaultCopperNitrate, revealed: false }, 'compareCopperNitrate', '不同计量前提下的并列结果',
    (p, t) => ({ branches: compareCopperNitrate(p).map(branch => ({ product: branch.product, point: branch.at(t) })) })),
  model('sodiumPeroxide', defaultPeroxide, 'planPeroxide', '过氧化物计量',
    (p, t) => planPeroxide(p).at(t)),
  model('thermogravimetry', thermogravimetryDefaults, 'createThermogravimetryModel', '样品 mg，惰性组分 %',
    (p, t) => createThermogravimetryModel(p).at(grid(t, 500))),
  model('thermogravimetryEvidence', { sample: 'kemp-calcite-2022' }, 'calciteEvidencePoints', '原生文献热重曲线数字化样点，非新测量',
    (_p, t) => at(calciteEvidencePoints, t)),
  model('crystallization', { ...initialCrystallization, ...initialCrystallizationLesson, mode: 'comparison', measurementIndex: 0 }, 'comparePaths', '结晶路径计算或资料节点',
    (p, t) => p.mode === 'comparison' ? at(comparePaths(p).samples, t) : interpolationNodes[p.measurementIndex]!),
  model('extraction', defaultExtraction, 'extractionPoint', '萃取与反萃路径',
    (p, t) => extractionPoint(planExtraction(p), t)),
  model('industrialMaterialFlow', defaultFlowSettings, 'prepareIndustrialFlow', '元素物料流',
    (p, t) => prepareIndustrialFlow(p).sample(t)),
  model('conversionEvidence', defaultConversion, 'conversionPoint', '内置数据集，时间 min',
    (p, t) => conversionPoint(p.dataset, Math.round(t * conversionTimeLimit(p.dataset) * 100) / 100)),
  model('organicPathways', { selectedAtom: 'C2', prediction: 'none', revealed: false }, 'atomLedger', '原子映射端点及示意位置，非中间体',
    (p, t) => ({ position: t, substitution: atomLedger(pathways.substitution, p.selectedAtom), elimination: atomLedger(pathways.elimination, p.selectedAtom) })),
  model('esterEquilibrium', { ...defaultEsterInput, variable: 'ethanol', revealed: false }, 'compareEsterEquilibrium', '静态混合前后平衡，增量由 increase 指定',
    (p) => compareEsterEquilibrium(p, p.variable)),
  model('ethanolOxidation', { ...defaultOxidation, route: 'acid', selectedCarbon: 'C2', prediction: 'none', revealed: false }, 'planOxidation', '乙醇氧化计量路径',
    (p, t) => planOxidation(p, p.route).at(t)),
  model('polymerModel', { ...defaultPolymerInput, prediction: 'none', revealed: false }, 'condensationState', '聚合单元与缩合步数示意',
    (p, t) => {
      const limit = condensationState(p.condensate, p.condensationCount, 1).stepLimit
      return { addition: vinylState(p.vinyl, p.vinylCount, completedUnits(t, p.vinylCount) / p.vinylCount),
        condensation: condensationState(p.condensate, p.condensationCount, completedUnits(t, limit) / limit) }
    }),
  model('unknownReaction', {}, 'readingPlan', '仅内置读图例题，用户自定义题目需使用原生编辑器',
    (_p, t) => readingPlan(exampleReadingCase).pointAt(t)),
  model('organicRoute', { route: 'acetoacetate', feed: 4, supplement: 3, stages: 0, selectedNext: true }, 'routePlan', '选定路线下一步的计量预览',
    (p, t) => {
      const plan = routePlan(p)
      const next = p.selectedNext && plan.current ? plan.inspect(plan.current) : undefined
      const stock = next?.model.maxExtent ? next.sample(t) : plan.stock
      return { stock, ledger: routeLedger(plan.species, plan.initial, stock), next: plan.current ?? null }
    }),
  model('structureProperty', defaultStructurePropertySettings, 'vectorConstruction', '原生矢量构造，非量子计算',
    (p, t) => {
      const construction = vectorConstruction(p.molecule, t)
      return { ...construction, projection: projectVector(construction.total, p.yaw) }
    }),
]
