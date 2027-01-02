import {revise,replay,report as labReport} from '../../reactions/charts/lab'
import {quantum,seed,compute,receipt,summary as qSummary} from '../../reactions/charts/quantum'
import {fresh,report as spectralReport,teacherRows,teacherUnknown,spectral} from '../../reactions/charts/spectra'
import {organic,startOrg,inferOrganic,orgSummary} from '../../reactions/charts/organic'
import {orbital,initialOrb,describe,geometry,names} from '../../reactions/charts/orbital'
import {equilibrium,equilibriumReport} from '../../reactions/charts/solution'
import {base as rateDefaults,units as rateUnits} from '../../reactions/charts/rates'
import {series,candidates} from '../../reactions/charts/linked'
import {chartRequest,readSpec,makePlot,expressionReport} from '../../reactions/charts/plots'
import { story, hasIndicatorReference } from '../../reactions/simulation/story'
import { isLessonStep } from '../lessons/catalog'
import { lessonTools, executeLesson } from '../lessons/tools'
import { publicName } from './public-names'
import { chemicalEntities } from '../../data/entities'
import { graphFromMolfile } from '../../student/graph'
import { experimentOrigin } from '../../reactions/expansion/experimentOrigin'
import { experimentBinding, experimentTimelineId } from '../../reactions/expansion/experimentRuntime'
import { exampleReadingCase, readCase } from '../../reactions/expansion/unknown-reaction/unknownReactionModel'
import { z } from 'zod'
import {
  createSceneHistory, executeSceneCommands, type SceneDocument, type SceneView, type SceneExperimentClip,
  type SceneReactionClip, type SceneProvenance, type SceneCommand,
} from '../../scene/core'
import { loadModel, loadSceneSources, matchSource, modelAvailable, type ModelData, type SourceRecord } from '../../scene/ui/sources'
import { measureGeometry } from '../../scene/science/measurements'
import { minimumImage } from '../../scene/science/periodic'
import { allowedSupercells, displaySites } from '../../crystals/geometry'
import { findEquivalentAgentMeasurement } from '../../native61/agentMeasurement'
import { searchReactions, scenarioDraft } from '../../reactions/agent/local-tools'
import { authoredScene } from '../../reactions/data/custom'
import { defaults as reactionDefaults, createSimulationSampler } from '../../reactions/simulation/model'
import { playableScenes } from '../../reactions/data/playable-scenes'
import { equationText } from '../../reactions/ui/equationText'
import { experiments } from '../../reactions/expansion/registry'
import { isSavableExperiment, readCheckpoint, experimentCheckpointRevision } from '../../reactions/expansion/experimentCheckpoint'
import { hasExperimentPosition, hasExperimentClock, experimentCapabilityList, getNativeExperimentAdapter, inspectNativeExperiment, runNativeExperiment } from '../../reactions/expansion/agent-capabilities'
import type { ReactionPlaybackRuntime, ReactionControlAction } from '../../reactions/agent/runtime'
import { buildNativeMolecule } from './molecule-builder'
import { ApiRequestError } from '../../chemistry/http'
import type { InputFormat, StructureEditOperation } from '../../chemistry/types'
import { editStructure as editNativeStructure } from '../../chemistry/api'
import { localizationIndex } from '../../catalog/localization'
import type { PubChemLookupResponse, PubChemLookupResult, ResearchBridge } from '../../scene/ai/policy'
import type { ReviewItem } from '../review-model/application'
import {
  EquationInputError, P3ToolError, type DraftArtifact, type DraftPresentation, type EvidenceItem, type JsonObject, type JsonValue, type P3ToolContext,
  type P3ToolDefinition, type P3ToolName, type P3ToolOutcome,
} from './types'

export type DraftSandboxState = { document: SceneDocument; presentation: DraftPresentation }
type ModelLoader = (record: SourceRecord, signal: AbortSignal) => Promise<ModelData>
type SourceLoader = () => Promise<SourceRecord[]>

export function emptyPresentation(): DraftPresentation {
  return { labels: {}, playbackReactionId: null, playbackReactionClipId: null, secondaryPlaybackReactionId: null, secondaryPlaybackReactionClipId: null, experimentClipId: null, experimentModelId: null, cameraActions: [] }
}

function normalizedPresentation(value: unknown): DraftPresentation {
  const candidate = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  const labels = candidate.labels && typeof candidate.labels === 'object' && !Array.isArray(candidate.labels) ? candidate.labels as Record<string, unknown> : {}
  return {
    labels: {
      ...(typeof labels.left === 'boolean' ? { left: labels.left } : {}),
      ...(typeof labels.right === 'boolean' ? { right: labels.right } : {}),
    },
    ...(typeof candidate.lessonFocus === 'string' ? { lessonFocus: candidate.lessonFocus } : {}),
    playbackReactionId: typeof candidate.playbackReactionId === 'string' ? candidate.playbackReactionId : null,
    playbackReactionClipId: typeof candidate.playbackReactionClipId === 'string' ? candidate.playbackReactionClipId : null,
    secondaryPlaybackReactionId: typeof candidate.secondaryPlaybackReactionId === 'string' ? candidate.secondaryPlaybackReactionId : null,
    secondaryPlaybackReactionClipId: typeof candidate.secondaryPlaybackReactionClipId === 'string' ? candidate.secondaryPlaybackReactionClipId : null,
    experimentClipId: typeof candidate.experimentClipId === 'string' ? candidate.experimentClipId : null,
    experimentModelId: typeof candidate.experimentModelId === 'string' ? candidate.experimentModelId : null,
    cameraActions: Array.isArray(candidate.cameraActions) ? candidate.cameraActions.filter((item): item is NonNullable<DraftPresentation['cameraActions']>[number] => {
      if (!item || typeof item !== 'object') return false
      const action = item as Record<string, unknown>
      return typeof action.id === 'string' && typeof action.viewId === 'string' &&
        ['fit', 'front', 'top', 'side', 'isometric', 'rotate-left', 'rotate-right', 'zoom-in', 'zoom-out'].includes(String(action.action))
    }).slice(-8) : [],
  }
}

function provenanceFor(record: SourceRecord): SceneProvenance {
  const reference = record.references[0]
  return {
    sourceId: record.id,
    citation: reference?.label.slice(0, 2048),
    sourceUrl: reference?.url && /^https?:\/\//i.test(reference.url) ? reference.url : undefined,
    origin: record.category.includes('理想') ? 'ideal'
      : record.category.includes('计算') ? 'computed'
        : record.category.includes('实验') ? 'experiment' : 'literature',
    limitations: record.limitation ? [record.limitation.slice(0, 1024)] : [],
    reviewStatus: 'unreviewed',
  }
}

function normalizedText(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('zh-CN')
}

function normalizedDatabaseName(value: string) {
  const normalized = value.normalize('NFKC').trim().replace(/\s+/g, ' ')
  // Case can distinguish stereochemical descriptors and element symbols.
  return /^[A-Za-z]{5,}$/.test(normalized) ? normalized.toLowerCase() : normalized
}

function sourceExact(record: SourceRecord, query: string) {
  const key = normalizedText(query.normalize('NFKC'))
  const aliases = [record.id, record.name, record.formula, ...record.search].map(x => normalizedText(x.normalize('NFKC')))
  if (aliases.includes(key)) return true
  // Mixed name + formula queries must agree on the very same record.
  const pieces = key.split(/[\s()]+/).filter(Boolean)
  return pieces.length > 1 && pieces.every(token => aliases.includes(token))
}

function sourceMatches(record: SourceRecord, query: string) {
  if (sourceExact(record, query)) return true
  if (matchSource(record, query)) return true
  const q = normalizedText(query)
  if (!q) return false
  return [record.id, record.name, record.formula, record.search.join(' ')].some(value => normalizedText(value).includes(q))
}

function labelFor(index: number, element: string) { return `${element} ${index + 1}` }
const pointId = (index: number) => `atom:${index}`

export interface ParsedPoint { id: string; label: string; element: string; index: number; position: [number, number, number]; fractional?: [number, number, number]; siteId?: string; occupancy?: number }

export function moleculePoints(model: ModelData): ParsedPoint[] {
  if (model.kind !== 'molecule') throw new P3ToolError('unsupported', '当前工具只支持分子结构的点选测量。')
  if (model.format === 'xyz') {
    const lines = model.data.trim().split(/\r?\n/)
    const count = Number(lines[0]?.trim())
    if (!Number.isInteger(count) || count < 2 || lines.length < count + 2) throw new P3ToolError('unavailable', '分子 XYZ 坐标不完整。')
    return lines.slice(2, 2 + count).map((line, index) => {
      const [element, x, y, z] = line.trim().split(/\s+/)
      const position = [Number(x), Number(y), Number(z)] as [number, number, number]
      if (!element || position.some(value => !Number.isFinite(value))) throw new P3ToolError('unavailable', '分子 XYZ 坐标含无效数值。')
      return { id: pointId(index), label: labelFor(index, element), element, index, position }
    })
  }
  if (model.format === 'sdf') {
    const lines = model.data.split(/\r?\n/)
    const countsIndex = lines.findIndex(line => line.includes('V2000'))
    if (countsIndex < 0) throw new P3ToolError('unsupported', '当前分子快照不是 V2000 SDF；P3 暂未接入 V3000 点选。')
    const count = Number(lines[countsIndex]?.slice(0, 3).trim())
    if (!Number.isInteger(count) || count < 2 || lines.length < countsIndex + 1 + count) throw new P3ToolError('unavailable', '分子 SDF 原子块不完整。')
    return lines.slice(countsIndex + 1, countsIndex + 1 + count).map((line, index) => {
      const x = Number(line.slice(0, 10).trim()); const y = Number(line.slice(10, 20).trim()); const z = Number(line.slice(20, 30).trim())
      const element = line.slice(31, 34).trim() || '?'
      if (![x, y, z].every(Number.isFinite)) throw new P3ToolError('unavailable', '分子 SDF 坐标含无效数值。')
      return { id: pointId(index), label: labelFor(index, element), element, index, position: [x, y, z] }
    })
  }
  throw new P3ToolError('unsupported', '不支持的分子坐标格式。')
}

// Reuse the declared graph for classroom XYZ and the native molfile graph
// for imported snapshots. Never infer bonds from element names or distances.
function checkedVertex(model: ModelData, sourceId: string, points: ParsedPoint[], chosen: ParsedPoint[]) {
  if (model.kind !== 'molecule' || new Set(chosen).size !== 3) return chosen
  const graph = model.format === 'sdf' ? graphFromMolfile(model.data) :
    chemicalEntities.find(entity=>entity.id===sourceId)?.molecularGraph
  if (!graph || graph.atoms.length !== points.length) return chosen
  const ids = new Map<ParsedPoint,string>()
  for (const p of points) {
    const matches = graph.atoms.filter(a=>a.element===p.element)
    if (matches.length !== points.filter(a=>a.element===p.element).length) return chosen
    // XYZ may order equivalent terminal atoms differently.
    if (model.format === 'xyz' && matches.length>1) {
      const neighbors = matches.map(a=>graph.bonds.filter(b=>b.atom1Id===a.id||b.atom2Id===a.id)
        .map(b=>b.atom1Id===a.id?b.atom2Id:b.atom1Id).sort().join(','))
      if (new Set(neighbors).size>1) return chosen
    }
    const atom = matches[points.slice(0,p.index).filter(q=>q.element===p.element).length]
    if (!atom) return chosen
    ids.set(p,atom.id)
  }
  const centers = chosen.filter(p=>chosen.every(q=>q===p||graph.bonds.some(b=>
    (b.atom1Id===ids.get(p)&&b.atom2Id===ids.get(q)) || (b.atom1Id===ids.get(q)&&b.atom2Id===ids.get(p)))))
  if (!centers.length) throw new P3ToolError('invalid-argument','三个选点未形成两条相连的键，请重新选点。')
  if (centers.length !== 1 || centers[0]===chosen[1]) return chosen
  const ends = chosen.filter(p=>p!==centers[0])
  return [ends[0]!, centers[0]!, ends[1]!]
}

function playbackContext(reactionId: string, position: number): JsonObject {
  if (reactionId.startsWith('rx-net-')) return {
    timelineStage: position === 0 ? '初始配料' : position === 1 ? '理论终点' : '计量变化中',
    representation: '自编净式计量动画', boundary: '仅校验原子与电荷守恒，不代表实际速率、机理或实验现象。',
  }
  const scene = playableScenes.find(s=>s.reaction.id===reactionId)
  if (!scene) return {}
  return {
    timelineStage: position===0 ? '起点' : position===1 ? '终点' : '演示进行中（时间轴比例不等于化学转化率）',
    representation: scene.template, phenomenon: scene.reaction.phenomenon ?? '',
    boundary: scene.reaction.limitations?.[0] ?? '',
  }
}

// Same ordering as the native measurement tools. Omit coordinates and
// never guess a label when a display-only format lacks a point reader.
function selectionSummary(model: ModelData, size = 1): JsonObject {
  try {
    const points = model.kind === 'crystal' ? crystalPoints(model, size) : moleculePoints(model)
    const examples = new Map<string, string>()
    for (const point of points) if (!examples.has(point.element)) examples.set(point.element, point.label)
    return { ...(model.kind === 'crystal' ? { elementExamples: [...examples.values()].slice(0,32) } : {}),
      pointLabels: points.slice(0, 32).map(p => p.label), pointCount: points.length,
      ...(model.kind === 'crystal' ? { allowedSupercells: [...allowedSupercells(model.structure)] } : {}) }
  } catch (error) {
    if (error instanceof P3ToolError) return { pointLabels: [], selectionUnavailable: true }
    throw error
  }
}

export function crystalPoints(model: ModelData, supercell: number): ParsedPoint[] {
  if (model.kind !== 'crystal') throw new P3ToolError('unsupported', '当前工具只支持晶体结构的周期距离测量。')
  const sites = displaySites(model.structure, supercell)
  return sites.map((point, index) => ({
    id: 'site:' + point.id.replaceAll(',', ':').replaceAll('@', ':'),
    label: labelFor(index, point.site.element), element: point.site.element, index,
    position: point.point as [number, number, number], fractional: point.fractional as [number, number, number],
    siteId: point.site.id, occupancy: point.site.occupancy,
  }))
}

function reviewItem(id: string, type: ReviewItem['type'], changes: ReviewItem['changes']): ReviewItem {
  return { id, type, state: 'pending', changes }
}
function artifact(nodeId: string, tool: P3ToolName, kind: EvidenceItem['kind'], title: string, summary: string, evidence: EvidenceItem[]): DraftArtifact {
  return { id: `artifact-${nodeId}`, nodeId, tool, kind, title, summary, evidence }
}

function viewAndStructure(state: DraftSandboxState, input: { structureId?: string; structureRef?: string }) {
  const key = (input.structureId ?? input.structureRef ?? '').trim()
  if (!key) throw new P3ToolError('invalid-argument', '需要提供结构 ID 或结构引用。')
  const structure = state.document.structures.find(item => item.id === key)
    ?? state.document.structures.find(item => item.sourceId === key)
    ?? state.document.structures.find(item => item.title === key)
    ?? state.document.structures.find(item => normalizedText(item.title) === normalizedText(key))
  if (!structure) {
    const candidates = state.document.structures.map(item => `${item.id}（${item.title}）`)
    throw new P3ToolError('not-found', `草稿中找不到结构“${key}”。`, candidates)
  }
  return structure
}

function viewForStructure(state: DraftSandboxState, structureId: string, viewRef?: string) {
  if (viewRef) {
    const view = state.document.views.find(item => item.id === viewRef)
    if (!view) throw new P3ToolError('not-found', `草稿中找不到视图“${viewRef}”。`, state.document.views.map(item => `${item.id}:${item.structureId}`))
    if (view.structureId !== structureId) throw new P3ToolError('invalid-argument', `视图“${viewRef}”绑定的是另一个结构。`)
    return view
  }
  return state.document.views.find(item => item.structureId === structureId)
}

const resourceSearchSchema = z.strictObject({
  query: z.string().trim().max(160).optional(),
  // Search results expose "any" when the caller did not apply a kind filter.
  // Accept it as an explicit no-filter value so model-authored follow-up calls
  // can safely reuse the tool's own result contract.
  kind: z.enum(['any', 'molecule', 'crystal']).optional(),
  limit: z.number().int().min(1).max(12).optional(),
})
const addStructureSchema = z.strictObject({
  query: z.string().trim().min(1).max(160).optional(),
  sourceId: z.string().trim().min(1).max(160).optional(),
  slot: z.enum(['left', 'right', 'auto']).optional(),
}).refine(value => value.query || value.sourceId, { message: '需要 query 或 sourceId。' })
const angleSchema = z.strictObject({
  structureId: z.string().trim().min(1).max(160).optional(),
  structureRef: z.string().trim().min(1).max(200).optional(),
  points: z.array(z.string().trim().min(1).max(40)).length(3),
  label: z.string().trim().max(120).optional(),
}).refine(value => value.structureId || value.structureRef, { message: '需要 structureId 或 structureRef。' })
const distanceSchema = z.strictObject({
  structureId: z.string().trim().min(1).max(160).optional(),
  structureRef: z.string().trim().min(1).max(200).optional(),
  points: z.array(z.string().trim().min(1).max(40)).length(2).optional(),
  nearestElements: z.tuple([z.string().regex(/^[A-Z][a-z]?$/), z.string().regex(/^[A-Z][a-z]?$/)]).optional(),
  periodic: z.boolean().optional(),
  viewId: z.string().trim().min(1).max(40).optional(),
  label: z.string().trim().max(120).optional(),
}).refine(value => value.structureId || value.structureRef, { message: '需要 structureId 或 structureRef。' })
  .refine(value => Boolean(value.points) !== Boolean(value.nearestElements), { message: '请指定两个选点或一对最近邻元素。' })
