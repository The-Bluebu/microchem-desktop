import { ResourceIndex } from '../../native61/search'
import {
  balanceEquation, parseEquation, solveAqueousAcidBase, validateReaction,
  type ReactionRecord,
} from '../core'
import { playableScenes } from '../data/playable-scenes'
import { referenceReactions, candidateReactions } from '../data/library'
import { createSimulationSampler, defaults, normalizeParameters } from '../simulation/model'
import { equationText } from '../ui/equationText'

const catalog = [...playableScenes.map((scene) => scene.reaction),
  ...referenceReactions, ...candidateReactions]
const byId = new Map(catalog.map((record) => [record.id, record]))
const scenesById = new Map(playableScenes.map((scene) => [scene.reaction.id, scene]))
const sources = new Map(catalog.filter((record) => record.reviewState?.evidence === 'source-reviewed')
  .flatMap((record) => record.sources || []).map((source) => [source.id, source]))

function sourceStubs(record: ReactionRecord) {
  return (record.sources || []).map(({ id, title, url, locator }) => ({ id, title, url, locator }))
}

const searchIndex = new ResourceIndex()
for (const r of catalog) {
  const terms = [...r.reactants,...r.products]
  searchIndex.put({id:r.id,version:1,title:r.titleZh,kind:scenesById.has(r.id)?'animation':'reaction',
    aliases:[...(r.aliases??[]),...terms.map(t=>t.nameZh??'')], formulas:[equationText(r),...terms.map(t=>t.formula)],
    target:r.id,review:'',facts:[],sources:[]})
}
export function searchReactions(query: string) {
  const matches = query.trim() ? searchIndex.search(query).map(h=>byId.get(h.resource.id)!) : catalog
  return matches.slice(0, 12).map((record) => ({
      reactionId: record.id, name: record.titleZh, equation: equationText(record), playable: scenesById.has(record.id),
      evidenceReview: record.reviewState?.evidence || 'unreviewed', sources: sourceStubs(record),
    }))
}

export function findSource(sourceId: string) {
  return sources.get(sourceId)
}

export function checkReaction(reactionId: string) {
  const record = byId.get(reactionId)
  if (!record) throw new Error('本地库没有该反应 ID。')
  const validation = validateReaction(record)
  return {
    reactionId, title: record.titleZh, equation: equationText(record), valid: validation.valid,
    issues: validation.issues, phases: [...record.reactants, ...record.products].map(({ formula, phase }) => ({ formula, phase })),
    sources: sourceStubs(record), evidenceReview: record.reviewState?.evidence || 'unreviewed', limitations: record.limitations || [],
  }
}

export function balancePublicEquation(expression: string) {
  const parsed = parseEquation(expression)
  const calculated = balanceEquation(parsed)
  if (calculated.status !== 'balanced') return calculated
  return { ...calculated, method: '精确有理数配平', scope: '原子与电荷计量关系', verifiedOccurrence: false }
}

function numericParameters(value: Record<string, unknown>, initial = defaults) {
  return normalizeParameters({
    first: typeof value.first === 'number' ? value.first : initial.first,
    second: typeof value.second === 'number' ? value.second : initial.second,
    equilibriumK: typeof value.equilibriumK === 'number' ? value.equilibriumK : initial.equilibriumK,
    volume: typeof value.volume === 'number' ? value.volume : initial.volume,
  })
}

export function scenarioDraft(value: Record<string, unknown>) {
  const scene = typeof value.reactionId === 'string' ? scenesById.get(value.reactionId) : undefined
  if (!scene || !validateReaction(scene.reaction).valid) throw new Error('本地暂无已经实现且计算通过的场景。')
  const parameters = numericParameters(value, scene.defaultParameters)
  const progress = typeof value.progress === 'number' ? Math.max(0, Math.min(1, value.progress)) : 0
  const speed = typeof value.speed === 'number' ? Math.max(.25, Math.min(4, value.speed)) : 1
  return {
    reactionId: scene.reaction.id, reactionRevision: scene.reaction.revision,
    title: scene.reaction.titleZh + ' · AI 草稿', origin: 'ai' as const,
    parameters, progress, speed, layers: { macro: value.microOnly !== true, micro: true, equation: value.microOnly !== true, quantity: true },
    modelState: createSimulationSampler(scene, parameters)(progress),
    sources: sourceStubs(scene.reaction), limitations: scene.reaction.limitations || [],
  }
}

export function weakAcidExample(concentration: number, ka: number) {
  const solution = solveAqueousAcidBase({
    kw: 1e-14, families: [{ id: 'monoprotic', total: concentration, fullyProtonatedCharge: 0, ka: [ka] }], spectators: [],
  })
  return { ...solution, model: '理想稀溶液，用户提供 Ka；Kw 为 25°C 理想近似' }
}
