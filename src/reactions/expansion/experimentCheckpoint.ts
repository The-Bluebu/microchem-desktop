import { z } from 'zod'
import type { SceneExperimentClip } from '../../scene/core'
import { conversionCheckpointSchema } from './actual-conversion/conversionModel'
import { fractions, totalOptions, volumeRatios } from './ammonia-buffer/ammoniaModel'
import { carbonateOpenSystemCheckpointSchema } from './carbonate-open-system/carbonateOpenSystemModel'
import { copperControls } from './copper-refining/copperRefiningModel'
import { copperNitrateControls } from './copper-nitrate/copperNitrateModel'
import { crystalEvidenceCheckpoint } from './crystal-evidence/crystalEvidenceModel'
import { crystallizationCheckpointSchema } from './crystallization/crystallizationCheckpoint'
import { daniellControls } from './daniell-cell/daniellCellModel'
import { electroplatingCheckpointSchema } from './electroplating-lab/electroplatingModel'
import { esterControls } from './ester-equilibrium/esterEquilibriumModel'
import { oxidationControls, oxidationPredictions, oxidationRoutes, trackedCarbons } from './ethanol-oxidation/ethanolOxidationModel'
import { formationEnthalpyCheckpointSchema } from './formation-enthalpy/formationEnthalpyModel'
import { fuelCellControls } from './fuel-cell/fuelCellModel'
import { gasCompetitionControls } from './gas-competition/gasCompetitionModel'
import { hypochlorousAcidCheckpointSchema } from './hypochlorous-acid/hypochlorousAcidModel'
import { corrosionControls, corrosionStrategies } from './iron-corrosion/ironCorrosionModel'
import { ironRedoxCycleCheckpoint } from './iron-redox-cycle/ironRedoxCycleModel'
import { indicatorErrorCheckpointSchema } from './indicator-error/indicatorModel'
import { industrialFlowCheckpointSchema } from './industrial-material-flow/industrialMaterialFlowModel'
import { extractionControls } from './liquid-extraction/extractionModel'
import { dimerControls, dimerPredictions } from './nitrogen-dimer/nitrogenDimerModel'
import { organicRouteOptions, routeAmountLimits } from './organic-route/organicRouteModel'
import { phosphateControls } from './phosphate-equilibrium/phosphateModel'
import { condensationOptions, polymerLimits, vinylOptions } from './polymer-model/polymerModel'
import { redoxBridgeCheckpointSchema } from './redox-bridge/redoxBridgeModel'
import { selectiveCheckpointSchema } from './selective/selectiveCheckpoint'
import { ligandControls } from './silver-complexation/silverComplexationModel'
import { peroxideControls } from './sodium-peroxide/peroxideModel'
import { structurePropertyCheckpointSchema } from './structure-property/structurePropertyModel'
import { iceBrineCoolingCheckpointSchema } from './ice-brine-cooling/iceBrineCheckpoint'
import { sulfurDistributionCheckpointSchema } from './sulfur-distribution/sulfurDistributionModel'
import { sulfurAqueousCheckpointSchema } from './sulfur-aqueous/sulfurAqueousModel'
import { sulfurCatalysisLimits } from './sulfur-catalysis/sulfurCatalysisModel'
import { calciteEvidenceCheckpoint } from './thermogravimetry-evidence/calciteEvidence'

function bounded({ min, max }: { min: number; max: number }) {
  return z.number().finite().min(min).max(max)
}