const viewUpdateSchema = z.strictObject({
  viewRef: z.string().trim().min(1).max(40).optional(),
  viewId: z.string().trim().min(1).max(40).optional(),
  structureId: z.string().trim().min(1).max(160).optional(),
  display: z.enum(['ball-and-stick', 'space-filling']).optional(),
  background: z.enum(['light', 'dark']).optional(),
  labels: z.boolean().optional(),
  synchronize: z.boolean().optional(),
  supercellSize: z.number().int().min(1).max(3).optional(),
  cameraAction: z.enum(['fit', 'front', 'top', 'side', 'isometric', 'rotate-left', 'rotate-right', 'zoom-in', 'zoom-out']).optional(),
}).refine(value => !!(value.viewRef ?? value.viewId) && (!value.viewId || !value.viewRef || value.viewId === value.viewRef), {message: '需要唯一、明确的目标视图。'})
  .refine(value => value.display !== undefined || value.background !== undefined || value.labels !== undefined || value.synchronize !== undefined || value.supercellSize !== undefined || value.cameraAction !== undefined, { message: '至少需要一个视图修改字段。' })
const annotationSchema = z.strictObject({
  structureRef: z.string().trim().min(1).max(200),
  text: z.string().trim().min(1).max(500),
})
const teachingSchema = z.strictObject({
  lessonStepId: z.string().max(160).optional(),
  title: z.string().trim().min(1).max(100).optional(),
  text: z.string().trim().min(1).max(4000),
  structureRefs: z.array(z.string().trim().max(200)).max(8).optional(),
})
const reactionFindSchema = z.strictObject({
  query: z.string().trim().min(1).max(160),
  limit: z.number().int().min(1).max(12).optional(),
})
const reactionPlaySchema = z.union([
  z.strictObject({ reactionId: z.string().trim().min(1).max(120), playable: z.literal(true).optional() }),
  z.strictObject({ equation: z.string().trim().min(3).max(750), focus: z.enum(['macro','micro','both']).optional(), title: z.string().trim().min(1).max(100).optional() }),
])
const reactionCompareSchema = z.strictObject({ primaryReactionId: z.string().trim().min(1).max(120), secondaryReactionId: z.string().trim().min(1).max(120) }).refine(value => value.primaryReactionId !== value.secondaryReactionId, { message: '对比动画应选择两个不同反应。' })
const reactionControlSchema = z.strictObject({
  reactionId: z.string().trim().min(1).max(120),
  action: z.enum(['play', 'pause', 'resume', 'replay', 'step', 'seek', 'set_speed']),
  value: z.number().finite().optional(),
}).refine(value => (value.action === 'seek' || value.action === 'set_speed') === (value.value !== undefined), {
  message: 'seek/set_speed 必须提供 value，其他动作不得提供 value。',
})
const reactionStatusSchema = z.strictObject({ reactionId: z.string().trim().min(1).max(120) })
const experimentCatalogSchema = z.strictObject({ query: z.string().trim().max(160).optional(), limit: z.number().int().min(1).max(50).optional() })
const experimentInspectSchema = z.strictObject({ modelId: z.string().trim().min(1).max(80) })
const experimentSchema = z.strictObject({
  modelId: z.string().trim().min(1).max(80),
  parameters: z.record(z.string().max(40), z.union([z.number().finite(), z.boolean(), z.string().max(120)])),
  title: z.string().trim().min(1).max(160).optional(),
  progress: z.number().finite().min(0).max(1).optional(),
})
const experimentControlSchema = z.strictObject({
  modelId: z.string().trim().min(1).max(80), action: z.enum(['run', 'step', 'reset', 'seek', 'play', 'pause', 'resume', 'status', 'series']),
  field: z.string().regex(/^[a-zA-Z0-9_.-]{1,100}$/).optional(),
  clipId: z.string().trim().min(1).max(160).optional(),
  parameters: z.record(z.string().max(40), z.union([z.number().finite(), z.boolean(), z.string().max(120)])).optional(),
  progress: z.number().finite().min(0).max(1).optional(), title: z.string().trim().min(1).max(160).optional(),
}).refine(value => (value.action === 'series') === Boolean(value.field), {message: 'series 需要指定本机数值字段 field。'})
  .refine(value => !['play', 'pause', 'resume', 'status', 'series'].includes(value.action) || (!!value.clipId && !value.parameters && !value.title), {message: '播放控制和只读查询必须指定已有 clipId，不接受参数修改。'})
  .refine(value => value.action === 'seek' ? value.progress !== undefined : value.progress === undefined, { message: 'progress 仅用于 seek，且 seek 必须指定 progress。' })
const experimentCompareSchema = z.strictObject({
  modelId: z.string().trim().min(1).max(80),
  first: z.record(z.string().max(40), z.union([z.number().finite(), z.boolean(), z.string().max(120)])),
  second: z.record(z.string().max(40), z.union([z.number().finite(), z.boolean(), z.string().max(120)])),
  progress: z.number().finite().min(0).max(1).optional(),
  firstTitle: z.string().trim().min(1).max(160).optional(), secondTitle: z.string().trim().min(1).max(160).optional(),
})
const moleculeInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(160),
  structure: z.string().trim().min(1).max(200_000),
  format: z.enum(['smiles', 'molfile', 'sdf']),
  expectedFormula: z.string().trim().min(1).max(256).optional(),
  conformerCount: z.number().int().min(1).max(5).optional(),
  selectedConformerIndex: z.number().int().min(0).max(4).optional(),
  slot: z.enum(['left', 'right', 'auto']).optional(),
}).refine(value => (value.selectedConformerIndex ?? 0) < (value.conformerCount ?? 1), { message: '构象选择序号必须小于生成数量。' })
const atomSetEditSchema = z.strictObject({ op: z.literal('atom.set'), index: z.number().int().min(1).max(150), element: z.enum(['H', 'C', 'N', 'O', 'F', 'P', 'S', 'Cl']).optional(), formal_charge: z.number().int().min(-3).max(3).optional(), chirality: z.enum(['retain', 'cw', 'ccw', 'unspecified']).optional() }).refine(value => value.element !== undefined || value.formal_charge !== undefined || value.chirality !== undefined, { message: 'atom.set 至少需要修改元素、电荷或构型。' })
const bondSetEditSchema = z.strictObject({ op: z.literal('bond.set'), atom_a: z.number().int().min(1).max(150), atom_b: z.number().int().min(1).max(150), order: z.enum(['none', 'single', 'double', 'triple', 'aromatic']) })
const atomAddEditSchema = z.strictObject({ op: z.literal('atom.add'), element: z.enum(['H', 'C', 'N', 'O', 'F', 'P', 'S', 'Cl']), attach_to: z.number().int().min(1).max(150), bond_order: z.enum(['single', 'double', 'triple', 'aromatic']).optional(), formal_charge: z.number().int().min(-3).max(3).optional() })
const atomRemoveEditSchema = z.strictObject({ op: z.literal('atom.remove'), index: z.number().int().min(1).max(150) })
const moleculeEditSchema = z.strictObject({
  structureRef: z.string().trim().min(1).max(200),
  operations: z.array(z.union([atomSetEditSchema, bondSetEditSchema, atomAddEditSchema, atomRemoveEditSchema])).min(1).max(32),
  expectedFormula: z.string().trim().min(1).max(256).optional(),
  conformerCount: z.number().int().min(1).max(5).optional(),
  selectedConformerIndex: z.number().int().min(0).max(4).optional(),
}).refine(value => (value.selectedConformerIndex ?? 0) < (value.conformerCount ?? 1), { message: '构象选择序号必须小于生成数量。' })
const pubChemMoleculeSchema = z.strictObject({
  queryKind: z.enum(['name', 'cid', 'inchikey']),
  query: z.string().trim().min(1).max(160),
  name: z.string().trim().min(1).max(160).optional(),
  slot: z.enum(['left', 'right', 'auto']).optional(),
})

const pubChemRecordSchema = z.strictObject({
  compound: z.strictObject({
    cid: z.number().int().min(1).max(999_999_999),
    formula: z.string().min(1).max(100),
    inchiKey: z.string().regex(/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/),
    smiles: z.string().min(1).max(500),
    iupacName: z.string().max(300),
    matchedSynonym: z.string().min(1).max(96).optional(),
  }),
  citation: z.strictObject({
    url: z.string().url().max(2048), title: z.string().min(1).max(240), provider: z.literal('PubChem'),
    identifier: z.string().min(1).max(80), retrievedAt: z.string().min(1).max(80),
    kind: z.literal('record'), text: z.string().max(4096),
  }),
})

export const P3_TOOL_DEFINITIONS: readonly P3ToolDefinition[] = [
  ...lessonTools,
  { name: 'resource.search', title: '检索本机资源', description: '按名称/化学式/别名检索本机分子与晶体，返回 sourceId、名称、化学式、kind、来源审查。只读。', modelGuide: '输入字段：query?（名称、别名或化学式）、kind?（any=不限定类型，molecule=分子，crystal=晶体）、limit?（1–12）。省略 kind 与 kind=any 等价。输出为 {query,kind,results:[{sourceId,name,formula,kind,...}]}；引用首条结果 ID 的正确路径是 {"$ref":"节点ID.results.0.sourceId"}，不能写成节点ID.sourceId。', schema: resourceSearchSchema },
  { name: 'scene.add_structure', title: '加入真实结构', description: '从本机资源加载真实坐标并在草稿中创建结构/视图；slot=left/right/auto。', modelGuide: '输入 query 或 sourceId（二选一）、slot?（left/right/auto）。输出含 structureId 和 viewId；后续测量引用 structureId，视图修改引用 viewId。若 viewId 为 null，应从当前草稿摘要选择真实现有视图 ID。', schema: addStructureSchema },
  { name: 'molecule.create_from_structure', title: '校验并创建原生分子', description: '把明确提供的 SMILES、MOL 或 SDF 交给本机 RDKit 校验并生成真实三维构象。成果进入当前任务的可撤销科学工作副本；本机结构校验不证明物质名称与结构相符，缺少可靠身份来源时应保留该边界并请求教师澄清。', modelGuide: '输入 name、structure、format（smiles|molfile|sdf）、expectedFormula?、slot?、conformerCount?（1–5）、selectedConformerIndex?（0-based）。不得仅凭模型记忆把名称声称为已核实；工具会在本机计算分子式、净电荷、立体中心并生成真实 SDF 构象。输出含 structureId、viewId、formula、canonicalSmiles、charge、stereochemistry、forceField、rdkitVersion、identityVerified=false、reused。后续节点引用真实 structureId/viewId。只有身份边界满足时，科学成果才可进入安全自动应用集合；讲解文字不随之自动批准。', schema: moleculeInputSchema },
  { name: 'molecule.edit_structure', title: '编辑并重校验分子结构', description: '按原结构一基索引执行受限原子/键修改，经本机 RDKit 重校验并重新生成三维构象。保留稳定对象 ID，在隔离草稿中替换快照；受影响测量由证据账本失效。', modelGuide: '输入 structureRef（当前分子真实标题/ID）、operations（1–32 项）。atom.set/bond.set/atom.remove/atom.add 的索引均指编辑开始前的原结构，从 1 开始；新增原子只能连接到原结构原子。元素限 H/C/N/O/F/P/S/Cl，键限单/双/三/芳香/删除。可传 expectedFormula、conformerCount 1–5、selectedConformerIndex 0-based。所有结果重新由 RDKit 校验。', schema: moleculeEditSchema },
  { name: 'molecule.create_from_pubchem', title: '从获准的 PubChem 记录创建分子', description: '教师一次性启用公共化学来源后，Agent 可在需要时查询固定 PubChem 适配器；不接收任意 URL，不发送工程、结构坐标或对话。唯一记录经本机 RDKit 与构象引擎校验后进入可撤销工作副本。', modelGuide: '输入 queryKind=name|cid|inchikey、query、name?、slot?。教师设置未启用时此工具不可用；启用后可自主调用固定 PubChem 来源。多个候选、CID/InChIKey 不匹配、结构校验失败或本机构象失败时停止，不猜选。精确 CID 或 InChIKey 匹配可核实数据库记录身份；名称查询须核对 IUPAC、相同 CID 的同义词或本机有身份依据的名称，唯一返回一条记录本身不证明别名。输出含 structureId、viewId、formula、canonicalSmiles、PubChem CID、InChIKey、固定来源 URL、RDKit/构象方法、identityVerified、identityVerificationBasis、sourceRecordResolved、requestedNameAliasVerified 和 reviewStatus。', schema: pubChemMoleculeSchema },
  { name: 'measurement.angle', title: '本机键角测量', description: '对分子三点测量夹角；structureRef 可用结构 ID/sourceId/标题，points 按原生界面标签如 "H 2","N 1","H 3"，第二点为顶点。', modelGuide: '输入 structureId 或 structureRef、points（恰好三个真实原子标签；第二点是角顶点）、label?。输出含 measurementId、value、unit、method、pointLabels 与坐标；value 只来自本机结构坐标计算，不得自行填写。', schema: angleSchema },
  { name: 'measurement.distance', title: '本机距离/周期距离测量', description: '两点距离；晶体需要 periodic=true 时使用最小镜像周期距离。points 如 "Na 1","Cl 2"。', modelGuide: '输入 structureId 或 structureRef、points（恰好两个真实原子/位点标签）、periodic?、viewId?、label?。晶体默认做周期最小镜像距离，若明确测量当前超胞中的具体实例则可设 periodic=false。输出含 measurementId、value、unit、method、coordinateMode 和实际点坐标。', schema: distanceSchema },
  { name: 'measurement.dihedral', title: '本机二面角测量', description: '对分子四个真实原子按顺序测量二面角；数值来自本机原生几何引擎。', modelGuide: '输入 structureId 或 structureRef、points（恰好四个真实原子标签，顺序即定义二面角）、label?。输出 signed value（-180° 到 180°）、原子身份、坐标、方法和结构 revision。几何退化时返回错误，不生成结果。', schema: z.strictObject({ structureId: z.string().trim().min(1).max(160).optional(), structureRef: z.string().trim().min(1).max(200).optional(), points: z.array(z.string().trim().min(1).max(40)).length(4), label: z.string().trim().max(120).optional() }).refine(value => value.structureId || value.structureRef, { message: '需要 structureId 或 structureRef。' }) },
  {name:'chart.plot',title:'科学绘图',description:'使用本机模型生成图表或调整已有图表。',modelGuide:'指定 model 或传 id=plot-main 修改。',schema:chartRequest},
  { name: 'view.update', title: '调整视图、晶胞、显示及视角', description: '调整真实现有视图的显示方式、元素标记、晶体均匀超胞和相机预设/旋转/缩放/适应窗口；不改分子化学连接。', modelGuide: '必填 viewRef（真实视图 ID 或 both）。display=ball-and-stick|space-filling，background=light|dark，labels/synchronize 为布尔。supercellSize 为 1–3 的均匀晶体超胞，非晶体拒绝，超出原生 allowedSupercells 上限拒绝。cameraAction 可为 fit/front/top/side/isometric/rotate-left/rotate-right/zoom-in/zoom-out。相机/显示变化不会使测量证据失效。', schema: viewUpdateSchema },
  { name: 'annotation.add', title: '添加画布标注', description: '在指定结构上添加 origin=ai 的草稿标注（不覆盖已有测量）。', modelGuide: '输入 structureRef（真实 structureId/sourceId/标题）和 text。输出含 annotationId、structureId 和 origin。', schema: annotationSchema },
  { name: 'teaching.explain', title: '生成讲解草稿', description: '把模型撰写的教学讲解保存为独立 pending 讲解笔记；可引用本机测量作为证据。', modelGuide: '输入 text，title?，lessonStepId?（审核后替换教学副本提问），structureRefs?（真实结构引用数组）。输出含 noteId、evidenceMeasurementIds、evidenceCount、pending；这是待审核讲解草稿，不等于教师已确认。', schema: teachingSchema },
  { name: 'reaction.find', title: '查找已有反应动画', description: '在本机反应场景库中检索可播放反应动画，返回 reactionId 与 playable。', modelGuide: '输入 query 和 limit?。输出形如 {results:[{reactionId,playable,...}]}；后续调用用 {"$ref":"节点ID.results.0.reactionId"}，并先检查结果确实 playable=true。', schema: reactionFindSchema },
  { name: 'reaction.play', title: '创建或播放反应动画', description: '将本机新配平的计量示意或已有反应动画放入隔离科学工作区，并请求原生播放器打开与自动播放；实际状态必须用 reaction.status 读取。', modelGuide: '已有传 reactionId；库外传 equation 与可选 title，计量示意不验证反应能否发生。此工具创建/复用草稿动画片段并打开播放器，不代表播放完成。后续用 reaction.status 读取原生进度/播放状态，用 reaction.control 控制同一个播放器。', schema: reactionPlaySchema },
  { name: 'reaction.compare', title: '并排打开两段原生反应动画', description: '从本机已实现的动画中选择两个不同反应，在原生播放器中并排展示并启动各自的播放时间轴。', modelGuide: '输入 primaryReactionId 与 secondaryReactionId，二者必须来自 reaction.find 且 playable=true。输出两个真实原生动画片段与反应 ID；随后可分别用 reaction.control/status 按 reactionId 控制和读取对应时间轴。', schema: reactionCompareSchema },
  { name: 'reaction.control', title: '控制原生反应播放器', description: '向当前项目作用域中真实挂载的 ReactionPlayer 时间轴发送播放、暂停、继续、重播、单步、定位或倍速命令，并返回播放器实际状态。', modelGuide: '输入 reactionId、action=play|pause|resume|replay|step|seek|set_speed。seek 的 value 为 0–1；set_speed 的 value 为 0.25–4。播放位置、倍速和 playing 取自真实 ReactionPlayer。找不到已打开的播放器时工具失败，不会伪造状态。', schema: reactionControlSchema },
  { name: 'reaction.status', title: '读取原生反应播放状态', description: '读取当前任务作用域中原生播放器的真实播放进度、播放/暂停状态和倍速。', modelGuide: '输入 reactionId。播放器挂载时返回实时 ReactionPlayer 时间线。播放器刚刚卸载时可以返回明确标记为最近一次原生快照的状态，不得称为当前正在播放。没有可信原生快照时返回 unavailable。', schema: reactionStatusSchema },
  { name: 'experiment.catalog', title: '查找原生虚拟实验', description: '在全部 50 个原生实验中按名称/ID 查找，并返回 Agent 可操作能力层级，不把 registry 存在误称为可自动模拟。', modelGuide: '输入 query? 与 limit?。输出每个实验的原生入口、checkpoint、参数元数据、Agent 运行/控制/结果能力和人工操作要求。', schema: experimentCatalogSchema },
  { name: 'experiment.inspect', title: '读取实验参数与操作能力', description: '读取一个原生实验的真实 checkpoint 参数字段及 Agent 适配层级；units/defaults/ranges 仅在原生适配明确提供时返回。', modelGuide: '输入 modelId。对于已接原生计算适配器的实验，返回参数单位、默认值和范围；其他实验只返回 checkpoint 字段名并说明不能推断 UI 默认值/单位，也不能由 Agent 代跑。', schema: experimentInspectSchema },
  { name: 'experiment.open', title: '打开原生实验工作台', description: '在科学工作区直接打开选择的原生实验，复用原工作台默认参数或当前已保存快照；不创建假的模拟读数。', modelGuide: '输入 registry 中的 modelId。输出是打开工作台请求及当前是否有保存快照；可执行能力请先通过 experiment.inspect 读取。', schema: experimentInspectSchema.extend({ clipId: z.string().min(1).max(160).optional() }) },
  { name: 'experiment.prepare', title: '准备实验参数草稿', description: '按原生 checkpoint 校验参数并放入当前可撤销草稿；不把参数准备伪装成模拟运行。', modelGuide: '输入 modelId 和完整 parameters。experiment.inspect 会给出真实字段与能力；若字段没有 Agent 可编辑元数据，不要猜 UI 默认值、单位或范围。preparedOnly=true 仅表示 checkpoint 校验和参数预填。', schema: experimentSchema },
  { name: 'experiment.run', title: '运行原生实验模型', description: '调用已明确接入的本机原生科学计算函数，计算指定进度的真实模型状态并保存可恢复 checkpoint；只支持 capability list 中 agentRun=true 的实验。', modelGuide: '输入 modelId、parameters（缺省字段取预设，可传空对象）、progress?（0–1）与 title?。输出 nativeResult、模型边界/来源、残差检查和可恢复 clipId。progress 是原生模型状态位置，不是实验室实测数据。当前不能自动代跑的实验返回 unsupported。', schema: experimentSchema },
  { name: 'experiment.control', title: '调整原生实验模型状态', description: '在已接入的模型上运行到终点、前进一步、定位或重置，并由本机原生模型函数返回样点。', modelGuide: '输入 modelId 和 action。run 可用 clipId 加 parameters 局部改参，step 前进5%，reset 归零，seek 指定 progress；静态仅 run。已挂载且 agentPauseResume 的 clipId 可 play/pause/resume/status 获取实际播放进度，不写快照。需记录时用 seek 引用返回的 progress。series 指定 clipId 和 field（nativeResult.values 下数值路径），读取11个模型位置。', schema: experimentControlSchema },
  { name: 'experiment.compare', title: '比较两组原生实验条件', description: '对同一个已接入本机模型，以两组受校验参数计算同一进度的对照结果。', modelGuide: '输入 modelId、first 和 second 两组完整参数、progress?。只对 agentRun=true 的适配器有效；两组条件分别调用同一原生函数，返回 A/B 真值、单位、来源和守恒残差，并保存为两个独立 checkpoint。', schema: experimentCompareSchema },
]

