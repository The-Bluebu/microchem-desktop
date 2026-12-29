import { localizedName, localizedCrystalName, localizationLabels } from '../../catalog/localization'
import { z } from 'zod'
import { loadCatalog, structureUrl } from '../../catalog/api'
import { normalizeQuery } from '../../catalog/search'
import { loadCrystal, loadCrystalIndex } from '../../crystals/api'
import type { CrystalCandidate, CrystalStructure } from '../../crystals/schema'
import { chemicalEntities } from '../../data/entities'

export interface SourceRecord {
  id: string
  kind: 'molecule' | 'crystal'
  name: string
  formula: string
  search: string[]
  category: string
  source: string
  classroom?: boolean
  details?: string[]
  revision: string
  limitation: string
  review: string
  references: Array<{ label: string; url?: string }>
  coordinates?: { path: string; format: 'xyz' | 'sdf'; sha256?: string }
  inlineSdf?: string
  candidate?: CrystalCandidate
}

const coordinateLabels = {
  experimental: '实验坐标',
  'database-computed': '数据库计算构象',
  'locally-generated': '本机计算构象',
  'teaching-idealized': '理想教学模型',
}

export const classroomSources: SourceRecord[] = chemicalEntities
  .filter((entity) => ['h2o', 'nh3', 'ch4', 'co2'].includes(entity.id))
  .map((entity) => ({
    id: entity.id,
    kind: 'molecule',
    name: entity.nameZh,
    formula: entity.formula,
    search: [entity.nameEn],
    category: '理想教学模型',
    source: '教师版模型',
    classroom: true,
    revision: 'teacher-5.0:' + entity.id,
    limitation: entity.sourceNote,
    review: '随教师版分发的教学坐标',
    references: [{ label: 'Microchem 教学结构 · ' + entity.id }],
    coordinates: { path: entity.structurePath, format: 'xyz' },
  }))

const crystalMetadata = z.record(z.string(), z.object({
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  sourceKind: z.enum(['experimental', 'computed', 'ideal']),
  spaceGroup: z.string(),
  spaceGroupNumber: z.number().int().min(1).max(230),
  cellSetting: z.string(),
  conditions: z.object({ temperatureK: z.number().nullable(), pressureKPa: z.number().nullable() }),
  reference: z.object({
    title: z.string(), authors: z.array(z.string()), recordId: z.string(),
    url: z.url({ protocol: /^https?$/ }), year: z.string().nullable(),
    doi: z.string().nullable(), license: z.string(), revision: z.string().nullable(),
  }).nullable(),
}))

async function loadCrystalMetadata() {
  const response = await fetch('/crystal-library/v1/scene-metadata.json')
  if (!response.ok) throw new Error('无法读取晶胞检索元数据。')
  return crystalMetadata.parse(await response.json())
}

