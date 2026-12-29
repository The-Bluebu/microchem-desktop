import { ChemicalEntitySchema, type ChemicalEntity } from '../schema/lessonSchema'
import { answerGraphs } from '../student/tasks'

const rawEntities: ChemicalEntity[] = [
  { id: 'ch4', nameZh: '甲烷', nameEn: 'Methane', formula: 'CH₄', structurePath: '/structures/ch4.xyz', format: 'xyz', sourceNote: '依据 VSEPR 模型构建的理想化正四面体坐标，C—H 键长按教学比例显示。', reviewStatus: 'reviewed', molecularGraph: answerGraphs.methane },
  { id: 'nh3', nameZh: '氨', nameEn: 'Ammonia', formula: 'NH₃', structurePath: '/structures/nh3.xyz', format: 'xyz', sourceNote: '依据公开实验构型构建的三角锥局部坐标，键角取约 107°。', reviewStatus: 'reviewed', molecularGraph: answerGraphs.ammonia },
  { id: 'h2o', nameZh: '水', nameEn: 'Water', formula: 'H₂O', structurePath: '/structures/h2o.xyz', format: 'xyz', sourceNote: '依据气相水分子实验构型构建，H—O—H 键角约 104.5°。', reviewStatus: 'reviewed', molecularGraph: answerGraphs.water },
  { id: 'co2', nameZh: '二氧化碳', nameEn: 'Carbon dioxide', formula: 'CO₂', structurePath: '/structures/co2.xyz', format: 'xyz', sourceNote: '按直线形 O=C=O 教材模型构建。', reviewStatus: 'reviewed', molecularGraph: answerGraphs.carbonDioxide },
  { id: 'diamond', nameZh: '金刚石局部结构', nameEn: 'Diamond fragment', formula: 'C', structurePath: '/structures/diamond.xyz', format: 'xyz', sourceNote: '理想金刚石晶格的有限局部片段；不是完整晶体或量化计算结果。', reviewStatus: 'reviewed' },
  { id: 'graphite', nameZh: '石墨局部结构', nameEn: 'Graphite fragment', formula: 'C', structurePath: '/structures/graphite.xyz', format: 'xyz', sourceNote: '理想石墨层的有限局部片段，层间距为教学示意。', reviewStatus: 'reviewed' },
]

export const chemicalEntities = rawEntities.map((entity) => ChemicalEntitySchema.parse(entity))

export const entityById = new Map(chemicalEntities.map((entity) => [entity.id, entity]))

const USER_ENTITIES_KEY = 'microchem:user-entities:v2'

function loadUserEntities(): void {
  if (typeof localStorage === 'undefined') return
  try {
    const stored = JSON.parse(localStorage.getItem(USER_ENTITIES_KEY) ?? '[]') as unknown[]
    stored.forEach((candidate) => {
      const result = ChemicalEntitySchema.safeParse(candidate)
      if (result.success && !entityById.has(result.data.id)) {
        chemicalEntities.push(result.data)
        entityById.set(result.data.id, result.data)
      }
    })
  } catch { /* corrupted user storage is ignored without affecting built-ins */ }
}

loadUserEntities()

export function registerUserEntity(candidate: ChemicalEntity, sdf: string): ChemicalEntity {
  const entity = ChemicalEntitySchema.parse(candidate)
  const existing = chemicalEntities.findIndex((item) => item.id === entity.id)
  if (existing >= 0) chemicalEntities[existing] = entity
  else chemicalEntities.push(entity)
  entityById.set(entity.id, entity)
  if (typeof localStorage !== 'undefined') {
    const userEntities = chemicalEntities.filter((item) => item.sourceKind === 'user')
    localStorage.setItem(USER_ENTITIES_KEY, JSON.stringify(userEntities))
    localStorage.setItem(`microchem:entity-structure:${entity.id}`, sdf)
  }
  return entity
}

export function getStoredEntityStructure(id: string): string | null {
  return typeof localStorage === 'undefined' ? null : localStorage.getItem(`microchem:entity-structure:${id}`)
}