const sandboxToolNames = new Set(P3_TOOL_DEFINITIONS.map(tool => tool.name))

export interface NativeDraftSandboxOptions {
  initialDocument: SceneDocument
  initialPresentation?: Partial<DraftPresentation>
  sources?: SourceLoader
  loadModel?: ModelLoader
  /** Deny by default. Host must explicitly opt into the allowlisted source. */
  allowExternalResearch?: boolean | (() => boolean)
  pubchemLookup?: ResearchBridge['pubchemLookup']
  reactionRuntime?: ReactionPlaybackRuntime
  reactionRuntimeScopeId?: string
}

/**
 * Typed, side-effect-free native action adapter for AI drafts.
 * It owns only an isolated SceneDocument; it never reads/writes the teacher's
 * working copy, files, AI settings, credentials or network.
 */
export class NativeDraftSandbox {
  private state: DraftSandboxState
  private readonly sourceLoader: SourceLoader
  private readonly modelLoader: ModelLoader
  private readonly allowExternalResearch: () => boolean
  private readonly pubchemLookup?: ResearchBridge['pubchemLookup']
  private readonly reactionRuntime?: ReactionPlaybackRuntime
  private readonly reactionRuntimeScopeId?: string
  private sourceCache: SourceRecord[] | null = null

  constructor(options: NativeDraftSandboxOptions) {
    this.state = { document: options.initialDocument, presentation: normalizedPresentation(options.initialPresentation) }
    this.sourceLoader = options.sources ?? (async () => (await loadSceneSources()).records)
    this.modelLoader = options.loadModel ?? loadModel
    this.allowExternalResearch = typeof options.allowExternalResearch === 'function'
      ? options.allowExternalResearch
      : () => options.allowExternalResearch === true
    this.pubchemLookup = options.pubchemLookup
    this.reactionRuntime = options.reactionRuntime
    this.reactionRuntimeScopeId = options.reactionRuntimeScopeId
  }

  get snapshot(): DraftSandboxState { return this.state }
  commit(next: DraftSandboxState) { this.state = { document: next.document, presentation: normalizedPresentation(next.presentation) } }
  get catalogTools(): readonly P3ToolDefinition[] {
    return this.allowExternalResearch() && this.pubchemLookup
      ? P3_TOOL_DEFINITIONS
      : P3_TOOL_DEFINITIONS.filter(tool => tool.name !== 'molecule.create_from_pubchem')
  }

  private async sources() {
    if (!this.sourceCache) this.sourceCache = await this.sourceLoader()
    return this.sourceCache
  }
  private async resolveSource(sourceId?: string, query?: string): Promise<SourceRecord> {
    const sources = await this.sources()
    let matches: SourceRecord[]
    if (sourceId) {
      matches = sources.filter(record => record.id === sourceId)
      if (!matches.length) throw new P3ToolError('not-found', `本机资源库没有 sourceId “${sourceId}”。`)
    } else {
      const q = (query ?? '').trim()
      if (!q) throw new P3ToolError('invalid-argument', '需要 sourceId 或 query。')
      matches = sources.filter(record => modelAvailable(record) && sourceMatches(record, q))
      if (!matches.length) throw new P3ToolError('not-found', `本机资源库没有找到“${q}”的可加载结构；不会用相似资源代替。`)
      if (matches.length > 1) {
        const exact = matches.filter(record => sourceExact(record, q))
        const preferred = exact.filter(record => record.classroom && record.kind === 'molecule' && record.category === '理想教学模型')
        if (exact.length === 1) matches = exact
        else if (preferred.length === 1 && exact.every(item => item.kind === 'molecule' &&
          item.name === preferred[0]!.name && item.formula.normalize('NFKC') === preferred[0]!.formula.normalize('NFKC'))) matches = preferred
        else throw new P3ToolError('ambiguous', `“${q}”有多个候选，请选一个结构。`, (exact.length ? exact : matches).slice(0, 8).map(record => `${record.name} · ${record.formula} · ${record.category}`))
      }
    }
    const record = matches[0]!
    if (!modelAvailable(record)) throw new P3ToolError('unsupported', `资源“${record.name}”缺少可验证的本地三维坐标。`)
    return record
  }

  private async load(record: SourceRecord, signal: AbortSignal) {
    try { return await this.modelLoader(record, signal) }
    catch (error) {
      if (signal.aborted) throw error
      throw new P3ToolError('unavailable', error instanceof Error ? error.message : '本机结构坐标读取失败。')
    }
  }

  private async loadStructureModel(structure: DraftSandboxState['document']['structures'][number], signal: AbortSignal) {
    if (structure.kind === 'molecule' && structure.snapshot) {
      if (structure.snapshot.format !== 'sdf') throw new P3ToolError('unsupported', '当前分子快照不是受支持的 SDF 格式。')
      return { model: { kind: 'molecule' as const, data: structure.snapshot.data, format: 'sdf' as const }, revision: structure.sourceRevision ?? 'embedded-sdf' }
    }
    const record = await this.resolveSource(structure.sourceId)
    return { model: await this.load(record, signal), revision: record.revision }
  }