function range6(min:number,max:number,step:number){
  return z.number().finite().min(min).max(max).refine(x=>Math.abs((x-min)/step-Math.round((x-min)/step))<1e-7)
}
export const checkpointSchemas = {
  carbonate:z.strictObject({boundary:z.enum(['retained','external']),initial:range6(1,20,1),pressure:range6(10,20000,10),view:z.enum(['species','pH'])}),
  limewater:z.strictObject({calciumMmolPerL:range6(.5,4,.1),alkalinityOffsetMmolPerL:range6(-1,1,.1),carbonMaximumMmolPerL:range6(1,26,1),plotMode:z.enum(['calciums','ph'])}),
  silverExchange:z.strictObject({initialMillimolar:range6(.1,3,.1),endIodideEquivalents:range6(.1,2,.1)}),
  bariumSulfate:z.strictObject({barium:range6(0,100,1),sulfate:range6(0,100,1),mode:z.enum(['mixing','dilution']),view:z.enum(['material','saturation'])}),
  kinetics:z.strictObject({t1:range6(260,350,1),t2:range6(260,350,1),c1:range6(0,1,.01),c2:range6(0,1,.01),horizon:z.literal([15,30,60,120]),variable:z.enum(['concentration','rate'])}),
  ironHydroxide:z.strictObject({ferrousMmol:range6(0,8,.25),oxygenMmol:range6(0,3,.05)}),
  amphoteric:z.strictObject({aluminumMmol:z.literal([.5,1,2,4,8]),first:z.enum(['acid','base']),firstEquivalents:range6(.25,6,.25),oppositeEquivalents:range6(0,10,.25)}),
  permanganate:z.strictObject({permanganate:range6(0,4,.1),ferrous:range6(0,20,.25),proton:range6(0,36,.5),kind:z.enum(['reactants','products'])}),
  naclHydration:z.strictObject({saltG:range6(0,30,.5),waterG:range6(10,100,1),layers:z.literal([1,2,3]),showWaters:z.boolean()}),
  molecularShapes:z.strictObject({active:z.enum(['ch4','nh3','h2o']),left:z.number().int().min(-1).max(4),right:z.number().int().min(-1).max(4)}).refine(s=>[s.left,s.right].every(n=>n===-1||n>=1&&n<=({ch4:4,nh3:3,h2o:2}[s.active]))&&(s.right===-1||s.left!==s.right&&s.left!==-1)),
  unknownReaction:z.strictObject({}),
  waterElectrolysis:z.strictObject({}),
  thermogravimetry:z.strictObject({sampleMassMg:range6(5,100,1),inertPercent:range6(0,100,1)}),
  electrolytes: z.strictObject({
    initial: z.union([z.literal(.1), z.literal(.01), z.literal(.001), z.literal(.0001)]),
    decades: z.number().int().min(1).max(6),
    mode: z.enum(['comparison', 'dilution']), plot: z.enum(['fraction', 'anion', 'pH']),
  }),
  hydrolysis: z.strictObject({ prediction: z.enum(['unset', 'closer', 'farther', 'same']) }),
  carbonateOpenSystem: carbonateOpenSystemCheckpointSchema,
  sulfurAqueous: sulfurAqueousCheckpointSchema,
  sulfurDistribution: sulfurDistributionCheckpointSchema,
  iceBrineCooling: iceBrineCoolingCheckpointSchema,
  hypochlorousAcid: hypochlorousAcidCheckpointSchema,
  formationEnthalpy: formationEnthalpyCheckpointSchema,
  indicatorError: indicatorErrorCheckpointSchema,
  ironRedoxCycle: ironRedoxCycleCheckpoint,
  thermogravimetryEvidence: calciteEvidenceCheckpoint,
  redoxBridge: redoxBridgeCheckpointSchema,
  conversionEvidence: conversionCheckpointSchema,
  structureProperty: structurePropertyCheckpointSchema,
  industrialMaterialFlow: industrialFlowCheckpointSchema,
  electroplatingLab: electroplatingCheckpointSchema,
  sulfurCatalysis: z.strictObject({
    temperature: bounded(sulfurCatalysisLimits.temperature), dioxide: bounded(sulfurCatalysisLimits.dioxide),
    oxygen: bounded(sulfurCatalysisLimits.oxygen), multiplier: bounded(sulfurCatalysisLimits.multiplier),
    revealed: z.boolean(),
  }),
  organicRoute: z.strictObject({
    route: z.enum(organicRouteOptions), feed: bounded(routeAmountLimits), supplement: bounded(routeAmountLimits),
    stages: z.number().int().min(0).max(3), selectedNext: z.boolean().optional(),
  }),
  crystalEvidence: crystalEvidenceCheckpoint,
  crystallization: crystallizationCheckpointSchema,
  selective: selectiveCheckpointSchema,
  ironCorrosion: z.strictObject({
    ironMmol: bounded(corrosionControls.ironMmol), oxygenMmol: bounded(corrosionControls.oxygenMmol),
    zincMmol: bounded(corrosionControls.zincMmol), protection: z.enum(corrosionStrategies),
    protectionEnabled: z.boolean(), showAnswer: z.boolean(),
  }),
  nitrogenDimer: z.strictObject({
    nitrogenMmol: bounded(dimerControls.nitrogenMmol), kelvin: bounded(dimerControls.kelvin), volume: bounded(dimerControls.volume),
    prediction: z.enum(dimerPredictions), revealed: z.boolean(),
  }),
  extraction: z.strictObject({
    amount: bounded(extractionControls.amount), water: bounded(extractionControls.water),
    organic: bounded(extractionControls.organic), wash: bounded(extractionControls.wash),
    coefficient: bounded(extractionControls.coefficient), pKa: bounded(extractionControls.pKa),
    forwardPh: bounded(extractionControls.forwardPh), backPh: bounded(extractionControls.backPh),
    portions: z.number().int().min(1).max(5),
  }),
  silverComplexation: z.strictObject({
    silverMicromolar: bounded(ligandControls.silverMicromolar),
    chlorideMillimolar: bounded(ligandControls.chlorideMillimolar),
    ammoniaMillimolar: bounded(ligandControls.ammoniaMillimolar),
    includeChlorideComplex: z.boolean(), scan: z.enum(['chloride', 'ammonia']),
  }),
  phosphate: z.strictObject({
    total: bounded(phosphateControls.total), acid: bounded(phosphateControls.acid), base: bounded(phosphateControls.base),
    mode: z.enum(['ph', 'titration']),
  }),
  ammoniaBuffer: z.strictObject({
    totalMmol: z.literal(totalOptions), initialAmmoniumFraction: z.literal(fractions),
    gasToLiquidVolume: z.literal(volumeRatios), mode: z.enum(['buffer', 'gas']),
  }),
  copperRefining: z.strictObject({
    copperAnode: bounded(copperControls.copperAnode), ironAnode: bounded(copperControls.ironAnode),
    silverAnode: bounded(copperControls.silverAnode), copperSolution: bounded(copperControls.copperSolution),
    electronBudget: bounded(copperControls.electronBudget), showAnswer: z.boolean(),
  }),
  gasCompetition: z.strictObject({
    carbon: bounded(gasCompetitionControls.carbon), hydrogen: bounded(gasCompetitionControls.hydrogen),
    volume: bounded(gasCompetitionControls.volume), logMethaneK: bounded(gasCompetitionControls.logMethaneK),
    logMonoxideK: bounded(gasCompetitionControls.logMonoxideK), scan: z.enum(['hydrogen', 'volume']),
  }),
  copperNitrate: z.strictObject({
    copper: bounded(copperNitrateControls.copper), nitrate: bounded(copperNitrateControls.nitrate),
    acid: bounded(copperNitrateControls.acid), revealed: z.boolean(),
  }),
  fuelCell: z.strictObject({
    hydrogen: bounded(fuelCellControls[0]), oxygen: bounded(fuelCellControls[1]), showLimit: z.boolean(),
  }),
  daniellCell: z.strictObject({
    zinc: bounded(daniellControls[0]), copper: bounded(daniellControls[1]), bridge: bounded(daniellControls[2]),
    circuitClosed: z.boolean(), bridgeConnected: z.boolean(), revealLimit: z.boolean(),
  }),
  organicPathways: z.strictObject({
    selectedAtom: z.enum(['C2', 'C3', 'Br', 'O', 'H31']), revealed: z.boolean(),
    prediction: z.enum(['none', 'substitution', 'elimination']),
  }),
  sodiumPeroxide: z.strictObject({
    sodium: bounded(peroxideControls.sodium), water: bounded(peroxideControls.water),
    decomposition: bounded(peroxideControls.decomposition),
  }),
  esterEquilibrium: z.strictObject({
    aceticAcid: bounded(esterControls.aceticAcid), ethanol: bounded(esterControls.ethanol),
    ester: bounded(esterControls.ester), water: bounded(esterControls.water),
    logK: bounded(esterControls.logK), increase: bounded(esterControls.increase),
    variable: z.enum(['ethanol', 'water']), revealed: z.boolean(),
  }),
  ethanolOxidation: z.strictObject({
    ethanol: bounded(oxidationControls.ethanol), oxygen: bounded(oxidationControls.oxygen),
    route: z.enum(oxidationRoutes), selectedCarbon: z.enum(trackedCarbons), prediction: z.enum(oxidationPredictions),
    revealed: z.boolean(),
  }),
  polymerModel: z.strictObject({
    vinyl: z.enum(vinylOptions), condensate: z.enum(condensationOptions),
    vinylCount: bounded(polymerLimits.vinyl).int(), condensationCount: bounded(polymerLimits.condensation).int(),
    prediction: z.enum(['none', 'equal', 'minus-one', 'twice-minus-one']), revealed: z.boolean(),
  }),
} as const

