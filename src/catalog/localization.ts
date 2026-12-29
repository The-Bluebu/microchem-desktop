import type { CrystalCandidate } from '../crystals/schema'
import type { CatalogEntity } from './schema'
import names from './localization-names.json'

export type LocalizationState = 'source-confirmed' | 'retained' | 'candidate' | 'unverified' | 'conflict'

interface ChineseNameSource {
  recordId: string
  url: string
  cas?: string
}

interface NameEntry {
  englishName: string
  state: LocalizationState
  classroom: boolean
  aliases: string[]
  pinyin: string[]
  zh?: string
  systematic?: string
  modelId?: string
  sourceUrl?: string
  chineseNameSource?: ChineseNameSource
  identityEvidence?: string
  displayFormula?: string
  note?: string
}

export const localizationIndex: Readonly<Record<string, NameEntry>> = names as unknown as Readonly<Record<string, NameEntry>>

export interface LocalizedName {
  title: string
  englishName: string
  state: LocalizationState
  aliases: string[]
  pinyin: string[]
  systematic?: string
  classroom: boolean
  formula: string
  plainFormula: string
  sourceUrl?: string
  chineseNameSource?: ChineseNameSource
  identityEvidence?: string
  note?: string
}

export const localizationLabels: Record<LocalizationState, string> = {
  'source-confirmed': '中文名有来源复核',
  retained: '沿用既有中文名',
  candidate: '中文候选名 · 待审核',
  unverified: '中文名待核实',
  conflict: '名称或结构身份有疑点',
}

const subscript = '₀₁₂₃₄₅₆₇₈₉'
const superscript = '⁰¹²³⁴⁵⁶⁷⁸⁹'

function splitFormula(value: string, netCharge?: number) {
  const notation = value.trim()
    .replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]*)([⁺⁻])$/, (_, quantity: string, sign: string) => {
      const count = [...quantity].map((character) => String(superscript.indexOf(character))).join('')
      return '^' + count + (sign === '⁻' ? '-' : '+')
    })
    .normalize('NFKC')
    .replace(/[−–]/g, '-')
    .replace(/\s/g, '')
  const caret = notation.match(/^(.*)\^(\d*)([+-])$/)
  const legacy = !caret && notation.match(/^(.*)([+-])(\d+)$/)
  const suffix = !caret && !legacy && notation.match(/^(.*?)([+-])$/)
  let body = notation
  let charge = 0
  if (caret) {
    body = caret[1]!
    charge = Number(caret[2] || '1') * (caret[3] === '-' ? -1 : 1)
  } else if (legacy) {
    body = legacy[1]!
    charge = Number(legacy[3]) * (legacy[2] === '-' ? -1 : 1)
  } else if (suffix) {
    body = suffix[1]!
    charge = netCharge ?? (suffix[2] === '-' ? -1 : 1)
  } else if (netCharge !== undefined) {
    charge = netCharge
  }
  // Crystal hydrates can include a fractional prefix, such as ·0.5H2O.
  const part = /^(?:\d+(?:\.\d+)?)?(?:(?:[A-Za-z][a-z]?)|\(|\)|\[|\]|\d+)+$/
  if (!body.split('·').every((item) => part.test(item)) || !/[A-Za-z]/.test(body)) return null
  return { body, charge }
}

export function formulaKey(value: string, netCharge?: number) {
  const parsed = splitFormula(value, netCharge)
  return parsed ? parsed.body.toLowerCase() + ':' + parsed.charge : undefined
}

export function formatChemicalFormula(value: string, netCharge?: number) {
  if (/^formula\s*unavailable$/i.test(value.trim())) return '化学式待核实'
  const parsed = splitFormula(value, netCharge)
  if (!parsed) return value
  const body = parsed.body.split('·').map((group) => {
    const coefficient = group.match(/^\d+(?:\.\d+)?/)?.[0] ?? ''
    return coefficient + group.slice(coefficient.length).replace(/\d/g, (digit) => subscript[Number(digit)]!)
  }).join('·')
  const magnitude = Math.abs(parsed.charge)
  const charge = magnitude > 1 ? String(magnitude).replace(/\d/g, (digit) => superscript[Number(digit)]!) : ''
  return body + (parsed.charge < 0 ? charge + '⁻' : parsed.charge > 0 ? charge + '⁺' : '')
}