  async execute(tool: P3ToolName, input: unknown, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    if (!sandboxToolNames.has(tool)) throw new P3ToolError('permission', `工具“${tool}”不在 P3 草稿沙箱白名单内。`)
    if (ctx.signal.aborted) throw new P3ToolError('permission', '任务已停止，迟到的本机动作已丢弃。')
    const schema = P3_TOOL_DEFINITIONS.find(item => item.name === tool)!.schema
    const parsed = schema.safeParse(input)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      throw new P3ToolError('invalid-argument', `${issue?.path.join('.') || '参数'}：${issue?.message ?? '工具参数不符合协议'}`)
    }
    const args = parsed.data as Record<string, unknown>
    switch (tool) {
      case 'lesson.search': case 'lesson.read': case 'lesson.open': case 'lesson.compose': case 'lesson.revise':
        return executeLesson(tool, args, this.state, ctx)
      case 'resource.search': return this.searchResources(args, ctx)
      case 'scene.add_structure': return this.addStructure(args, ctx)
      case 'molecule.create_from_structure': return this.createMoleculeFromStructure(args, ctx)
      case 'molecule.create_from_pubchem': return this.createMoleculeFromPubChem(args, ctx)
      case 'molecule.edit_structure': return this.editMoleculeStructure(args, ctx)
      case 'measurement.angle': return this.measureAngle(args, ctx)
      case 'measurement.distance': return this.measureDistance(args, ctx)
      case 'measurement.dihedral': return this.measureDihedral(args, ctx)
      case 'chart.plot': {
        const {seekPh,changeM,rateEdit,orbEdit,orgEdit,spectrumEdit,labEdit,quantumEdit,...request}=chartRequest.parse(args)
        const input=request.formula!==undefined&&!request.model?{...request,model:'expression' as const}:request
        const state=this.state
        const previous=readSpec(state.document.notes)
        if(!previous&&!input.model)throw new P3ToolError('not-found','没有当前图表')
        if(!previous&&state.document.notes.some(n=>n.id==='plot-main'))throw new P3ToolError('not-found','已有同名笔记，无法覆盖')
        if(input.append&&(!previous?.mix||input.mix||input.model&&input.model!=='solution'))throw new P3ToolError('not-found','需要已有的溶液图表才能追加投料')
        const spec={...(!input.model||input.id&&input.model===previous?.model?previous:{}),...input,version:1 as const,id:'plot-main' as const}
        if(previous?.link&&input.link&&input.id)spec.link={...previous.link,...input.link}
        if(spec.model==='lab'){
          if(!labEdit||quantumEdit||spectrumEdit||orgEdit||orbEdit||rateEdit||seekPh!==undefined||changeM||Object.keys(request).some(k=>!['id','version','model'].includes(k)))throw new P3ToolError('unsupported','需要组合实验步骤')
          let summary:string
          try{
            if(spec.lab&&labEdit.kind&&labEdit.append===undefined&&labEdit.cursor===undefined&&labEdit.pin===undefined)
              throw Error('已有实验请用游标回到初态，或单独新建实验。')
            const q=revise(spec.lab,labEdit)
            spec.lab=q
            const frames=replay(q)
            summary='步骤 '+q.cursor+' · '+labReport(frames[q.cursor]!)+'。本机教学模型。'
            if(q.pin!==undefined)summary+=' 固定对照 #'+q.pin+' · '+labReport(frames[q.pin]!)
          }catch(e){throw new P3ToolError('unsupported',e instanceof Error?e.message:'步骤无效')}
          if(ctx.signal.aborted)throw new P3ToolError('permission','已取消')
          const title='组合实验'
          const note={id:spec.id,title,kind:'observation' as const,text:JSON.stringify(spec),references:[],evidence:[],revisions:[]}
          const document=executeSceneCommands(createSceneHistory(state.document),[{type:'note.upsert',note}]).document
          const output:JsonObject={noteId:note.id,title,summary,nativeReport:summary}
          const evidence:EvidenceItem[]=[{id:'plot-'+ctx.nodeId,kind:'view',title,summary,data:output}]
          return {tool:'chart.plot',title,summary,output,evidence,reviewItems:[reviewItem('item-'+ctx.nodeId,'viewLayoutChange',[])],
            artifact:artifact(ctx.nodeId,'chart.plot','view',title,summary,evidence),document,presentation:state.presentation}
        }
        if(labEdit)throw new P3ToolError('unsupported','需要组合实验画布')
        if(spec.model==='quantum'){
          if(!quantumEdit||spectrumEdit||orgEdit||orbEdit||rateEdit||seekPh!==undefined||changeM||Object.keys(request).some(k=>!['id','version','model'].includes(k))||(!spec.quantum&&!quantumEdit.molecules))
            throw new P3ToolError('unsupported','请明确 SMILES、电荷与自旋多重度')
          let summary:string
          try{
            const q=quantum.parse({...spec.quantum??seed,...(quantumEdit.view||quantumEdit.molecules?{index:undefined,channel:0}:{}),...quantumEdit})
            const data=await compute(q,ctx.signal)
            spec.quantum={...q,receipts:data.map(receipt)}
            summary=data.map(qSummary).join('；')+'。气相单构象计算，非实测。'
          }catch(e){throw new P3ToolError('unsupported',e instanceof Error?e.message:'量化计算未完成')}
          if(ctx.signal.aborted)throw new P3ToolError('permission','计算已停止')
          const title='量子化学与静电势'
          const note={id:spec.id,title,kind:'observation' as const,text:JSON.stringify(spec),references:[],evidence:[],revisions:[]}
          const document=executeSceneCommands(createSceneHistory(state.document),[{type:'note.upsert',note}]).document
          const output:JsonObject={noteId:note.id,title,summary,nativeReport:summary}
          const evidence:EvidenceItem[]=[{id:'plot-'+ctx.nodeId,kind:'view',title,summary,data:output}]
          return {tool:'chart.plot',title,summary,output,evidence,reviewItems:[reviewItem('item-'+ctx.nodeId,'viewLayoutChange',[])],
            artifact:artifact(ctx.nodeId,'chart.plot','view',title,summary,evidence),document,presentation:state.presentation}
        }
        if(quantumEdit)throw new P3ToolError('unsupported','需要量子化学画布')
        if(spec.model==='spectrum'){
          if(!spectrumEdit||orbEdit||orgEdit||rateEdit||seekPh!==undefined||changeM||Object.keys(request).some(k=>!['id','version','model'].includes(k)))
            throw new P3ToolError('unsupported','请使用光谱数据参数')
          let summary:string
          try{
            const base=spec.spectrum
            if(!base&&!spectrumEdit.mode)throw Error('请指定谱种与单位')
            if(base&&spectrumEdit.mode&&base.mode!==spectrumEdit.mode)throw Error('不能更改已有数据的量纲')
            if(spectrumEdit.unknown!==undefined&&(spectrumEdit.unknown!==base?.unknown||/反查|反算|待测吸光度/.test(ctx.teacherGoal??'')))teacherUnknown(ctx.teacherGoal??'',spectrumEdit.unknown)
            const q=spectral.parse({...base??fresh(spectrumEdit.mode!,teacherRows(ctx.teacherGoal??''),'教师给定数据'),...spectrumEdit})
            spec.spectrum=q
            if(JSON.stringify(spec).length>16000)throw Error('数据过长，请改在本地光谱面板查看')
            summary=spectralReport(q)
          }catch(e){throw new P3ToolError('unsupported',e instanceof Error?e.message:'请检查数据')}
          const title='光谱与实验数据'
          const note={id:spec.id,title,kind:'observation' as const,text:JSON.stringify(spec),references:[],evidence:[],revisions:[]}
          const document=executeSceneCommands(createSceneHistory(state.document),[{type:'note.upsert',note}]).document
          const output:JsonObject={noteId:note.id,title,summary,nativeReport:summary}
          const evidence:EvidenceItem[]=[{id:'plot-'+ctx.nodeId,kind:'view',title,summary,data:output}]
          return {tool:'chart.plot',title,summary,output,evidence,reviewItems:[reviewItem('item-'+ctx.nodeId,'viewLayoutChange',[])],
            artifact:artifact(ctx.nodeId,'chart.plot','view',title,summary,evidence),document,presentation:state.presentation}
        }
        if(spectrumEdit||request.spectrum)throw new P3ToolError('unsupported','需要光谱数据画布')
        if(spec.model==='organic'){
          if(!orgEdit||orbEdit||rateEdit||seekPh!==undefined||changeM||Object.keys(request).some(k=>!['id','version','model'].includes(k))||(!spec.org&&!orgEdit.text))
            throw new P3ToolError('unsupported','请指定分子式或 SMILES 结构')
          if(orgEdit.mode&&orgEdit.mode!==spec.org?.mode&&!orgEdit.text)throw new P3ToolError('unsupported','切换推断方式时请给出结构或分子式')
          const reset=orgEdit.text!==undefined
          const q=organic.parse({...startOrg,...(reset?{}:spec.org),...(orgEdit.constraints||orgEdit.filters||orgEdit.ratio||orgEdit.product||orgEdit.index!==undefined?{index:0,hit:0,frame:0,candidate:undefined,compare:undefined}:{}),...orgEdit})
          if(q.mode==='paths'||q.mode==='rxn'||q.text.includes('M  END')||q.mode!=='formula'&&(Object.keys(q.constraints).length||q.filters||q.product||q.ratio||q.compare!==undefined))throw new P3ToolError('unsupported','请使用限定分子式筛选或单分子 SMILES')
          const data=await inferOrganic(q,ctx.signal)
          if(ctx.signal.aborted)throw new P3ToolError('permission','计算已停止')
          if(q.compare!==undefined&&q.compare>=data.rows.filter(x=>x.keep).length||q.index&&q.index>=(data.rows?.filter(x=>x.keep).length??0)||orgEdit.hit!==undefined&&q.hit>=0&&!data.hits?.[q.hit]||q.frame&&!data.frames?.[q.frame])throw new P3ToolError('unsupported','所选构造、官能团或构象不存在')
          spec.org=q
          const title='有机结构推断'
          const summary=orgSummary(data)
          const note={id:spec.id,title,kind:'observation' as const,text:JSON.stringify(spec),references:[],evidence:[],revisions:[]}
          const document=executeSceneCommands(createSceneHistory(state.document),[{type:'note.upsert',note}]).document
          const output:JsonObject={noteId:note.id,title,summary,nativeReport:summary,organicResult:true}
          const evidence:EvidenceItem[]=[{id:'plot-'+ctx.nodeId,kind:'view',title,summary,data:output}]
          return {tool:'chart.plot',title,summary,output,evidence,reviewItems:[reviewItem('item-'+ctx.nodeId,'viewLayoutChange',[])],
            artifact:artifact(ctx.nodeId,'chart.plot','view',title,summary,evidence),document,presentation:state.presentation}
        }
        if(orgEdit||request.org)throw new P3ToolError('unsupported','需要有机结构推断画布')
        if(spec.model==='orbital'){
          if(!orbEdit||request.orb||rateEdit||seekPh!==undefined||changeM||Object.keys(request).some(k=>!['id','version','model'].includes(k))||(!orbEdit.kind&&!spec.orb))
            throw new P3ToolError('unsupported','请指定轨道或教学几何。')
          const q=orbital.parse({...initialOrb,...spec.orb,...orbEdit})
          if(orbEdit.kind&&/^[3-8]s$/.test(q.kind)&&orbEdit.level===undefined&&spec.orb?.kind!==q.kind)q.level=.01
          if(q.nuclearCharge!==undefined&&!/^\d/.test(q.kind)){
            if(orbEdit.nuclearCharge!==undefined)throw new P3ToolError('unsupported','核电荷仅适用于单电子解析轨道')
            delete q.nuclearCharge
          }
          if(q.kind==='cube'||q.hash||q.field)throw new P3ToolError('unsupported','计算文件需教师本地绑定')
          if(geometry(q.kind)&&['level','flip','density','offset','plane','nodes'].some(k=>k in orbEdit))throw new P3ToolError('unsupported','几何示意没有量化场')
          spec.orb=q
          const title='电子结构 · '+names[q.kind]
          const summary=describe(q)+(geometry(q.kind)?'':' · '+q.plane+' 切片 · 峰值的 '+Math.round(q.level*100)+'% · '+(q.density?'平方场':q.flip?'整体反号':'原相位'))
          const note={id:spec.id,title,kind:'observation' as const,text:JSON.stringify(spec),references:[],evidence:[],revisions:[]}
          const document=executeSceneCommands(createSceneHistory(state.document),[{type:'note.upsert',note}]).document
          const output:JsonObject={noteId:note.id,title,summary,nativeReport:summary}
          const evidence:EvidenceItem[]=[{id:'plot-'+ctx.nodeId,kind:'view',title,summary,data:output}]
          return {tool:'chart.plot',title,summary,output,evidence,reviewItems:[reviewItem('item-'+ctx.nodeId,'viewLayoutChange',[])],
            artifact:artifact(ctx.nodeId,'chart.plot','view',title,summary,evidence),document,presentation:state.presentation}
        }
        if(orbEdit||request.orb)throw new P3ToolError('unsupported','需要电子结构画布')
        if(rateEdit){
          if(spec.model!=='rates'||input.kinetics||seekPh!==undefined||changeM||(!input.model&&!previous?.kinetics))throw new P3ToolError('unsupported','请先建立动力学模型')
          spec.kinetics={...rateDefaults,...spec.kinetics,...rateEdit}
          if(rateEdit.duration!==undefined&&rateEdit.time===undefined)spec.kinetics.time=Math.min(spec.kinetics.time,rateEdit.duration)
          if(rateEdit.kind&&!rateEdit.unit)spec.kinetics.unit=rateUnits[rateEdit.kind]
        }
        if(changeM){
          const mix=previous?.mix
          if(!previous?.link||!mix||!input.id||input.mix||input.append||input.model||seekPh!==undefined||
             mix.doses.filter(d=>d.reagent===changeM.reagent&&d.ml>0).length!==1||
             mix.doses.some(d=>d.reagent===changeM.reagent&&!d.ml))
            throw new P3ToolError('unsupported','修改浓度需要唯一的已知体积试剂，请核对当前图中投料。')
          spec.mix={...mix,doses:mix.doses.map(d=>d.reagent===changeM.reagent?{...d,mmol:d.ml*changeM.M}:d)}
        }
        if(seekPh!==undefined){
          if(!spec.mix||!spec.link||spec.model!=='solution'||input.append)throw new P3ToolError('unsupported','请先建立滴定联动图。')
          const hits=candidates(series(spec.mix),seekPh)
          if(hits.length!==1||hits[0]!.end!==undefined)throw new P3ToolError('unsupported',hits.length?'反查不唯一，请指定体积':'滴定范围内达不到该 pH')
          spec.link={...spec.link,ml:hits[0]!.ml}
        }
        if(input.append&&spec.link)throw new P3ToolError('unsupported','联动中请指定滴加体积，或重新给出完整投料。')
        if(input.append&&previous?.mix){
          spec.mix={...previous.mix,doses:[...previous.mix.doses,input.append]}
          delete spec.append
          spec.logX=false;spec.logY=false;spec.hidden=[]
        }
        const p=makePlot(spec,ctx.signal)
        const note={id:spec.id,title:p.title,kind:'observation' as const,text:JSON.stringify(spec),references:[],evidence:[],revisions:[]}
        const document=executeSceneCommands(createSceneHistory(state.document),[{type:'note.upsert',note}]).document
        const visible=p.names.filter((_,i)=>!spec.hidden?.includes(i))
        const hiddenNames=p.names.filter((_,i)=>spec.hidden?.includes(i))
        const result=p.snapshot
        const priorMix=input.append?previous?.mix:undefined
        const original=priorMix&&result?equilibrium(priorMix):undefined
        const compareComplex=!!(original?.totals.Ag&&!original.totals.N&&result?.totals.N)
        const report=result?(changeM?('已设置 '+changeM.reagent+' 投料浓度 '+changeM.M+' mol/L。\n'):'')+(spec.link?'滴定联动 · 分布横轴 '+(spec.link.axis==='volume'?'滴加体积':'pH')+' · 已滴加 '+Number(spec.link.ml.toPrecision(7))+' mL。\n':'')+equilibriumReport(result,compareComplex&&priorMix?equilibrium(priorMix,90,true):original,compareComplex?original:undefined):undefined
        const summary=(result?(p.difference??'')+' · 本机联立平衡 · pH '+result.pH.toPrecision(6)+'，主导 '+result.ions.slice(0,4).map(v=>v.name+' '+v.c.toPrecision(4)+' M').join('、')+
          (result.solidName?'，剩余 '+result.solidName+' '+result.solidMol.toPrecision(5)+' mol':'')+'，归一残差 '+result.residual.toExponential(2)+'。'+(p.warning??''):'')+p.title+' · 本机已生成图表草稿，显示 '+visible.join('、')+
          (hiddenNames.length?'，已隐藏 '+hiddenNames.join('、')+'（保留数据，不重新归一化）':'')+
          ' · 横轴 '+p.rows[0]!.x+'–'+p.rows.at(-1)!.x+(spec.logX?' 对数':' 线性')+
          ' · 纵轴'+(spec.logY?'对数':'线性')+' · '+p.rows.length+' 点 · '+p.source
        const output:JsonObject={...(p.expression?{nativeReport:summary+'\n'+expressionReport(p,spec.hidden)}:{}),...(spec.kinetics?{nativeReport:p.source}:{}),...(result?{nativeReport:(report??'')+(spec.link?'':'\n可见曲线：'+visible.join('、')),equilibrium:JSON.parse(JSON.stringify(result)),warning:p.warning??''}:{}),noteId:note.id,title:p.title,summary,markers:p.markers,series:[...p.names],visible,hiddenNames,hidden:spec.hidden??[]}
        const evidence:EvidenceItem[]=[{id:'plot-'+ctx.nodeId,kind:'view',title:p.title,summary,data:output}]
        return {tool:'chart.plot',title:p.title,summary,output,evidence,reviewItems:[reviewItem('item-'+ctx.nodeId,'viewLayoutChange',[])],
         artifact:artifact(ctx.nodeId,'chart.plot','view',p.title,summary,evidence),document,presentation:state.presentation}
      }
      case 'view.update': return this.updateView(args, ctx)
      case 'annotation.add': return this.addAnnotation(args, ctx)
      case 'teaching.explain': return this.explain(args, ctx)
      case 'reaction.find': return this.findReaction(args, ctx)
      case 'reaction.play': return this.playReaction(args, ctx)
      case 'reaction.compare': return this.compareReactions(args, ctx)
      case 'reaction.control': return this.controlReaction(args, ctx)
      case 'reaction.status': return this.readReactionStatus(args, ctx)
      case 'experiment.catalog': return this.catalogExperiments(args)
      case 'experiment.inspect': return this.inspectExperiment(args)
      case 'experiment.open': return this.openExperiment(args)
      case 'experiment.prepare': return this.prepareExperiment(args, ctx)
      case 'experiment.run': return this.runExperiment(args, ctx)
      case 'experiment.control': return this.controlExperiment(args, ctx)
      case 'experiment.compare': return this.compareExperiment(args, ctx)
    }
  }

  private async createMoleculeFromStructure(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    return this.createMolecule({
      name: String(args.name), structure: String(args.structure), format: args.format as InputFormat,
      ...(typeof args.expectedFormula === 'string' ? { expectedFormula: args.expectedFormula } : {}),
      conformerCount: typeof args.conformerCount === 'number' ? args.conformerCount : 1,
      selectedConformerIndex: typeof args.selectedConformerIndex === 'number' ? args.selectedConformerIndex : 0,
      slot: typeof args.slot === 'string' ? args.slot as 'left' | 'right' | 'auto' : 'auto',
      limitations: [
        '本机 RDKit 已检查结构并计算构象，但没有权威来源证明此结构与教师名称对应。',
        'ETKDG/力场生成的是计算构象，不代表实验测定坐标。',
        '结构、来源和名称均保持待教师审核。',
      ],
    }, ctx)
  }

  private async createMoleculeFromPubChem(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    if (!this.allowExternalResearch()) throw new P3ToolError('permission', '当前设置未启用公开化学数据库查询；本机资源与给定结构输入仍可使用。')
    if (!this.pubchemLookup) throw new P3ToolError('unavailable', '固定 PubChem 适配器未连接；没有发出外部请求。')
    const alias = args.queryKind === 'name' ? publicName(String(args.name || args.query)) : undefined
    const lookupName = alias && alias.zh === String(args.query).trim() ? alias.name : String(args.query)
    let response: PubChemLookupResponse
    try {
      response = await this.pubchemLookup({ kind: args.queryKind as 'name' | 'cid' | 'inchikey', value: lookupName })
    } catch (error) {
      if (ctx.signal.aborted) throw new P3ToolError('permission', '任务已取消；公开结构请求没有继续。')
      throw new P3ToolError('unavailable', error instanceof Error ? error.message : '固定 PubChem 适配器暂不可用。')
    }
    if (ctx.signal.aborted) throw new P3ToolError('permission', '任务已取消；公开结构结果已丢弃。')
    if (!response.ok) {
      const code = response.code === 'not-found' ? 'not-found' : response.code === 'ambiguous' ? 'ambiguous' : 'unavailable'
      throw new P3ToolError(code, response.message || 'PubChem 未返回唯一可用结构记录。')
    }
    const parsed = pubChemRecordSchema.safeParse(response.value)
    if (!parsed.success) throw new P3ToolError('unavailable', 'PubChem 记录字段不完整或格式异常，未采纳。')
    const record: PubChemLookupResult = parsed.data
    if (args.queryKind === 'cid') {
      if (!/^[1-9]\d{0,8}$/.test(String(args.query))) throw new P3ToolError('invalid-argument', 'PubChem CID 必须是正整数。')
      if (Number(args.query) !== record.compound.cid) throw new P3ToolError('unavailable', 'PubChem 返回的 CID 与请求标识不一致，未采纳。')
    }
    if (args.queryKind === 'inchikey') {
      const requestedKey = String(args.query).toUpperCase()
      if (!/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/.test(requestedKey)) throw new P3ToolError('invalid-argument', 'InChIKey 格式无效。')
      if (requestedKey !== record.compound.inchiKey.toUpperCase()) throw new P3ToolError('unavailable', 'PubChem 返回的 InChIKey 与请求标识不一致，未采纳。')
    }
    if (record.citation.url !== `https://pubchem.ncbi.nlm.nih.gov/compound/${record.compound.cid}` ||
      record.citation.identifier !== `CID ${record.compound.cid}`) {
      throw new P3ToolError('unavailable', 'PubChem CID 与固定来源记录不一致，未采纳。')
    }
    const local = localizationIndex['mol-' + record.compound.inchiKey.toLowerCase()]
    const trusted = local?.sourceUrl === record.citation.url && local.classroom &&
      (local.state === 'source-confirmed' || local.state === 'retained')
    const nameBasis = (name: string) => {
      const key = normalizedDatabaseName(name)
      if (key && key === normalizedDatabaseName(record.compound.iupacName)) return '检索名称与 PubChem IUPAC 名称规范化后完全匹配'
      if (record.compound.matchedSynonym && key === normalizedDatabaseName(record.compound.matchedSynonym))
        return '检索名称与同一 PubChem CID 的同义词记录匹配'
      if (trusted && [local.zh, local.englishName, local.systematic, ...local.aliases]
        .some(n => n && normalizedDatabaseName(n) === key)) return '本机课堂名称表与 PubChem CID、InChIKey 一致'
      return ''
    }
    const queryBasis = args.queryKind === 'cid' ? 'PubChem CID 精确匹配'
      : args.queryKind === 'inchikey' ? 'PubChem InChIKey 精确匹配' : nameBasis(lookupName)
    const suppliedTitle = typeof args.name === 'string' ? args.name : alias?.zh ?? ''
    const translated = alias && alias.zh === suppliedTitle && normalizedDatabaseName(alias.name) === normalizedDatabaseName(lookupName)
      && Boolean(queryBasis) && Boolean(record.compound.matchedSynonym) ? alias : undefined
    const titleVerified = !!translated || !suppliedTitle || Boolean(nameBasis(suppliedTitle))
    const identityVerified = Boolean(queryBasis && titleVerified)
    const requestedNameAliasVerified = args.queryKind === 'name' && identityVerified
    const identityVerificationBasis = !titleVerified ? '拟用名称与数据库记录的对应关系未核实'
      : translated ? translated.basis + '；' + queryBasis : queryBasis || '名称返回单条记录，但没有可核实的名称对应依据'
    return this.createMolecule({
      name: (titleVerified && suppliedTitle) || record.compound.iupacName || ('PubChem CID ' + record.compound.cid),
      structure: record.compound.smiles, format: 'smiles', expectedFormula: record.compound.formula,
      conformerCount: 1, selectedConformerIndex: 0,
      slot: typeof args.slot === 'string' ? args.slot as 'left' | 'right' | 'auto' : 'auto',
      sourceRecordResolved: true,
      identityVerified,
      identityVerificationBasis,
      requestedNameAliasVerified,
      lookupTerm: lookupName,
      source: record,
      limitations: [
        `来源记录为 PubChem ${record.citation.identifier}，检索词“${lookupName}”；本机已复核分子式、净电荷、立体中心及构象输入。`,
        identityVerificationBasis + (identityVerified ? '。' : '，需进一步核实。'),
        'ETKDG/力场构象是计算模型，不代表实验测定坐标。',
        '结构不会写入内置资源库；当前对象保持待教师审核。',
      ],
    }, ctx)
  }

  private async editMoleculeStructure(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    const state = this.state
    const structure = viewAndStructure(state, { structureRef: String(args.structureRef) })
    if (structure.kind !== 'molecule' || !structure.snapshot) {
      throw new P3ToolError('unsupported', '当前结构没有可编辑的嵌入式分子快照；为保护原生资源，Agent 只编辑自己创建或已导入到工程的 SDF 分子。')
    }
    const operations = args.operations as StructureEditOperation[]
    let edited
    try {
      edited = await editNativeStructure({ structure: structure.snapshot.data, format: 'sdf' }, operations, ctx.signal)
    } catch (error) {
      if (ctx.signal.aborted) throw new P3ToolError('permission', '结构编辑已取消；隔离草稿未替换。')
      throw new P3ToolError('unavailable', error instanceof Error ? error.message : '本机结构编辑服务暂不可用；原结构未改变。')
    }
    if (!edited.validation.valid || !edited.validation.normalized || !edited.validation.properties) {
      const diagnostic = edited.validation.diagnostics.find(item => item.severity === 'error')
      throw new P3ToolError('invalid-argument', diagnostic?.message ?? '编辑后的结构未通过本机 RDKit 校验；原结构未改变。')
    }
    const expectedFormula = typeof args.expectedFormula === 'string' ? args.expectedFormula : undefined
    if (expectedFormula && expectedFormula !== edited.validation.properties.formula) {
      throw new P3ToolError('invalid-argument', `分子式不一致：教师要求 ${expectedFormula}，RDKit 校验结果为 ${edited.validation.properties.formula}；原结构未改变。`)
    }
    let built
    try {
      built = await buildNativeMolecule({
        structure: edited.validation.normalized.molfile, format: 'molfile', expectedFormula,
        conformerCount: typeof args.conformerCount === 'number' ? args.conformerCount : 1,
        selectedConformerIndex: typeof args.selectedConformerIndex === 'number' ? args.selectedConformerIndex : 0,
      }, ctx.signal)
    } catch (error) {
      if (ctx.signal.aborted) throw new P3ToolError('permission', '新构象生成已取消；原隔离结构保持不变。')
      throw new P3ToolError('unavailable', error instanceof Error ? error.message : '编辑后结构的本机构象生成失败；原隔离结构保持不变。')
    }
    if (!built.validation.valid || !built.validation.normalized || !built.validation.properties) {
      throw new P3ToolError('invalid-argument', '编辑后构象未通过最终结构校验；原隔离结构保持不变。')
    }
    const properties = built.validation.properties
    const normalized = built.validation.normalized
    const nextRevision = (structure.revision ?? 0) + 1
    const sourceToSdf = edited.source_to_edited.map(index => index === null ? null : built.job.atom_mapping?.source_to_sdf[index] ?? null)
    const nextSourceId = `local-agent-edit:${structure.id}:r${nextRevision}`
    const nextStructure: typeof structure = {
      ...structure, sourceId: nextSourceId, sourceRevision: `rdkit:${built.validation.api_version}:r${nextRevision}`,
      revision: nextRevision,
      snapshot: {
        format: 'sdf', data: built.conformer.sdf, formula: properties.formula,
        name: structure.title, normalizedSmiles: normalized.canonical_smiles,
      },
      provenance: {
        origin: 'computed', citation: `本机 RDKit 结构编辑；基础对象 ${structure.title} · 原来源 ${structure.provenance?.citation ?? structure.sourceId}`,
        ...(structure.provenance?.sourceUrl ? { sourceUrl: structure.provenance.sourceUrl } : {}),
        method: `RDKit ${built.validation.api_version} · ETKDGv3 · ${built.conformer.method} · structure edit r${nextRevision}`,
        limitations: [...(structure.provenance?.limitations ?? []), '这是按明确原子/键操作生成的派生结构；基础资源来源不等于已核实修改后物质身份。', '受影响旧测量保留为历史记录并因结构修订失效，需在新结构上重算。'],
        reviewStatus: 'unreviewed',
      },
    }
    const staleMeasurementIds = state.document.measurements.filter(item => item.structureId === structure.id).map(item => item.id)
    const nextViews = state.document.views.filter(view => view.structureId === structure.id).map(view => ({
      ...view,
      selection: view.selection.flatMap(id => {
        const index = /^atom:(\d+)$/.exec(id)?.[1]
        const mapped = index === undefined ? undefined : sourceToSdf[Number(index)]
        return mapped === null || mapped === undefined ? [] : [`atom:${mapped}`]
      }),
      hidden: view.hidden.flatMap(id => {
        const index = /^atom:(\d+)$/.exec(id)?.[1]
        const mapped = index === undefined ? undefined : sourceToSdf[Number(index)]
        return mapped === null || mapped === undefined ? [] : [`atom:${mapped}`]
      }),
    }))
    const commands: SceneCommand[] = [{ type: 'structure.replace', structure: nextStructure }, ...nextViews.map(view => ({ type: 'view.set' as const, view }))]
    const nextDocument = executeSceneCommands(createSceneHistory(state.document), commands).document
    const output: JsonObject = {
      structureId: structure.id, sourceId: nextSourceId, sourceRevision: nextStructure.sourceRevision ?? '',
      ...selectionSummary({ kind: 'molecule', format: 'sdf', data: built.conformer.sdf }),
      title: nextStructure.title, formula: properties.formula, canonicalSmiles: normalized.canonical_smiles,
      atomMapping: sourceToSdf as unknown as JsonValue, staleMeasurementIds,
      conformerCandidates: built.job.conformers.map(item => ({ index: item.index, energy: item.energy, relativeEnergy: item.relative_energy, energyUnit: item.energy_unit, method: item.method, converged: item.converged ?? false })) as unknown as JsonValue,
      selectedConformerIndex: built.selectedConformerIndex, forceField: built.conformer.method,
      assignedStereocenters: properties.assigned_stereocenters,
      unassignedStereocenters: properties.unassigned_stereocenters,
      stereochemistryPreserved: built.job.stereochemistry_preserved === true,
      replacedWorkingCopyOnly: true,
    }
    const evidence: EvidenceItem[] = [{ id: `molecule-edit-${ctx.nodeId}`, kind: 'resource', title: `${structure.title} · 结构修订 ${nextRevision}`, summary: '原子/键修改已经过本机 RDKit 校验并重新生成 SDF；旧测量需要重算。', data: output }]
    const changes = [
      { collection: 'structures' as const, id: structure.id, op: 'set' as const, value: nextStructure, replaceExisting: true },
      ...nextViews.map(view => ({ collection: 'views' as const, id: view.id, op: 'set' as const, value: view })),
    ]
    return {
      tool: 'molecule.edit_structure', title: '编辑并重校验分子结构',
      summary: `已在隔离工作副本中完成 ${operations.length} 项结构编辑，RDKit 校验通过；${staleMeasurementIds.length ? `${staleMeasurementIds.length} 条旧测量已标记为需重算` : '没有旧测量需要失效'}`,
      output, evidence, reviewItems: [reviewItem(`item-${ctx.nodeId}`, 'structureChange', changes)],
      artifact: artifact(ctx.nodeId, 'molecule.edit_structure', 'resource', `${structure.title} · 修订 ${nextRevision}`, '结构修改通过本机 RDKit 与构象校验。', evidence),
      document: nextDocument, presentation: state.presentation,
    }
  }

  private async createMolecule(input: {
    name: string; structure: string; format: InputFormat; expectedFormula?: string; slot: 'left' | 'right' | 'auto'
    conformerCount?: number; selectedConformerIndex?: number
    sourceRecordResolved?: boolean; identityVerified?: boolean; identityVerificationBasis?: string
    requestedNameAliasVerified?: boolean; lookupTerm?: string; source?: PubChemLookupResult; limitations: string[]
  }, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    let built
    try {
      built = await buildNativeMolecule({
        structure: input.structure, format: input.format,
        ...(input.expectedFormula ? { expectedFormula: input.expectedFormula } : {}),
        conformerCount: input.conformerCount ?? 1, selectedConformerIndex: input.selectedConformerIndex ?? 0,
      }, ctx.signal)
    } catch (error) {
      if (ctx.signal.aborted) throw new P3ToolError('permission', '分子构建已取消；未创建草稿结构。')
      const message = error instanceof Error ? error.message : '本机 RDKit/构象引擎未完成。'
      if (error instanceof ApiRequestError && (error.status === 0 || error.status === 429 || error.status >= 500)) {
        throw new P3ToolError('unavailable', message)
      }
      if (/分子式不一致|未指定的立体中心|结构校验未通过|SDF 含多个/.test(message)) {
        throw new P3ToolError('invalid-argument', message)
      }
      throw new P3ToolError('unsupported', message)
    }
    const canonical = built.validation.normalized!.canonical_smiles
    const localKey = built.validation.normalized!.inchi_key
    if (input.source && localKey && localKey !== input.source.compound.inchiKey)
      throw new P3ToolError('invalid-argument', '本机结构与来源记录的 InChIKey 不相符，未加入画布。')
    if (input.source && !localKey)
      throw new P3ToolError('unsupported', '本机未能复核来源结构的标准 InChIKey，未加入画布。')
    const existing = this.state.document.structures.find(item => item.kind === 'molecule' && item.snapshot?.normalizedSmiles === canonical)
    const structureId = existing?.id ?? `molecule-${crypto.randomUUID()}`
    const sourceId = existing?.sourceId ?? `local-agent:${crypto.randomUUID()}`
    const currentView = existing && this.state.document.views.find(view => view.structureId === existing.id)
    const slot = currentView?.id ?? this.pickSlot(this.state.document, input.slot)
    const structure = existing ?? {
      id: structureId, sourceId, kind: 'molecule' as const, title: input.name.slice(0, 160),
      sourceRevision: `rdkit:${built.validation.api_version}`,
      snapshot: { format: 'sdf' as const, data: built.conformer.sdf, formula: built.validation.properties!.formula, name: input.name.slice(0, 160), normalizedSmiles: canonical },
      provenance: {
        origin: 'computed' as const,
        ...(input.source ? { sourceId: `pubchem-cid-${input.source.compound.cid}`, citation: `${input.source.citation.title} · ${input.source.citation.identifier} · InChIKey ${input.source.compound.inchiKey}`, sourceUrl: input.source.citation.url } :
          { citation: '结构输入由 AI 任务提交；未提供权威结构身份来源。' }),
        method: `RDKit ${built.validation.api_version} · ETKDGv3 · ${built.conformer.method}`,
        limitations: input.limitations,
        reviewStatus: 'unreviewed' as const,
      },
    }
    const commands: SceneCommand[] = []
    if (!existing) commands.push({ type: 'structure.add', structure })
    if (!currentView) commands.push({ type: 'view.set', view: { id: slot, structureId, selection: [], hidden: [] } })
    const nextDocument = commands.length ? executeSceneCommands(createSceneHistory(this.state.document), commands).document : this.state.document
    const view = nextDocument.views.find(item => item.structureId === structureId)
    const output: JsonObject = {
      structureId, sourceId, viewId: view?.id ?? null, title: structure.title,
      ...(structure.snapshot?.format === 'sdf' ? selectionSummary({ kind: 'molecule', format: 'sdf', data: structure.snapshot.data }) : {}),
      formula: built.validation.properties!.formula, canonicalSmiles: canonical,
      charge: built.validation.properties!.net_charge,
      assignedStereocenters: built.validation.properties!.assigned_stereocenters,
      unassignedStereocenters: built.validation.properties!.unassigned_stereocenters,
      forceField: built.conformer.method, rdkitVersion: built.job.metadata?.rdkit_version ?? built.validation.api_version,
      conformerConverged: built.conformer.converged ?? false,
      ...(localKey ? { computedInchiKey: localKey } : {}),
      selectedConformerIndex: built.selectedConformerIndex,
      conformers: built.job.conformers.map(item => ({ index: item.index, energy: item.energy, relativeEnergy: item.relative_energy, energyUnit: item.energy_unit, method: item.method, converged: item.converged ?? false })) as unknown as JsonValue,
      diagnostics: built.validation.diagnostics.map(item => ({ code: item.code, severity: item.severity, message: item.message })) as unknown as JsonValue,
      stereochemistryPreserved: built.job.stereochemistry_preserved === true,
      sourceRecordResolved: Boolean(input.sourceRecordResolved && (!existing || existing.provenance?.sourceId === `pubchem-cid-${input.source?.compound.cid}`)),
      identityVerified: input.identityVerified === true,
      ...(input.identityVerificationBasis ? { identityVerificationBasis: input.identityVerificationBasis } : {}),
      requestedNameAliasVerified: input.requestedNameAliasVerified === true,
      reviewStatus: existing?.provenance?.reviewStatus ?? 'unreviewed',
      reused: Boolean(existing), slot,
      ...(input.source ? { pubchem: {
        cid: input.source.compound.cid, inchiKey: input.source.compound.inchiKey, url: input.source.citation.url,
        identifier: input.source.citation.identifier, iupacName: input.source.compound.iupacName,
        lookupTerm: input.lookupTerm ?? '', identityVerificationBasis: input.identityVerificationBasis ?? '未核实',
      } as unknown as JsonObject } : {}),
    }
    const evidence: EvidenceItem[] = [
      { id: `molecule-${ctx.nodeId}`, kind: 'resource', title: `${structure.title} · ${built.validation.properties!.formula}`, summary: existing ? '复用草稿中规范结构相同的对象' : '本机 RDKit 校验与构象生成完成；教师审核前仅在隔离草稿中', data: output },
      ...(input.source ? [{ id: `source-${ctx.nodeId}`, kind: 'resource' as const, title: `PubChem · CID ${input.source.compound.cid}`, summary: `${input.identityVerificationBasis ?? '数据库身份未核实'} · InChIKey ${input.source.compound.inchiKey}${input.requestedNameAliasVerified ? '' : ' · 检索名称对应仍待判断'}`, data: { url: input.source.citation.url, identifier: input.source.citation.identifier, iupacName: input.source.compound.iupacName, formula: input.source.compound.formula, inchiKey: input.source.compound.inchiKey, identityVerified: input.identityVerified === true, identityVerificationBasis: input.identityVerificationBasis ?? '未核实', requestedNameAliasVerified: input.requestedNameAliasVerified === true, retrievedAt: input.source.citation.retrievedAt } }] : []),
    ]
    const changes = [
      ...(existing ? [] : [{ collection: 'structures' as const, id: structureId, op: 'set' as const, value: structure }]),
      ...(view && !currentView ? [{ collection: 'views' as const, id: view.id, op: 'set' as const, value: view }] : []),
    ]
    const summary = existing ? `复用 ${structure.title}，没有创建重复结构` : `已将 ${structure.title} 的本机计算构象（候选 ${built.selectedConformerIndex + 1}）加入${slot === 'left' ? '左侧' : '右侧'}隔离草稿`
    return {
      tool: input.source ? 'molecule.create_from_pubchem' : 'molecule.create_from_structure',
      title: input.source ? '从获准 PubChem 记录创建分子' : '校验并创建原生分子', summary, output, evidence,
      reviewItems: changes.length ? [reviewItem(`item-${ctx.nodeId}`, 'structureChange', changes)] : [],
      artifact: artifact(ctx.nodeId, input.source ? 'molecule.create_from_pubchem' : 'molecule.create_from_structure', 'resource', structure.title, summary, evidence),
      document: nextDocument, presentation: this.state.presentation,
    }
  }

  private async searchResources(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    const query = typeof args.query === 'string' ? args.query : ''
    const requestedKind = typeof args.kind === 'string' ? args.kind : undefined
    const kind = requestedKind && requestedKind !== 'any' ? requestedKind : undefined
    const limit = typeof args.limit === 'number' ? args.limit : 8
    const records = (await this.sources()).filter(record => modelAvailable(record) && (!kind || record.kind === kind)
      && (!query || sourceMatches(record, query)))
      .sort((a, b) => Number(sourceExact(b, query)) - Number(sourceExact(a, query))).slice(0, limit)
    const results = records.map(record => ({
      sourceId: record.id, name: record.name, formula: record.formula, kind: record.kind,
      category: record.category, review: record.review, limitation: record.limitation.slice(0, 240),
      references: record.references.slice(0, 2).map(reference => reference.label.slice(0, 240)),
    }))
    const output: JsonObject = { query, kind: requestedKind ?? 'any', results: results as unknown as JsonObject[] }
    const evidence: EvidenceItem[] = [{ id: `search-${ctx.nodeId}`, kind: 'resource', title: '本机候选资源', summary: `${results.length} 条可加载结果`, data: results as unknown as JsonObject[] }]
    return { tool: 'resource.search', title: '检索本机资源', summary: results.length ? `找到 ${results.length} 条本机资源` : '没有匹配的本机资源', output, evidence, reviewItems: [] }
  }

  private async addStructure(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    // A generated SDF lives in the working document, not the library index.
    const generated = this.state.document.structures.find(s => s.sourceId===args.sourceId && s.sourceId.startsWith('local-agent:') && s.snapshot?.format==='sdf')
    if (generated && generated.snapshot && !args.query) {
      const visible = this.state.document.views.find(v=>v.structureId===generated.id)
      if (visible && (!args.slot || args.slot==='auto' || args.slot===visible.id)) {
        return { tool:'scene.add_structure', title:'复用当前计算构象', summary:'已在当前视图中，保留原结构及来源。',
          output:{ structureId:generated.id,viewId:visible.id,sourceId:generated.sourceId,reused:true,
            ...selectionSummary({kind:'molecule',format:'sdf',data:generated.snapshot.data}) }, evidence:[],reviewItems:[] }
      }
    }
    const requestedSlot = typeof args.slot === 'string' ? args.slot as 'left' | 'right' | 'auto' : 'auto'
    const record = await this.resolveSource(typeof args.sourceId === 'string' ? args.sourceId : undefined, typeof args.query === 'string' ? args.query : undefined)
    const model = await this.load(record, ctx.signal)
    if (model.kind !== record.kind) throw new P3ToolError('unavailable', `资源“${record.name}”的模型类型与资料记录不一致。`)
    const current = this.state
    const existing = current.document.structures.find(item => item.sourceId === record.id)
    let nextDocument = current.document
    const nextPresentation = current.presentation
    const commands: SceneCommand[] = []
    let structureId: string
    let slot: string
    let reused = false
    if (existing) {
      reused = true
      structureId = existing.id
      const existingView = current.document.views.find(view => view.structureId === structureId)
      slot = existingView?.id ?? this.pickSlot(current.document, requestedSlot)
      if (!existingView) commands.push({ type: 'view.set', view: { id: slot, structureId } })
    } else {
      structureId = crypto.randomUUID()
      slot = this.pickSlot(current.document, requestedSlot)
      commands.push({ type: 'structure.add', structure: {
        id: structureId, sourceId: record.id, sourceRevision: record.revision, kind: record.kind,
        title: record.name.slice(0, 160), provenance: provenanceFor(record),
      } })
      commands.push({ type: 'view.set', view: { id: slot, structureId, selection: [], hidden: [] } })
    }
    if (commands.length) nextDocument = executeSceneCommands(createSceneHistory(current.document), commands).document
    const structure = nextDocument.structures.find(item => item.id === structureId)!
    const view = nextDocument.views.find(item => item.id === slot)
    const output: JsonObject = {
      structureId, sourceId: record.id, title: structure.title, kind: structure.kind, formula: record.formula, slot,
      reused, viewId: view?.id ?? null,
      ...selectionSummary(structure.snapshot ? (await this.loadStructureModel(structure, ctx.signal)).model : model, view?.crystalSupercell?.[0] ?? 1),
      sourceRevision: record.revision, provenanceCitation: provenanceFor(record).citation ?? '',
    }
    const evidence: EvidenceItem[] = [{ id: `resource-${ctx.nodeId}`, kind: 'resource', title: `${record.name} · ${record.formula}`, summary: `${record.category} · ${record.review}`, data: output }]
    const reviewItems = commands.length ? [reviewItem(`item-${ctx.nodeId}`, 'structureChange', [
      { collection: 'structures', id: structureId, op: 'set', value: structure },
      ...(view ? [{ collection: 'views' as const, id: view.id, op: 'set' as const, value: view }] : []),
    ])] : []
    const summary = reused ? `复用草稿中已有结构 ${structure.title}` : `加载真实结构 ${structure.title} 到${slot === 'left' ? '左侧' : '右侧'}视图`
    return { tool: 'scene.add_structure', title: '加入真实结构', summary, output, evidence, reviewItems,
      artifact: artifact(ctx.nodeId, 'scene.add_structure', 'resource', `${structure.title}`, summary, evidence), document: nextDocument, presentation: nextPresentation }
  }

  private pickSlot(document: SceneDocument, requested: 'left' | 'right' | 'auto'): string {
    if (requested === 'left' || requested === 'right') return requested
    if (!document.views.some(view => view.id === 'left')) return 'left'
    if (!document.views.some(view => view.id === 'right')) return 'right'
    throw new P3ToolError('ambiguous', '草稿的左右视图均已占用；请明确 slot=left 或 right 以替换，不会静默覆盖。')
  }

  private async measureAngle(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    const state = this.state
    const structure = viewAndStructure(state, { structureId: args.structureId as string | undefined, structureRef: args.structureRef as string | undefined })
    const { model, revision } = await this.loadStructureModel(structure, ctx.signal)
    if (structure.kind !== 'molecule' || model.kind !== 'molecule') throw new P3ToolError('unsupported', '键角工具仅用于分子结构；晶体请使用周期距离。')
    const points = moleculePoints(model)
    const selected = (args.points as string[]).map(label => points.find(point => point.label.replace(/\s+/g, '') === label.replace(/\s+/g, '') || point.id === label.trim()))
    if (selected.some(point => !point)) throw new P3ToolError('invalid-argument', '选点标签不在当前结构中；不会猜测原子。', points.slice(0, 12).map(point => point.label))
    const chosen = checkedVertex(model, structure.sourceId, points, selected as ParsedPoint[])
    const measured = measureGeometry('angle', chosen.map(point => point.position))
    if (!measured.ok) throw new P3ToolError('unsupported', measured.code === 'degenerate' ? '所选三点共线/退化，无法计算键角。' : '所选坐标不可用于键角计算。')
    const method = '笛卡尔三点夹角 · 第二点为顶点'
    const candidate = {
      id: `ai-${ctx.taskId}-${ctx.nodeId}`, structureId: structure.id, structureRevision: structure.revision,
      kind: 'angle' as const, pointIds: chosen.map(point => point.id), coordinates: chosen.map(point => point.position),
      value: measured.value, unit: '°' as const, coordinateMode: 'cartesian' as const, method,
    }
    const equivalent = findEquivalentAgentMeasurement(state.document.measurements, candidate)
    const measurement = equivalent ?? candidate
    let nextDocument = state.document
    if (!equivalent) nextDocument = executeSceneCommands(createSceneHistory(state.document), [{ type: 'measurement.upsert', measurement }]).document
    const output: JsonObject = {
      measurementId: measurement.id, structureId: structure.id, structureTitle: structure.title, kind: 'angle',
      value: measurement.value, unit: measurement.unit, method, pointLabels: chosen.map(point => point.label), pointIds: measurement.pointIds,
      coordinates: measurement.coordinates as unknown as JsonObject, reused: Boolean(equivalent),
      source: { sourceId: structure.sourceId, title: structure.title, recordRevision: revision },
    }
    const evidence: EvidenceItem[] = [{ id: `measure-${ctx.nodeId}`, kind: 'measurement', title: `${structure.title} 键角 · ${chosen.map(point => point.element).join('–')}`, summary: `${measurement.value.toFixed(4)} ${measurement.unit} · ${method}`, data: output }]
    return {
      tool: 'measurement.angle', title: '本机键角测量', summary: `${structure.title} ${chosen.map(point => point.label).join('–')} = ${measurement.value.toFixed(4)}°`,
      output, evidence, reviewItems: equivalent ? [] : [reviewItem(`item-${ctx.nodeId}`, 'computedResult', [{ collection: 'measurements', id: measurement.id, op: 'set', value: measurement }])],
      artifact: artifact(ctx.nodeId, 'measurement.angle', 'measurement', `${structure.title} · 键角`, `${measurement.value.toFixed(4)}° · ${method}`, evidence),
      document: nextDocument, presentation: state.presentation,
    }
  }

  private async measureDistance(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    const state = this.state
    const structure = viewAndStructure(state, { structureId: args.structureId as string | undefined, structureRef: args.structureRef as string | undefined })
    const { model, revision } = await this.loadStructureModel(structure, ctx.signal)
    const view = viewForStructure(state, structure.id, typeof args.viewId === 'string' ? args.viewId : undefined)
    const periodic = structure.kind === 'crystal' ? args.periodic !== false : false
    const points = model.kind === 'crystal' ? crystalPoints(model, view?.crystalSupercell?.[0] ?? 1) : moleculePoints(model)
    let selection = args.points as string[]
    if (Array.isArray(args.nearestElements)) {
      if (!periodic || model.kind !== 'crystal') throw new P3ToolError('invalid-argument', '最近邻元素对需要周期晶格。')
      const [a, b] = args.nearestElements
      const sites = [...new Map(points.map(p => [p.siteId, p])).values()]
      const left = sites.filter(p => p.element === a)
      const right = sites.filter(p => p.element === b)
      if (!left.length || !right.length || left.length * right.length > 8192) {
        throw new P3ToolError('invalid-argument', '元素不存在或位点对过多，请直接指定真实标签。')
      }
      let minimum = Infinity
      for (const x of left) for (const y of right) {
        if (x.id === y.id || !x.fractional || !y.fractional) continue
        const distance = minimumImage(model.structure.cell.matrix, x.fractional, y.fractional)
        if (!distance.ok) throw new P3ToolError('unsupported', '最小镜像搜索无法验证全部位点。')
        if (distance.distance > 1e-8 && distance.distance < minimum) {
          selection = [x.label, y.label]
          minimum = distance.distance
        }
      }
      if (!Number.isFinite(minimum)) throw new P3ToolError('invalid-argument', '未找到有效的不同位点对。')
    }
    const selected = selection.map(label => points.find(point => point.label.replace(/\s+/g, '') === label.replace(/\s+/g, '') || point.id === label.trim()))
    if (selected.some(point => !point)) throw new P3ToolError('invalid-argument', '选点标签不在当前结构中；不会猜测原子。', points.slice(0, 16).map(point => point.label))
    const chosen = selected as ParsedPoint[]
    let value: number; let unit: 'Å' | '模型单位'; let method: string; let coordinateMode: SceneMeasurementMode
    if (periodic) {
      if (model.kind !== 'crystal' || !chosen[0]?.fractional || !chosen[1]?.fractional) throw new P3ToolError('unsupported', '周期最小镜像距离需要晶体位点。')
      const calculated = minimumImage(model.structure.cell.matrix, chosen[0].fractional, chosen[1].fractional)
      if (!calculated.ok) throw new P3ToolError('unsupported', `周期距离计算未通过：${calculated.code}`)
      value = calculated.distance; unit = model.structure.cell.unit === 'normalized' ? '模型单位' : 'Å'; coordinateMode = 'minimum-image'
      method = '非正交晶格最小镜像 · 精确整数搜索'
    } else {
      const calculated = measureGeometry('distance', chosen.map(point => point.position))
      if (!calculated.ok) throw new P3ToolError('unsupported', '所选坐标不可用于距离计算。')
      value = calculated.value; unit = 'Å'; coordinateMode = 'cartesian'; method = structure.kind === 'crystal' ? '所选超胞实例的笛卡尔位移' : '笛卡尔两点距离'
    }
    const candidate = {
      id: `ai-${ctx.taskId}-${ctx.nodeId}`, structureId: structure.id, structureRevision: structure.revision, kind: 'distance' as const,
      pointIds: chosen.map(point => point.id), coordinates: chosen.map(point => point.position), value, unit,
      coordinateMode, method,
    }
    const equivalent = findEquivalentAgentMeasurement(state.document.measurements, candidate)
    const measurement = equivalent ?? candidate
    let nextDocument = state.document
    if (!equivalent) nextDocument = executeSceneCommands(createSceneHistory(state.document), [{ type: 'measurement.upsert', measurement }]).document
    const output: JsonObject = {
      measurementId: measurement.id, structureId: structure.id, structureTitle: structure.title, kind: 'distance',
      value: measurement.value, unit: measurement.unit, method, coordinateMode: measurement.coordinateMode,
      pointLabels: chosen.map(point => point.label), pointIds: measurement.pointIds, coordinates: measurement.coordinates as unknown as JsonObject,
      periodic, reused: Boolean(equivalent), supercell: view?.crystalSupercell ?? null,
      source: { sourceId: structure.sourceId, title: structure.title, recordRevision: revision },
    }
    const evidence: EvidenceItem[] = [{ id: `measure-${ctx.nodeId}`, kind: 'measurement', title: `${structure.title} 距离`, summary: `${measurement.value.toFixed(4)} ${measurement.unit} · ${method}`, data: output }]
    return {
      tool: 'measurement.distance', title: periodic ? '本机周期距离测量' : '本机距离测量', summary: `${structure.title} ${chosen.map(point => point.label).join('–')} = ${measurement.value.toFixed(4)} ${measurement.unit}${periodic ? '（最小镜像）' : ''}`,
      output, evidence, reviewItems: equivalent ? [] : [reviewItem(`item-${ctx.nodeId}`, 'computedResult', [{ collection: 'measurements', id: measurement.id, op: 'set', value: measurement }])],
      artifact: artifact(ctx.nodeId, 'measurement.distance', 'measurement', `${structure.title} · ${periodic ? '周期距离' : '距离'}`, `${measurement.value.toFixed(4)} ${measurement.unit} · ${method}`, evidence),
      document: nextDocument, presentation: state.presentation,
    }
  }

  private async measureDihedral(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    const state = this.state
    const structure = viewAndStructure(state, { structureId: args.structureId as string | undefined, structureRef: args.structureRef as string | undefined })
    if (structure.kind !== 'molecule') throw new P3ToolError('unsupported', '本机二面角工具只支持分子结构，不对晶体位点猜测键连接。')
    const { model, revision } = await this.loadStructureModel(structure, ctx.signal)
    if (model.kind !== 'molecule') throw new P3ToolError('unsupported', '当前结构不是可测量的分子坐标。')
    const points = moleculePoints(model)
    const selected = (args.points as string[]).map(label => points.find(point => point.label.replace(/\s+/g, '') === label.replace(/\s+/g, '') || point.id === label.trim()))
    if (selected.some(point => !point)) throw new P3ToolError('invalid-argument', '四点中存在不属于当前分子的原子；不会猜测替代原子。', points.slice(0, 20).map(point => point.label))
    const chosen = selected as ParsedPoint[]
    if (new Set(chosen.map(point => point.id)).size !== 4) throw new P3ToolError('invalid-argument', '二面角需要四个不同的原子。')
    const measured = measureGeometry('dihedral', chosen.map(point => point.position))
    if (!measured.ok) throw new P3ToolError('unsupported', measured.code === 'degenerate' ? '所选四点形成退化几何，无法计算二面角；请重新选择。' : '所选坐标不可用于本机二面角计算。')
    const method = '笛卡尔四点有符号二面角 · 本机几何引擎'
    const candidate = {
      id: `ai-${ctx.taskId}-${ctx.nodeId}`, structureId: structure.id, structureRevision: structure.revision,
      kind: 'dihedral' as const, pointIds: chosen.map(point => point.id), coordinates: chosen.map(point => point.position),
      value: measured.value, unit: '°' as const, coordinateMode: 'cartesian' as const, method,
    }
    const equivalent = findEquivalentAgentMeasurement(state.document.measurements, candidate)
    const measurement = equivalent ?? candidate
    const nextDocument = equivalent ? state.document : executeSceneCommands(createSceneHistory(state.document), [{ type: 'measurement.upsert', measurement }]).document
    const output: JsonObject = {
      measurementId: measurement.id, structureId: structure.id, structureTitle: structure.title, kind: 'dihedral',
      value: measurement.value, unit: measurement.unit, method, pointLabels: chosen.map(point => point.label), pointIds: measurement.pointIds,
      coordinates: measurement.coordinates as unknown as JsonObject, structureRevision: structure.revision, reused: Boolean(equivalent),
      source: { sourceId: structure.sourceId, title: structure.title, recordRevision: revision },
    }
    const evidence: EvidenceItem[] = [{ id: `measure-${ctx.nodeId}`, kind: 'measurement', title: `${structure.title} 二面角`, summary: `${measurement.value.toFixed(4)}° · ${method}`, data: output }]
    return {
      tool: 'measurement.dihedral', title: '本机二面角测量', summary: `${structure.title} ${chosen.map(point => point.label).join('–')} = ${measurement.value.toFixed(4)}°`,
      output, evidence, reviewItems: equivalent ? [] : [reviewItem(`item-${ctx.nodeId}`, 'computedResult', [{ collection: 'measurements', id: measurement.id, op: 'set', value: measurement }])],
      artifact: artifact(ctx.nodeId, 'measurement.dihedral', 'measurement', `${structure.title} · 二面角`, `${measurement.value.toFixed(4)}° · ${method}`, evidence),
      document: nextDocument, presentation: state.presentation,
    }
  }

  private async updateView(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    const state = this.state
    const ref = String(args.viewRef ?? args.viewId)
    const targets = ref === 'both' ? state.document.views : state.document.views.filter(view => view.id === ref)
    if (!targets.length) throw new P3ToolError('not-found', `草稿中找不到视图“${ref}”。`, state.document.views.map(view => view.id))
    if (args.structureId && targets.some(target => target.structureId !== args.structureId))
      throw new P3ToolError('invalid-argument', '指定结构与目标视图不匹配。')
    const commands: SceneCommand[] = []
    const nextPresentation: DraftPresentation = { ...state.presentation, labels: { ...state.presentation.labels }, cameraActions: [...(state.presentation.cameraActions ?? [])] }
    const changed: string[] = []
    const pointSets: JsonObject[] = []
    for (const view of targets) {
      const next: SceneView = { ...view }
      if (typeof args.display === 'string') { next.display = args.display as SceneView['display']; changed.push(`${view.id} 显示方式=${args.display}`) }
      if (typeof args.background === 'string') { next.background = args.background as SceneView['background']; changed.push(`${view.id} 背景=${args.background}`) }
      if (typeof args.labels === 'boolean') { if (view.id === 'left' || view.id === 'right') nextPresentation.labels[view.id] = args.labels; changed.push(`${view.id} 元素标记=${args.labels ? '开' : '关'}`) }
      if (typeof args.supercellSize === 'number') {
        const structure = state.document.structures.find(item => item.id === view.structureId)
        if (structure?.kind !== 'crystal') throw new P3ToolError('unsupported', `视图“${view.id}”不是晶体，不能设置超胞。`)
        const { model } = await this.loadStructureModel(structure, ctx.signal)
        if (model.kind !== 'crystal') throw new P3ToolError('unavailable', '晶体资源与工程对象类型不一致；超胞未更改。')
        const allowed = allowedSupercells(model.structure)
        if (!allowed.includes(args.supercellSize)) throw new P3ToolError('invalid-argument', `当前晶体允许的均匀超胞为 ${allowed.map(size => `${size}×${size}×${size}`).join('、')}；未更改视图。`)
        next.crystalSupercell = [args.supercellSize, args.supercellSize, args.supercellSize]
        pointSets.push({ viewId: view.id, structureId: structure.id, ...selectionSummary(model, args.supercellSize) })
        next.selection = []; next.hidden = []
        changed.push(`${view.id} 超胞=${args.supercellSize}×${args.supercellSize}×${args.supercellSize}（选择已安全清空）`)
      }
      if (typeof args.cameraAction === 'string') {
        const action = args.cameraAction as NonNullable<DraftPresentation['cameraActions']>[number]['action']
        const id = `${ctx.taskId}:${ctx.nodeId}:${view.id}`
        nextPresentation.cameraActions = [...(nextPresentation.cameraActions ?? []).filter(item => item.id !== id), { id, taskId: ctx.taskId, viewId: view.id, action }].slice(-8)
        changed.push(`${view.id} 视角操作=${action}`)
      }
      if (next.display !== view.display || next.background !== view.background || JSON.stringify(next.crystalSupercell) !== JSON.stringify(view.crystalSupercell) || JSON.stringify(next.selection) !== JSON.stringify(view.selection) || JSON.stringify(next.hidden) !== JSON.stringify(view.hidden)) commands.push({ type: 'view.set', view: next })
    }
    if (typeof args.synchronize === 'boolean') { commands.push({ type: 'comparison.setSynchronization', synchronized: args.synchronize }); changed.push(`同步旋转=${args.synchronize ? '开' : '关'}`) }
    const nextDocument = commands.length ? executeSceneCommands(createSceneHistory(state.document), commands).document : state.document
    const output: JsonObject = {
      viewRef: ref, changed, ...(pointSets.length ? { pointSets } : {}), presentation: nextPresentation as unknown as JsonObject,
      views: nextDocument.views.map(view => ({ id: view.id, structureId: view.structureId, display: view.display ?? 'ball-and-stick', background: view.background ?? 'light' })),
      synchronizeViews: nextDocument.synchronizeViews,
    }
    const evidence: EvidenceItem[] = [{ id: `view-${ctx.nodeId}`, kind: 'view', title: '视图设置', summary: changed.join('；') || '无变化', data: output }]
    // P3's compatibility review item only accepts core project collections.
    // Labels, synchronization and camera actions are carried by the P3 result
    // and materialized by P4's typed presentation layer.
    const reviewChanges = commands.some(command => command.type === 'view.set')
      ? targets.map(view => ({ collection: 'views' as const, id: view.id, op: 'set' as const, value: nextDocument.views.find(item => item.id === view.id)! }))
      : []
    return {
      tool: 'view.update', title: '调整显示/背景/标注', summary: changed.join('；') || '视图设置未变化', output, evidence,
      reviewItems: reviewChanges.length ? [reviewItem(`item-${ctx.nodeId}`, 'viewLayoutChange', reviewChanges)] : [],
      artifact: artifact(ctx.nodeId, 'view.update', 'view', '显示调整', changed.join('；') || '无变化', evidence),
      document: nextDocument, presentation: nextPresentation,
    }
  }

  private addAnnotation(args: Record<string, unknown>, ctx: P3ToolContext): P3ToolOutcome {
    const state = this.state
    const structure = viewAndStructure(state, { structureRef: String(args.structureRef) })
    const annotation = { id: `ai-ann-${ctx.taskId}-${ctx.nodeId}`, structureId: structure.id, text: String(args.text), origin: 'ai' as const }
    const nextDocument = executeSceneCommands(createSceneHistory(state.document), [{ type: 'annotation.upsert', annotation }]).document
    const output: JsonObject = { annotationId: annotation.id, structureId: structure.id, text: annotation.text, origin: 'ai' }
    const evidence: EvidenceItem[] = [{ id: `annotation-${ctx.nodeId}`, kind: 'note', title: '草稿标注', summary: annotation.text, data: output }]
    return {
      tool: 'annotation.add', title: '添加草稿标注', summary: `已添加标注：${annotation.text.slice(0, 60)}`, output, evidence,
      reviewItems: [reviewItem(`item-${ctx.nodeId}`, 'teachingNote', [{ collection: 'teaching', id: annotation.id, op: 'set', value: annotation }])],
      artifact: artifact(ctx.nodeId, 'annotation.add', 'note', '草稿标注', annotation.text, evidence),
      document: nextDocument, presentation: state.presentation,
    }
  }

  private explain(args: Record<string, unknown>, ctx: P3ToolContext): P3ToolOutcome {
    const state = this.state
    const lessonStep = state.document.steps.find(s => s.id === args.lessonStepId && isLessonStep(s))
    if (args.lessonStepId !== undefined && !lessonStep) throw new P3ToolError('not-found', '教学副本步骤不属于当前工程。')
    const refs = Array.isArray(args.structureRefs) ? args.structureRefs as string[] : []
    const structures = refs.length ? refs.map(ref => viewAndStructure(state, { structureRef: ref })) : state.document.structures
    const ids = new Set(structures.map(structure => structure.id))
    const measurements = state.document.measurements.filter(item => ids.has(item.structureId))
    const references = [...new Map(structures.flatMap(structure => structure.provenance ? [structure.provenance] : []).map(item => [item.sourceId, item])).values()]
    const note = {
      id: `ai-note-${ctx.taskId}-${ctx.nodeId}`, title: String(args.title ?? 'AI 讲解建议'), kind: 'conclusion' as const,
      text: String(args.text), evidence: measurements, references, revisions: [],
    }
    const nextDocument = executeSceneCommands(createSceneHistory(state.document), [{ type: 'note.upsert', note }]).document
    const output: JsonObject = { ...(lessonStep ? { lessonStepId: lessonStep.id } : {}), noteId: note.id, title: note.title, text: note.text, evidenceMeasurementIds: measurements.map(item => item.id), evidenceCount: measurements.length, pending: true }
    const evidence: EvidenceItem[] = [{ id: `note-${ctx.nodeId}`, kind: 'note', title: note.title, summary: note.text.slice(0, 160), data: output }]
    return {
      tool: 'teaching.explain', title: '生成讲解草稿', summary: `已生成独立 pending 讲解草稿（${note.title}）`, output, evidence,
      reviewItems: [reviewItem(`item-${ctx.nodeId}`, 'teachingNote', [{ collection: 'teaching', id: note.id, op: 'set', value: note }])],
      artifact: artifact(ctx.nodeId, 'teaching.explain', 'note', note.title, note.text.slice(0, 200), evidence),
      document: nextDocument, presentation: state.presentation,
    }
  }

  private findReaction(args: Record<string, unknown>, ctx: P3ToolContext): P3ToolOutcome {
    const results = searchReactions(String(args.query)).slice(0, typeof args.limit === 'number' ? args.limit : 8)
    const output: JsonObject = { query: String(args.query), results: results as unknown as JsonObject[] }
    const evidence: EvidenceItem[] = [{ id: `reaction-find-${ctx.nodeId}`, kind: 'reaction', title: '本机反应场景候选', summary: `${results.length} 条`, data: results as unknown as JsonObject[] }]
    return { tool: 'reaction.find', title: '查找已有反应动画', summary: results.length ? `找到 ${results.length} 条本机反应场景` : '没有匹配的本机反应场景', output, evidence, reviewItems: [] }
  }

  private playReaction(args: Record<string, unknown>, ctx: P3ToolContext): P3ToolOutcome {
    const state = this.state
    const source = state.document.reactionClips?.find(c => c.reactionId === args.reactionId && c.reactionId.startsWith('rx-net-'))
    let scene = playableScenes.find(item => item.reaction.id === args.reactionId)
    try {
      if (typeof args.equation === 'string') {
        scene = authoredScene(args.equation, String(args.title ?? '自编反应'))
        const species = [...story(scene).left,...story(scene).right]
        if (species.some(t=>t.charge && !t.phase && t.formula!=='e^-') && species.some(t=>t.phase)) {
          throw new Error('已标出部分物态，但缺少离子物态。水溶液离子请逐个标 (aq)，不能由电荷推测介质。')
        }
        if (!args.title) scene.reaction.titleZh = scene.reaction.reactants.map(t => t.displayFormula ?? t.formula).join(' + ') + ' · 计量示意'
      }
      else if (source?.equation && source.reactionRevision === 1) scene = authoredScene(source.equation, source.title, source.reactionId)
    } catch (e) {
      const reason = e instanceof Error ? e.message : '反应式未通过校验。'
      if (typeof args.equation === 'string') {
        throw new EquationInputError(reason + ' 每个物种末尾至多一个物态，核对氢氧原子和总电荷；氧化还原先按半反应配平。')
      }
      throw new P3ToolError('invalid-argument', reason)
    }
    if (!scene) throw new P3ToolError('not-found', '未找到已有动画。条件与产物明确时可改传 equation 创建计量动画。')
    const reactionId = scene.reaction.id
    const custom = scene.kind === 'net-model'
    const feeds = scene.reaction.reactants
    const scale = Math.min(1, 4 / Math.max(...feeds.map(t => t.coefficient)))
    const base = custom ? {
      parameters: source?.parameters ?? { ...reactionDefaults, first: feeds[0]!.coefficient * scale, second: (feeds[1]?.coefficient ?? 1) * scale },
      progress: 0, speed: source?.speed ?? 1, layers: source?.layers ?? { macro: args.focus !== 'micro', micro: args.focus !== 'macro', equation: true, quantity: true },
    } : scenarioDraft({ reactionId })
    const clip: SceneReactionClip = {
      id: `ai-reaction-${ctx.taskId}-${ctx.nodeId}`, title: custom ? scene.reaction.titleZh : scene.reaction.titleZh + ' · AI 草稿', reactionId: scene.reaction.id,
      reactionRevision: scene.reaction.revision, origin: 'ai', equation: equationText(scene.reaction),
      parameters: base.parameters, progress: base.progress, speed: base.speed, layers: base.layers,
    }
    const end = custom ? createSimulationSampler(scene, base.parameters)(1) : undefined
    const nextDocument = executeSceneCommands(createSceneHistory(state.document), [{ type: 'reaction.upsert', clip }]).document
    const nextPresentation: DraftPresentation = { ...state.presentation, playbackReactionId: reactionId, playbackReactionClipId: clip.id, secondaryPlaybackReactionId: null, secondaryPlaybackReactionClipId: null, experimentClipId: null, experimentModelId: null }
    const output: JsonObject = { clipId: clip.id, reactionId, title: scene.reaction.titleZh, playable: true, autoPlay: true,
      ...(hasIndicatorReference(scene)?{indicatorReference:'独立酚酞示例：25°C，0.1 M NaOH 0–50 mL 滴定 25 mL 0.1 M HCl，不是当前投料 pH'}:{}),
      ...(end ? { representation: '净式计量示意', verifiedOccurrence: false,
        stages: story(scene).stages.map(([progress,title])=>({progress,title})),
        formalBalance: story(scene).electrons, structureSources: story(scene).sources,
        mapping: story(scene).map ? '教学编号，非机理' : '仅物种对照', boundary: story(scene).limits,
        theoreticalAmountsMol: [...feeds, ...scene.reaction.products].map(t => ({
          formula: t.formula, initial: end.initial[t.speciesId] ?? 0, final: end.amounts[t.speciesId] ?? 0,
        })) } : {}), equation: clip.equation ?? '', limitations: [...(scene.reaction.limitations ?? [])] }
    const evidence: EvidenceItem[] = [{ id: `reaction-${ctx.nodeId}`, kind: 'reaction', title: clip.title, summary: `${custom ? '自编计量示意' : '本机已有动画'} · ${clip.equation ?? ''}`, data: output }]
    return {
      tool: 'reaction.play', title: custom ? '生成反应计量动画' : '准备已有反应动画', summary: `已准备并请求播放：${scene.reaction.titleZh}`, output, evidence,
      reviewItems: [], artifact: artifact(ctx.nodeId, 'reaction.play', 'reaction', clip.title, clip.equation ?? '', evidence),
      document: nextDocument, presentation: nextPresentation,
    }
  }

  private compareReactions(args: Record<string, unknown>, ctx: P3ToolContext): P3ToolOutcome {
    const ids = [String(args.primaryReactionId), String(args.secondaryReactionId)]
    const clips: SceneReactionClip[] = ids.map((reactionId, index) => {
      const scene = playableScenes.find(item => item.reaction.id === reactionId)
      if (!scene) throw new P3ToolError('not-found', `本机没有已实现的第 ${index + 1} 段反应动画；不会编造动画。`, searchReactions(reactionId).filter(item => item.playable).slice(0, 5).map(item => item.reactionId))
      const base = scenarioDraft({ reactionId })
      return { id: `ai-reaction-${ctx.taskId}-${ctx.nodeId}-${index + 1}`, title: scene.reaction.titleZh + ' · 对照', reactionId: scene.reaction.id,
        reactionRevision: scene.reaction.revision, origin: 'ai', equation: equationText(scene.reaction), parameters: base.parameters, progress: base.progress, speed: base.speed, layers: base.layers }
    })
    const state = this.state
    const nextDocument = executeSceneCommands(createSceneHistory(state.document), clips.map(clip => ({ type: 'reaction.upsert' as const, clip }))).document
    const [primary, secondary] = clips as [SceneReactionClip, SceneReactionClip]
    const presentation: DraftPresentation = { ...state.presentation, playbackReactionId: primary.reactionId, playbackReactionClipId: primary.id,
      secondaryPlaybackReactionId: secondary.reactionId, secondaryPlaybackReactionClipId: secondary.id, experimentClipId: null, experimentModelId: null }
    const clipRecords: JsonObject[] = clips.map(clip => ({ clipId: clip.id, reactionId: clip.reactionId, title: clip.title, equation: clip.equation ?? '', playable: true }))
    const output: JsonObject = { clips: clipRecords, primaryReactionId: primary.reactionId, secondaryReactionId: secondary.reactionId }
    const evidence = clips.map((clip, index): EvidenceItem => ({ id: `reaction-compare-${ctx.nodeId}-${index}`, kind: 'reaction', title: clip.title, summary: clip.equation ?? '', data: clipRecords[index]! }))
    return { tool: 'reaction.compare', title: '打开反应动画对照', summary: `已准备 ${primary.title} 与 ${secondary.title} 的并排原生播放器`, output, evidence, reviewItems: [],
      artifact: artifact(ctx.nodeId, 'reaction.compare', 'reaction', `${primary.title} / ${secondary.title}`, '并排展示两段现有反应动画', evidence), document: nextDocument, presentation }
  }

  private runtimeScope() {
    const scopeId = this.reactionRuntimeScopeId
    if (!this.reactionRuntime || !scopeId) throw new P3ToolError('unavailable', '当前科学工作区没有挂载原生反应播放器运行桥；仅完成动画草稿准备，无法读取播放状态。')
    return scopeId
  }

  private async controlReaction(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    const reactionId = String(args.reactionId)
    const clipId = this.activeReactionClipId(reactionId)
    const action = args.action as ReactionControlAction
    const value = typeof args.value === 'number' ? args.value : undefined
    if ((action === 'seek' && (value === undefined || value < 0 || value > 1)) || (action === 'set_speed' && (value === undefined || value < .25 || value > 4))) {
      throw new P3ToolError('invalid-argument', action === 'seek' ? '播放位置须在 0–1 之间。' : '播放倍速须在 0.25–4 之间。')
    }
    let snapshot
    try {
      snapshot = await this.reactionRuntime!.control(this.runtimeScope(), reactionId, clipId, action, value, ctx.signal)
    } catch (error) {
      if (ctx.signal.aborted) throw new P3ToolError('permission', '任务已取消，原生播放操作停止。')
      throw new P3ToolError('unavailable', error instanceof Error ? error.message : '原生反应播放器未能执行该命令。')
    }
    const output: JsonObject = { reactionId, action, ...playbackContext(reactionId, snapshot.progress), progress: snapshot.progress, playing: snapshot.playing, speed: snapshot.speed, source: snapshot.mounted ? 'mounted-native-ReactionPlayer' : 'last-native-ReactionPlayer-snapshot' }
    const evidence: EvidenceItem[] = [{ id: `reaction-control-${ctx.nodeId}`, kind: 'reaction', title: '原生动画播放状态', summary: `${snapshot.playing ? '播放中' : '已暂停'} · ${(snapshot.progress * 100).toFixed(1)}% · ${snapshot.speed}×`, data: output }]
    // Persist an explicit stop/seek on this task's new clip, never a live
    // clock tick or a change to a teacher's pre-existing clip.
    const clip = this.state.document.reactionClips?.find(c => c.id === clipId && c.reactionId === reactionId)
    const document = clip && clip.id.startsWith('ai-reaction-' + ctx.taskId + '-') && snapshot.mounted
      ? executeSceneCommands(createSceneHistory(this.state.document), [{ type: 'reaction.upsert',
        clip: { ...clip, progress: snapshot.playing ? clip.progress : snapshot.progress, speed: snapshot.speed } }]).document
      : undefined
    return { tool: 'reaction.control', title: '控制原生反应动画', summary: evidence[0]!.summary, output, evidence, reviewItems: [], ...(document ? { document } : {}) }
  }

  private readReactionStatus(args: Record<string, unknown>, ctx: P3ToolContext): P3ToolOutcome {
    const reactionId = String(args.reactionId)
    const runtime = this.reactionRuntime
    const scopeId = this.runtimeScope()
    const clipId = this.activeReactionClipId(reactionId)
    const snapshot = runtime?.status(scopeId, reactionId, clipId)
    if (!snapshot) throw new P3ToolError('unavailable', '该动画尚无已挂载的原生播放器；当前没有可报告的播放状态。')
    const output: JsonObject = { reactionId, ...playbackContext(reactionId, snapshot.progress), progress: snapshot.progress, playing: snapshot.playing, speed: snapshot.speed, source: snapshot.mounted ? 'mounted-native-ReactionPlayer' : 'last-native-ReactionPlayer-snapshot' }
    return { tool: 'reaction.status', title: '读取原生动画状态', summary: `${snapshot.mounted ? '' : '最近一次原生状态 · '}${snapshot.playing ? '播放中' : '已暂停'} · ${(snapshot.progress * 100).toFixed(1)}% · ${snapshot.speed}×`, output,
      evidence: [{ id: `reaction-status-${ctx.nodeId}`, kind: 'reaction', title: '原生动画播放状态', summary: `${(snapshot.progress * 100).toFixed(1)}%`, data: output }], reviewItems: [] }
  }

  private activeReactionClipId(reactionId: string) {
    const { playbackReactionId, playbackReactionClipId, secondaryPlaybackReactionId, secondaryPlaybackReactionClipId } = this.state.presentation
    const explicit = playbackReactionId === reactionId ? playbackReactionClipId
      : secondaryPlaybackReactionId === reactionId ? secondaryPlaybackReactionClipId : null
    if (explicit) return explicit
    const clip = this.state.document.reactionClips?.find(item => item.reactionId === reactionId)
    if (clip) return clip.id
    throw new P3ToolError('not-found', '当前工作副本没有这段已选择的原生动画。')
  }

  private catalogExperiments(args: Record<string, unknown>): P3ToolOutcome {
    const query = normalizedText(String(args.query ?? ''))
    const limit = typeof args.limit === 'number' ? args.limit : 50
    const terms = query.normalize('NFKC').split(/[\s，、,]+/).filter(Boolean)
    const results = experimentCapabilityList().map(item => {
      const title = normalizedText(item.id + ' ' + item.title + ' ' + item.mode).normalize('NFKC')
      const hits = terms.filter(term => title.includes(term) || (term.length >= 2 && item.title.split(/[与和、]/).some(s => s.trim().length >= 2 && term.includes(s.trim()))))
      return { item, score: hits.length }
    }).filter(row => !terms.length || row.score > 0).sort((a,b) => b.score - a.score).slice(0,limit).map(row => row.item)
    const output: JsonObject = { count: results.length, totalRegistered: experiments ? Object.keys(experiments).length : 0, results: results as unknown as JsonObject[] }
    return { tool: 'experiment.catalog', title: '查找原生实验', summary: `在原生目录中找到 ${results.length} 个匹配实验`, output,
      evidence: [{ id: `experiment-catalog-${query || 'all'}`, kind: 'experiment', title: '原生实验目录结果', summary: `${results.length} 个匹配项`, data: output }], reviewItems: [] }
  }

  private inspectExperiment(args: Record<string, unknown>): P3ToolOutcome {
    const modelId = String(args.modelId)
    const result = inspectNativeExperiment(modelId)
    if (!result) throw new P3ToolError('not-found', `实验目录中没有“${modelId}”。`)
    const output = result as unknown as JsonObject
    return { tool: 'experiment.inspect', title: '读取原生实验能力', summary: `${result.title} · ${result.agentRun ? '可由 Agent 调用本机模型' : '可打开/预填，运行仍需教师操作'}`, output,
      evidence: [{ id: `experiment-inspect-${modelId}`, kind: 'experiment', title: result.title, summary: result.limitations.join('；'), data: output }], reviewItems: [] }
  }

  private openExperiment(args: Record<string, unknown>): P3ToolOutcome {
    const modelId = String(args.modelId)
    const result = inspectNativeExperiment(modelId)
    if (!result) throw new P3ToolError('not-found', `实验目录中没有“${modelId}”。`)
    const state = this.state
    const clips = state.document.experimentClips?.filter(item => item.modelId === modelId) ?? []
    const clip = args.clipId ? clips.find(item => item.id === args.clipId) : clips.find(item => item.id === state.presentation.experimentClipId) ?? clips.at(-1)
    if (args.clipId && !clip) throw new P3ToolError('not-found', '该实验片段不属于当前模型。')
    const presentation: DraftPresentation = { ...state.presentation, playbackReactionId: null, experimentModelId: modelId, experimentClipId: clip?.id ?? null }
    const output: JsonObject = { modelId, title: result.title, opened: true, hasSavedCheckpoint: Boolean(clip), clipId: clip?.id ?? null, agentRun: result.agentRun, manualOperationRequired: result.manualOperationRequired }
    return { tool: 'experiment.open', title: '打开原生实验', summary: `已打开 ${result.title} 原生工作台`, output,
      evidence: [{ id: `experiment-open-${modelId}`, kind: 'experiment', title: result.title, summary: '已请求打开原生实验工作台；未运行实验或生成读数。', data: output }], reviewItems: [], document: state.document, presentation }
  }

  private experimentClip(args: Record<string, unknown>, ctx: P3ToolContext, parameters: Record<string, unknown>, progress: number, title?: string): SceneExperimentClip {
    const modelId = String(args.modelId)
    if (!isSavableExperiment(modelId)) throw new P3ToolError('unsupported', `实验“${modelId}”没有兼容的 checkpoint schema。`)
    const clip: SceneExperimentClip = { id: typeof args.clipId === 'string' ? args.clipId : `ai-experiment-${ctx.taskId}-${ctx.nodeId}`, title: title ?? String(args.title ?? experiments[modelId].title), modelId,
      modelRevision: experimentCheckpointRevision, progress, parameters: parameters as SceneExperimentClip['parameters'] }
    if (modelId === 'unknownReaction') clip.reading = readCase({ ...exampleReadingCase, progress }).setup
    try { readCheckpoint(modelId, clip) }
    catch (error) { throw new P3ToolError('invalid-argument', '实验参数不符合原生 checkpoint 范围：' + (error instanceof Error ? error.message : '参数无效')) }
    return clip
  }

  private commitExperimentClips(tool: P3ToolName, clips: SceneExperimentClip[], ctx: P3ToolContext, title: string, summaries: string[], samples: unknown[]): P3ToolOutcome {
    const state = this.state
    if (ctx.signal.aborted) throw new P3ToolError('permission', '任务已取消，实验草稿没有提交。')
    const commands: SceneCommand[] = clips.map(clip => ({ type: 'experiment.upsert', clip }))
    const nextDocument = executeSceneCommands(createSceneHistory(state.document), commands).document
    const primary = clips[0]!
    const nextPresentation: DraftPresentation = { ...state.presentation, playbackReactionId: null, experimentClipId: primary.id, experimentModelId: primary.modelId }
    const outputs = clips.map((clip, index) => ({ clipId: clip.id, modelId: clip.modelId, modelRevision: clip.modelRevision, title: clip.title, progress: clip.progress,
      parameters: clip.parameters, ...(samples[index] === undefined ? {} : { nativeResult: samples[index] }) }))
    const output: JsonObject = { ...(outputs[0] as unknown as JsonObject), ...(clips.length > 1 ? { runs: outputs as unknown as JsonObject[] } : {}) }
    const evidence: EvidenceItem[] = clips.map((clip, index) => ({ id: `experiment-${ctx.nodeId}-${index}`, kind: 'experiment', title: clip.title,
      summary: samples[index] === undefined ? `原生参数 checkpoint 已校验 · ${clip.modelId} · 尚未运行模拟` : `原生实验结果 · ${clip.modelId} · ${(clip.progress * 100).toFixed(1)}%`,
      data: outputs[index] as unknown as JsonObject }))
    return { tool, title, summary: summaries.join('；'), output, evidence, reviewItems: [],
      artifact: artifact(ctx.nodeId, tool, 'experiment', clips.length > 1 ? `${clips.length} 组实验条件` : primary.title, summaries.join('；'), evidence),
      document: nextDocument, presentation: nextPresentation }
  }

  private async runExperiment(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    const modelId = String(args.modelId)
    const progress = typeof args.progress === 'number' ? args.progress : 1
    let result: Awaited<ReturnType<typeof runNativeExperiment>>
    try { result = await runNativeExperiment(modelId, args.parameters as Record<string, unknown>, progress, ctx.signal) }
    catch (error) { throw new P3ToolError(getNativeExperimentAdapter(modelId) ? 'invalid-argument' : 'unsupported', error instanceof Error ? error.message : '本机实验模型没有运行。') }
    const clip = this.experimentClip(args, ctx, result.parameters, result.progress)
    const sample = { origin: experimentOrigin(modelId, result.parameters).origin, progressLabel: result.sample.progressLabel, values: result.sample.values, checks: result.sample.checks ?? {}, method: result.sample.method,
      assumptions: result.sample.assumptions, sources: result.sample.sources }
    const summary = `${clip.title}：${result.sample.progressLabel} · ${experimentOrigin(modelId, result.parameters).label}。`
    return this.commitExperimentClips('experiment.run', [clip], ctx, '运行原生实验模型', [summary], [sample])
  }

  private async controlExperiment(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    const modelId = String(args.modelId)
    const action = String(args.action)
    const prior = typeof args.clipId === 'string' ? this.state.document.experimentClips?.find(item => item.id === args.clipId) : undefined
    if (args.clipId && (!prior || prior.modelId !== modelId)) throw new P3ToolError('not-found', '指定实验 checkpoint 不存在或不属于该模型。')
    if (prior?.halfReactions || (prior?.reading && JSON.stringify(prior.reading) !== JSON.stringify(readCase({ ...exampleReadingCase, progress: prior.progress }).setup))) {
      throw new P3ToolError('unsupported', '此片段包含自定义读图或自由半式练习，请在原生编辑器操作，未覆盖原始内容。')
    }
    if (prior && prior.modelRevision !== experimentCheckpointRevision) throw new P3ToolError('unsupported', '实验版本不匹配。')
    if (!hasExperimentPosition(modelId) && action !== 'run') throw new P3ToolError('unsupported', '该模型没有时间轴，请调整参数后重新运行。')
    const live = prior && this.reactionRuntimeScopeId ? this.reactionRuntime?.status(this.reactionRuntimeScopeId, experimentTimelineId(modelId), experimentBinding(prior)) : undefined
    if (live?.mounted && live.manual && !['status', 'pause'].includes(action))
      throw new P3ToolError('unavailable', '教师已接管该实验。请先保留手动设置，再从新快照继续。')
    if (prior && action === 'series') {
      const points: JsonObject[] = []
      for (let index = 0; index <= 10; index++) {
        const { sample } = await runNativeExperiment(modelId, prior.parameters, index / 10, ctx.signal)
        let value: unknown = sample.values
        for (const key of String(args.field).split('.')) {
          if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) throw new P3ToolError('invalid-argument', '请从 nativeResult.values 选择已有数值路径。')
          value = (value as Record<string, unknown>)[key]
        }
        if (typeof value !== 'number' || !Number.isFinite(value)) throw new P3ToolError('invalid-argument', '该字段未在全部样点提供有效数值，未插补。')
        points.push({ progress: index / 10, value })
      }
      const summary = '按同一原生模型取 11 个归一化位置，非实测时间曲线。'
      const output = { modelId, clipId: prior.id, field: String(args.field), points, transient: true }
      return { tool: 'experiment.control', title: '读取模型序列', summary, output, reviewItems: [],
        evidence: [{ id: 'series-' + ctx.nodeId, kind: 'experiment', title: prior.title, summary, data: output }] }
    }
    if (prior && (action === 'play' || action === 'pause' || action === 'resume' || action === 'status')) {
      if (!hasExperimentClock(modelId)) throw new P3ToolError('unsupported', '该实验没有连续时间轴。')
      const scope = this.runtimeScope()
      const id = experimentTimelineId(modelId)
      const key = experimentBinding(prior)
      const runtime = this.reactionRuntime!
      try {
        const state = action === 'status' ? runtime.status(scope, id, key) : await runtime.control(scope, id, key, action, undefined, ctx.signal)
        if (!state?.mounted) throw new Error('该实验片段没有挂载，无法读取实时进度。')
        const output = { modelId, clipId: prior.id, transient: true, source: 'mounted-SimulationTimeline', manual: Boolean(state.manual), playing: state.playing, progress: state.progress, speed: state.speed }
        const summary = (state.playing ? '播放中' : '已停止') + ' · ' + (100 * state.progress).toFixed(1) + '%'
        return { tool: 'experiment.control', title: '原生实验播放状态', summary, output, reviewItems: [],
          evidence: [{ id: 'timeline-' + ctx.nodeId, kind: 'experiment', title: prior.title, summary, data: output }] }
      } catch (error) {
        throw new P3ToolError(ctx.signal.aborted ? 'permission' : 'unavailable', error instanceof Error ? error.message : '未取得原生时间轴。')
      }
    }
    const parameters = prior ? { ...prior.parameters, ...(args.parameters as Record<string, unknown> | undefined) } : args.parameters as Record<string, unknown> | undefined
    if (!parameters) throw new P3ToolError('invalid-argument', '实验控制需要本次完整参数，或引用当前工程中的已有实验 checkpoint。')
    const position = live?.mounted ? live.progress : prior?.progress ?? 0
    const progress = action === 'reset' ? 0 : action === 'step' ? Math.min(1, position + .05) : action === 'seek' ? Number(args.progress) : 1
    const outcome = await this.runExperiment({ modelId, clipId: prior?.id, title: prior?.title, parameters, progress, ...(typeof args.title === 'string' ? { title: args.title } : {}) }, ctx)
    return { ...outcome, tool: 'experiment.control', title: '控制原生实验模型' }
  }

  private async compareExperiment(args: Record<string, unknown>, ctx: P3ToolContext): Promise<P3ToolOutcome> {
    const modelId = String(args.modelId)
    const progress = typeof args.progress === 'number' ? args.progress : 1
    const run = async (parameters: Record<string, unknown>, suffix: string) => {
      let result: Awaited<ReturnType<typeof runNativeExperiment>>
      try { result = await runNativeExperiment(modelId, parameters, progress, ctx.signal) }
      catch (error) { throw new P3ToolError(getNativeExperimentAdapter(modelId) ? 'invalid-argument' : 'unsupported', error instanceof Error ? error.message : '本机实验对照模型没有运行。') }
      const clip = this.experimentClip({ modelId }, { ...ctx, nodeId: `${ctx.nodeId}-${suffix}` }, result.parameters, result.progress, String(args[suffix === 'a' ? 'firstTitle' : 'secondTitle'] ?? `${modelId} · 条件 ${suffix.toUpperCase()}`))
      return { clip, sample: { origin: experimentOrigin(modelId, result.parameters).origin, progressLabel: result.sample.progressLabel, values: result.sample.values, checks: result.sample.checks ?? {}, method: result.sample.method, assumptions: result.sample.assumptions, sources: result.sample.sources } }
    }
    const first = await run(args.first as Record<string, unknown>, 'a')
    const second = await run(args.second as Record<string, unknown>, 'b')
    return this.commitExperimentClips('experiment.compare', [first.clip, second.clip], ctx, '比较原生实验条件',
      [`A：${first.sample.progressLabel}`, `B：${second.sample.progressLabel}`], [first.sample, second.sample])
  }

  private prepareExperiment(args: Record<string, unknown>, ctx: P3ToolContext): P3ToolOutcome {
    const state = this.state
    const modelId = String(args.modelId)
    if (!isSavableExperiment(modelId)) throw new P3ToolError('unsupported', `实验“${modelId}”当前没有已接入的参数 checkpoint。`)
    const clip: SceneExperimentClip = {
      id: `ai-experiment-${ctx.taskId}-${ctx.nodeId}`, title: String(args.title ?? modelId), modelId, modelRevision: experimentCheckpointRevision,
      // A model-supplied progress target is NOT a simulated result. Preparation
      // always records actual progress 0 and never claims the experiment ran.
      progress: 0, parameters: args.parameters as SceneExperimentClip['parameters'],
    }
    try { readCheckpoint(modelId, clip) }
    catch (error) { throw new P3ToolError('invalid-argument', '实验参数不符合原生 checkpoint 范围：' + (error instanceof Error ? error.message : '参数无效')) }
    const nextDocument = executeSceneCommands(createSceneHistory(state.document), [{ type: 'experiment.upsert', clip }]).document
    const nextPresentation: DraftPresentation = { ...state.presentation, playbackReactionId: null, experimentClipId: clip.id, experimentModelId: modelId }
    const output: JsonObject = { clipId: clip.id, modelId, modelRevision: clip.modelRevision, title: clip.title, progress: clip.progress, requestedProgress: typeof args.progress === 'number' ? args.progress : null, preparedOnly: true, simulationRun: false, parameters: clip.parameters as unknown as JsonObject, pending: true }
    const evidence: EvidenceItem[] = [{ id: `experiment-${ctx.nodeId}`, kind: 'experiment', title: clip.title, summary: `原生 checkpoint 校验通过 · ${modelId} · 仅参数预填，未运行模拟`, data: output }]
    return {
      tool: 'experiment.prepare', title: '准备实验参数草稿', summary: `已通过原生 checkpoint 校验并预填：${clip.title}（仅参数准备，未运行模拟）`, output, evidence,
      reviewItems: [], artifact: artifact(ctx.nodeId, 'experiment.prepare', 'experiment', clip.title, `参数预填 · ${modelId} · 未运行模拟`, evidence),
      document: nextDocument, presentation: nextPresentation,
    }
  }
}

type SceneMeasurementMode = 'cartesian' | 'periodic-instance' | 'minimum-image'