export type SavableExperiment = keyof typeof checkpointSchemas
export type ExperimentParameters = SceneExperimentClip['parameters']
export interface CheckpointProps {
  checkpoint?: SceneExperimentClip
  onSave?: (parameters: ExperimentParameters, progress: number, halfReactions?: SceneExperimentClip['halfReactions'], reading?: SceneExperimentClip['reading']) => void
}
export const experimentCheckpointRevision = 1

export function isSavableExperiment(model: string): model is SavableExperiment {
  return Object.hasOwn(checkpointSchemas, model)
}

/** Shared Agent/Workbench parameter contract. It exposes field names without guessing UI units or defaults. */
export function validateCheckpointParameters(model: string, parameters: unknown): {
  success: boolean
  data?: Record<string, unknown>
  message?: string
  fieldNames: string[]
} {
  if (!isSavableExperiment(model)) return { success: false, message: '没有对应的原生实验 checkpoint。', fieldNames: [] }
  const schema = checkpointSchemas[model]
  const result = schema.safeParse(parameters)
  return result.success
    ? { success: true, data: result.data as Record<string, unknown>, fieldNames: Object.keys(schema.shape) }
    : { success: false, message: result.error.issues[0]?.message ?? '参数未通过原生校验。', fieldNames: Object.keys(schema.shape) }
}

export function readCheckpoint<Model extends SavableExperiment>(model: Model, clip?: SceneExperimentClip) {
  if (!clip) return undefined
  if (clip.modelId !== model || clip.modelRevision !== experimentCheckpointRevision) {
    throw new Error('当前版本未提供此实验修订。工程中的实验数据已保留。')
  }
  const result = checkpointSchemas[model].safeParse(clip.parameters)
  if (!result.success) throw new Error('此实验的课件参数超出当前模型范围。原记录已保留。')
  return result.data as z.output<(typeof checkpointSchemas)[Model]>
}