export async function loadSceneSources() {
  const [molecules, crystals, metadata] = await Promise.allSettled([loadCatalog(), loadCrystalIndex(), loadCrystalMetadata()])
  const records = [...classroomSources]
  if (molecules.status === 'fulfilled') {
    for (const record of molecules.value.records) {
      const { entity, pack } = record
      const language = localizedName(entity)
      if (entity.kind === 'crystal') continue
      const coordinates = entity.offlineAvailable && entity.renderSupport.level === 'supported'
        && (entity.structureFormat === 'xyz' || entity.structureFormat === 'sdf')
        ? { path: structureUrl(record), format: entity.structureFormat, sha256: pack.assetHashes[entity.structurePath] }
        : undefined
      records.push({
        id: entity.id,
        kind: 'molecule',
        name: language.title,
        formula: language.formula,
        search: [language.englishName, ...language.aliases, ...language.pinyin, ...entity.synonyms],
        classroom: language.classroom,
        category: coordinateLabels[entity.coordinateProvenance.kind],
        source: entity.sourceReferences[0]?.sourceDatabase || '本地资料',
        details: ['数据版本 ' + pack.packVersion,
          '坐标方法 ' + entity.coordinateProvenance.method + ' · ' + entity.coordinateProvenance.toolVersion,
          localizationLabels[language.state], language.englishName],
        revision: pack.packVersion,
        limitation: [entity.coordinateProvenance.limitation, ...entity.knownLimitations].filter(Boolean).join('。'),
        review: entity.review.teacherReviewed ? '资料记录有教师审核' : '待教师审核',
        references: entity.sourceReferences.map((source) => ({
          label: [source.sourceDatabase, source.sourceRecordId, source.sourceAttribution, source.sourceLicense].filter(Boolean).join(' · '),
          url: source.sourceUrl,
        })),
        coordinates,
      })
    }
  }
  if (crystals.status === 'fulfilled') {
    for (const candidate of crystals.value) {
      const language = localizedCrystalName(candidate)
      const entry = metadata.status === 'fulfilled' ? metadata.value[candidate.conceptId] : undefined
      const indexed = entry && entry.hash === candidate.assetSha256 ? entry : undefined
      const reference = indexed?.reference
      records.push({
        id: candidate.conceptId,
        kind: 'crystal',
        name: language.title,
        formula: language.formula,
        search: [language.englishName, ...language.aliases, ...language.pinyin, candidate.phase, candidate.crystalSystem, ...candidate.aliases,
          ...(indexed ? [indexed.spaceGroup, String(indexed.spaceGroupNumber), '空间群 ' + indexed.spaceGroupNumber] : [])],
        classroom: language.classroom,
        category: indexed?.sourceKind === 'experimental' ? '实验晶体坐标' : indexed?.sourceKind === 'computed' ? '计算晶体坐标'
          : candidate.status === 'ideal' ? '理想晶胞' : '晶体结构',
        source: reference ? 'COD' : candidate.status === 'pending' ? '待核验来源' : '本地晶胞包',
        details: indexed ? [
          '空间群 ' + indexed.spaceGroup + '（' + indexed.spaceGroupNumber + '）',
          indexed.cellSetting,
          indexed.conditions.temperatureK !== null ? '温度 ' + indexed.conditions.temperatureK + ' K' : '温度未记录',
          indexed.conditions.pressureKPa !== null ? '压力 ' + indexed.conditions.pressureKPa + ' kPa' : '压力未记录',
        ] : [],
        revision: candidate.assetSha256 || 'pending',
        limitation: candidate.reason,
        review: candidate.status === 'pending' ? '待核验候选' : candidate.status === 'limited' ? '有限制 · 待教师审核' : '待教师审核',
        references: reference ? [{
          label: ['COD ' + reference.recordId, reference.title, reference.authors.join(', '), reference.year,
            reference.doi, reference.license, reference.revision].filter(Boolean).join(' · '), url: reference.url,
        }] : [{ label: candidate.structureId || candidate.conceptId }],
        candidate,
      })
    }
  }
  return {
    records,
    warnings: [
      ...(molecules.status === 'rejected' ? ['未能加载分子资料库'] : molecules.value.issues.map((issue) => issue.packId + ' · ' + issue.message)),
      ...(crystals.status === 'rejected' ? ['未能加载晶胞资料库'] : []),
      ...(metadata.status === 'rejected' ? ['空间群和晶胞引用检索暂不可用。'] : []),
    ],
  }
}

export function matchSource(record: SourceRecord, query: string) {
  const requested = normalizeQuery(query)
  return [record.id, record.name, record.formula, ...record.search]
    .some((value) => normalizeQuery(value).includes(requested))
}

export function modelAvailable(record: SourceRecord) {
  return Boolean(record.coordinates || record.inlineSdf || record.candidate?.assetPath)
}

export type ModelData = { kind: 'molecule'; data: string; format: 'xyz' | 'sdf' }
  | { kind: 'crystal'; structure: CrystalStructure }

export async function loadModel(record: SourceRecord, signal: AbortSignal): Promise<ModelData> {
  if (record.inlineSdf) return { kind: 'molecule', data: record.inlineSdf, format: 'sdf' }
  if (record.candidate) return { kind: 'crystal', structure: await loadCrystal(record.candidate, signal) }
  if (!record.coordinates) throw new Error('该条目没有可用的本地三维坐标。')
  const response = await fetch(record.coordinates.path, { signal })
  if (!response.ok) throw new Error('无法读取本地坐标。')
  const bytes = await response.arrayBuffer()
  if (record.coordinates.sha256) {
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    const actual = Array.from(new Uint8Array(hash), (number) => number.toString(16).padStart(2, '0')).join('')
    if (actual !== record.coordinates.sha256) throw new Error('坐标文件与资料清单的校验值不一致。')
  }
  return { kind: 'molecule', data: new TextDecoder().decode(bytes), format: record.coordinates.format }
}