function resolveName(
  id: string, originalZh: string, englishName: string, formula: string, sourceUrl?: string,
  netCharge?: number, existingVerified = false, modelId?: string | null,
): LocalizedName {
  const mapped = localizationIndex[id]
  const entry = mapped?.englishName === englishName && (mapped.modelId === undefined || mapped.modelId === modelId)
    ? mapped : undefined
  const fallbackZh = /[\u3400-\u9fff]/.test(originalZh) ? originalZh : ''
  const state = entry?.state ?? (fallbackZh ? existingVerified ? 'retained' : 'candidate' : 'unverified')
  const title = state === 'conflict' ? englishName : entry?.zh ?? (fallbackZh || englishName)
  const titleHasChinese = /[\u3400-\u9fff]/.test(title)
  const plainFormula = entry?.displayFormula ?? formula
  return {
    title,
    englishName,
    state,
    aliases: [...new Set([...(entry?.aliases ?? []), ...(fallbackZh && fallbackZh !== title ? [fallbackZh] : [])])],
    pinyin: entry?.pinyin ?? [],
    systematic: entry?.systematic,
    classroom: entry?.classroom === true && titleHasChinese && state !== 'conflict',
    formula: formatChemicalFormula(plainFormula, netCharge),
    plainFormula,
    sourceUrl: entry?.sourceUrl ?? sourceUrl,
    chineseNameSource: entry?.chineseNameSource,
    identityEvidence: entry?.identityEvidence,
    note: entry?.note,
  }
}

export function localizedName(entity: CatalogEntity): LocalizedName {
  return resolveName(entity.id, entity.nameZh, entity.nameEn, entity.formula, entity.sourceReferences[0]?.sourceUrl,
    entity.netCharge, entity.nameZhStatus === 'verified')
}

export function localizedCrystalName(candidate: CrystalCandidate): LocalizedName {
  const id = candidate.structureId?.match(/^cod-(\d+)$/)?.[1]
  const sourceUrl = id ? 'https://www.crystallography.net/cod/' + id + '.html' : undefined
  const localized = resolveName(candidate.conceptId, candidate.nameZh, candidate.nameEn, candidate.formula,
    sourceUrl, undefined, candidate.status !== 'pending', candidate.structureId)
  return candidate.status === 'pending' ? { ...localized, classroom: false } : localized
}

export function catalogSearchTerms(entity: CatalogEntity) {
  const name = localizedName(entity)
  return [name.title, name.englishName, name.systematic ?? '', name.plainFormula, entity.formula, entity.id,
    entity.inchikey ?? '', entity.canonicalSmiles ?? '', ...entity.synonyms, ...name.aliases, ...name.pinyin,
    ...Object.values(entity.sourceIds), ...entity.sourceReferences.map((ref) => ref.sourceRecordId)]
}

export function crystalSearchTerms(candidate: CrystalCandidate) {
  const name = localizedCrystalName(candidate)
  return [name.title, name.englishName, name.systematic ?? '', name.plainFormula, candidate.conceptId,
    candidate.structureId ?? '', candidate.phase, candidate.crystalSystem, candidate.prototype,
    ...name.aliases, ...name.pinyin, ...candidate.aliases, ...candidate.legacyIds]
}


const catalogCategories: Readonly<Record<string, string>> = {
  'hydrocarbons': '烃与芳香性', 'oxygen-organics': '含氧有机物', 'nitrogen-organics': '含氮有机物',
  'biochemical-foundations': '生物化学基础', 'acids-bases-ions': '酸碱与离子', 'simple-inorganic': '单质与无机分子',
  'environment-industry-daily': '生活、环境与工业', 'halogen-sulfur-phosphorus': '卤素、硫与磷',
  'structure-comparison-isomers': '同分异构与结构比较', 'ionic-salts': '离子盐与晶体',
  'oxides-sulfides-minerals': '氧化物、硫化物与矿物', 'molecular-crystals': '分子晶体',
  'materials-semiconductors': '材料与半导体', 'carbonates-silicates': '碳酸盐与硅酸盐',
  'elements-allotropes': '单质与同素异形体', 'small-protein': '小型蛋白质',
  'protein-ligand-complex': '蛋白质与配体复合物', 'nucleic-acid': '核酸',
  'protein-nucleic-complex': '蛋白质与核酸复合物',
}

export function localizedCategory(category: string) {
  return catalogCategories[category] ?? category
}
