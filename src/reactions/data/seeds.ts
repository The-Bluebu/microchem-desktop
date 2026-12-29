import { parseEquation, reactionSignature, validateReaction, type EquationVariant, type ParsedEquationTerm, type ReactionRecord, type Term } from '../core'
import annex from './fixtures/v3-annex.json'

type Section = 'a' | 'b' | 'c' | 'd' | 'e' | 'f'
type AnnexRow = (typeof annex)[number]
type Identity = Pick<Term, 'speciesId' | 'formula' | 'displayFormula' | 'nameZh' | 'structureId'>

export interface ReactionSeedAuditRow {
  id: string
  section: Section
  titleZh: string
  expression: string
  note?: string
  status: 'conserved' | 'duplicate' | 'unresolved' | 'invalid'
  canonicalId?: string
  reason?: string
  unspecifiedPhases: number
}

const sectionTitles: Record<Section, string> = {
  a: '基础计量、电离与离子反应',
  b: '金属及金属化合物',
  c: '非金属、氧化还原',
  d: '溶液平衡、反应原理及工业情境',
  e: '电化学',
  f: '有机化学',
}

const topicalTags: Record<Section, readonly string[]> = {
  a: ['ion-reactions', 'reaction-basics'],
  b: ['elements', 'reaction-basics'],
  c: ['elements', 'redox'],
  d: ['equilibrium', 'aqueous-equilibrium'],
  e: ['electrochemistry', 'redox'],
  f: ['organic-reactions', 'organic'],
}

const identities: Record<string, Identity> = {
  'H₂': { speciesId: 'hydrogen', formula: 'H₂', nameZh: '氢气' },
  'O₂': { speciesId: 'oxygen', formula: 'O₂', nameZh: '氧气', structureId: 'mol-mymofizgzyhomd-uhfffaoysa-n' },
  'N₂': { speciesId: 'nitrogen', formula: 'N₂', nameZh: '氮气', structureId: 'mol-ijgrmhoshxdmsa-uhfffaoysa-n' },
  'H₂O': { speciesId: 'water', formula: 'H₂O', nameZh: '水', structureId: 'h2o' },
  'H⁺': { speciesId: 'proton', formula: 'H⁺', nameZh: '氢离子' },
  'H₃O⁺': { speciesId: 'hydronium', formula: 'H₃O⁺', nameZh: '水合氢离子' },
  'OH⁻': { speciesId: 'hydroxide', formula: 'OH⁻', nameZh: '氢氧根' },
  'H₂O₂': { speciesId: 'hydrogen-peroxide', formula: 'H₂O₂', nameZh: '过氧化氢', structureId: 'mol-mhajpdpjqmaiiy-uhfffaoysa-n' },
  'Na⁺': { speciesId: 'sodium-ion', formula: 'Na⁺', nameZh: '钠离子' },
  'Ag⁺': { speciesId: 'silver-ion', formula: 'Ag⁺', nameZh: '银离子' },
  'Cl⁻': { speciesId: 'chloride', formula: 'Cl⁻', nameZh: '氯离子' },
  AgCl: { speciesId: 'silver-chloride', formula: 'AgCl', nameZh: '氯化银' },
  'Fe²⁺': { speciesId: 'ferrous', formula: 'Fe²⁺', nameZh: '亚铁离子' },
  'Fe³⁺': { speciesId: 'ferric', formula: 'Fe³⁺', nameZh: '三价铁离子' },
  'Cu²⁺': { speciesId: 'cupric', formula: 'Cu²⁺', nameZh: '铜离子' },
  'Zn²⁺': { speciesId: 'zinc-ion', formula: 'Zn²⁺', nameZh: '锌离子' },
  'Al³⁺': { speciesId: 'aluminium-ion', formula: 'Al³⁺', nameZh: '铝离子' },
  'MnO₄⁻': { speciesId: 'permanganate', formula: 'MnO₄⁻', nameZh: '高锰酸根' },
  Cu: { speciesId: 'copper-metal', formula: 'Cu', nameZh: '铜' },
  Fe: { speciesId: 'iron-metal', formula: 'Fe', nameZh: '铁' },
  Zn: { speciesId: 'zinc-metal', formula: 'Zn', nameZh: '锌' },
  'CO₂': { speciesId: 'carbon-dioxide', formula: 'CO₂', nameZh: '二氧化碳', structureId: 'co2' },
  CO: { speciesId: 'carbon-monoxide', formula: 'CO', nameZh: '一氧化碳', structureId: 'mol-ugfairiumavxcw-uhfffaoysa-n' },
  'NO₂': { speciesId: 'nitrogen-dioxide', formula: 'NO₂', nameZh: '二氧化氮' },
  'N₂O₄': { speciesId: 'dinitrogen-tetroxide', formula: 'N₂O₄', nameZh: '四氧化二氮' },
  'NH₃': { speciesId: 'ammonia', formula: 'NH₃', nameZh: '氨', structureId: 'nh3' },
  'NH₄⁺': { speciesId: 'ammonium', formula: 'NH₄⁺', nameZh: '铵根' },
  'CH₄': { speciesId: 'methane', formula: 'CH₄', nameZh: '甲烷', structureId: 'ch4' },
  'C₂H₄': { speciesId: 'ethene', formula: 'C₂H₄', displayFormula: 'CH₂=CH₂', nameZh: '乙烯', structureId: 'mol-vggsqfucumxweo-uhfffaoysa-n' },
  'C₂H₂': { speciesId: 'ethyne', formula: 'C₂H₂', displayFormula: 'HC≡CH', nameZh: '乙炔', structureId: 'mol-hsfwrngvrcdjhi-uhfffaoysa-n' },
  'CH₃CH₃': { speciesId: 'ethane', formula: 'C₂H₆', displayFormula: 'CH₃CH₃', nameZh: '乙烷', structureId: 'mol-otmsdbzupauedd-uhfffaoysa-n' },
  'CH₃OH': { speciesId: 'methanol', formula: 'CH₄O', displayFormula: 'CH₃OH', nameZh: '甲醇', structureId: 'mol-okkjlvbelutlkv-uhfffaoysa-n' },
  'CH₃CH₂OH': { speciesId: 'ethanol', formula: 'C₂H₆O', displayFormula: 'CH₃CH₂OH', nameZh: '乙醇', structureId: 'mol-lfqscwfljhtthz-uhfffaoysa-n' },
  'CH₃OCH₃': { speciesId: 'dimethyl-ether', formula: 'C₂H₆O', displayFormula: 'CH₃OCH₃', nameZh: '二甲醚', structureId: 'mol-lcglnkutagevqw-uhfffaoysa-n' },
  'CH₃CHO': { speciesId: 'ethanal', formula: 'C₂H₄O', displayFormula: 'CH₃CHO', nameZh: '乙醛', structureId: 'mol-ikhguxgnuitlkf-uhfffaoysa-n' },
  'CH₃COOH': { speciesId: 'acetic-acid', formula: 'C₂H₄O₂', displayFormula: 'CH₃COOH', nameZh: '乙酸', structureId: 'mol-qtbsbxvteameqo-uhfffaoysa-n' },
  'CH₃COO⁻': { speciesId: 'acetate', formula: 'C₂H₃O₂⁻', displayFormula: 'CH₃COO⁻', nameZh: '乙酸根' },
  'C₆H₆': { speciesId: 'benzene', formula: 'C₆H₆', nameZh: '苯', structureId: 'mol-uhovqnzjysornb-uhfffaoysa-n' },
  'C₆H₅OH': { speciesId: 'phenol', formula: 'C₆H₆O', displayFormula: 'C₆H₅OH', nameZh: '苯酚', structureId: 'mol-iswsidioobjbqz-uhfffaoysa-n' },
  'C₁₂H₂₂O₁₁': { speciesId: 'sucrose', formula: 'C₁₂H₂₂O₁₁', nameZh: '蔗糖', structureId: 'mol-czmrcdwagmrecn-ugdnzrgbsa-n' },
  'CH₃CH(NH₂)COOH': { speciesId: 'alanine-formal-neutral', formula: 'C₃H₇NO₂', displayFormula: 'CH₃CH(NH₂)COOH', nameZh: '丙氨酸的中性结构简式' },
  'C₃H₈NO₂⁺': { speciesId: 'alanine-cation', formula: 'C₃H₈NO₂⁺', displayFormula: 'CH₃CH(NH₃⁺)COOH', nameZh: '丙氨酸阳离子' },
  'e⁻': { speciesId: 'electron', formula: 'e⁻', nameZh: '电子' },
}

const unresolvedIds = new Set(['v3-seed-f-35', 'v3-seed-f-38', 'v3-seed-f-39', 'v3-seed-f-40', 'v3-seed-f-41', 'v3-seed-f-42'])

/** Explicit chemistry relationships that are beyond lexical net equation matching. */
const linkedVariants: Record<string, { id: string; kind: EquationVariant['kind']; reason: string }> = {
  'v3-seed-b-13': { id: 'v3-seed-b-12', kind: 'reverse', reason: '碳酸钙与碳酸氢钙的同一净式逆写。' },
  'v3-seed-d-01': { id: 'v3-seed-a-09', kind: 'reverse', reason: '水的自偶电离与中和是同一净式的相反方向，教学条件分别保留。' },
  'v3-seed-d-04': { id: 'v3-seed-a-10', kind: 'reverse', reason: '氨／铵根的反向质子转移，水合作用在 H₃O⁺ 表达中显式记录。' },
  'v3-seed-d-06': { id: 'v3-seed-a-13', kind: 'reverse', reason: '同一碳酸体系的第二级质子转移，方向相反。' },
  'v3-seed-d-14': { id: 'v3-seed-a-17', kind: 'reverse', reason: '同一氯化银沉淀／溶解表达。' },
  'v3-seed-d-15': { id: 'v3-seed-a-20', kind: 'reverse', reason: '同一硫酸钡沉淀／溶解表达。' },
  'v3-seed-d-16': { id: 'v3-seed-a-21', kind: 'reverse', reason: '同一碳酸钙沉淀／溶解表达。' },
  'v3-seed-d-17': { id: 'v3-seed-a-22', kind: 'reverse', reason: '同一氢氧化镁沉淀／溶解表达。' },
  'v3-seed-d-25': { id: 'v3-seed-d-24', kind: 'reverse', reason: '同一水煤气变换平衡的逆向表达。' },
  'v3-seed-d-33': { id: 'v3-seed-a-01', kind: 'condition', reason: '同一产水净式的热化学情境。特定物态和反应焓需单独核对。' },
  'v3-seed-e-05': { id: 'v3-seed-e-02', kind: 'half-reaction', reason: '同一铜离子／铜电对的逆向半式。' },
  'v3-seed-e-10': { id: 'v3-seed-e-09', kind: 'half-reaction', reason: '同一酸性介质四电子氧／水电对的逆向半式。' },
  'v3-seed-e-11': { id: 'v3-seed-e-08', kind: 'half-reaction', reason: '同一碱性介质氧／氢氧根电对的逆向半式。' },
  'v3-seed-e-15': { id: 'v3-seed-a-01', kind: 'reverse', reason: '同一水／氢气和氧气净计量。电解场景需注明外界能量与装置。' },
  'v3-seed-e-17': { id: 'v3-seed-e-06', kind: 'half-reaction', reason: '同一酸性介质氢电对的逆向半式。' },
  'v3-seed-e-18': { id: 'v3-seed-e-07', kind: 'half-reaction', reason: '同一碱性介质氢电对的逆向半式。' },
  'v3-seed-f-17': { id: 'v3-seed-a-12', kind: 'molecular', reason: '分子式与净离子式关联，钠离子为旁观项。' },
}

export const flagshipSeedLinks: Readonly<Record<string, string>> = {
  'v3-seed-a-09': 'rx-strong-neutralization',
  'v3-seed-a-17': 'rx-agcl-precipitation',
  'v3-seed-b-25': 'rx-zinc-copper-cell',
  'v3-seed-b-27': 'rx-iron-comproportionation',
  'v3-seed-c-22': 'rx-no2-dimer-equilibrium',
  'v3-seed-f-02': 'rx-ethene-hydrogenation',
}

function reactionSection(row: AnnexRow): Section {
  return row.id.split('-')[2] as Section
}

function termFrom(parsed: ParsedEquationTerm): Term {
  const known = identities[parsed.formula]
  const identity = known ?? { speciesId: 'annex-formula:' + encodeURIComponent(parsed.formula), formula: parsed.formula }
  return { ...identity, coefficient: parsed.coefficient, phase: parsed.phase }
}

function normalizeStructuralNotation(expression: string) {
  return expression.replaceAll('CH₂=CH₂', 'C₂H₄').replaceAll('HC≡CH', 'C₂H₂').replaceAll('CH₃CH(NH₃⁺)COOH', 'C₃H₈NO₂⁺')
}

function evidenceOf(row: AnnexRow) {
  const section = reactionSection(row)
  return {
    id: row.id,
    title: 'Microchem 产品指令 v3 · 候选反应附录',
    locator: '附录 ' + section.toUpperCase() + ' ' + sectionTitles[section] + ' · 第 ' + Number(row.id.slice(-2)) + ' 条',
    kind: 'authored',
  } as const
}

function reactionFrom(row: AnnexRow): ReactionRecord {
  const section = reactionSection(row)
  const equation = parseEquation(normalizeStructuralNotation(row.expression))
  let products = equation.products.map(termFrom)
  let reactants = equation.reactants.map(termFrom)

  if (row.id === 'v3-seed-f-34' || row.id === 'v3-seed-f-36' || row.id === 'v3-seed-f-37') {
    const glucose = { speciesId: 'glucose', formula: 'C₆H₁₂O₆', nameZh: '葡萄糖', coefficient: 1 }
    if (row.id === 'v3-seed-f-34') {
      products = [glucose, { ...glucose, speciesId: 'fructose', nameZh: '果糖' }]
    } else {
      reactants = reactants.map((term) => term.formula === glucose.formula ? { ...term, ...glucose } : term)
    }
  }

  const modelKind = section === 'e' ? 'electrochemical' : equation.reversible ? 'equilibrium' : 'stoichiometry'
  return {
    id: row.id,
    revision: 1,
    titleZh: row.titleZh,
    aliases: [row.expression, ...reactants.flatMap(({ nameZh }) => nameZh ? [nameZh] : []), ...products.flatMap(({ nameZh }) => nameZh ? [nameZh] : [])],
    reactants,
    products,
    reversible: equation.reversible,
    conditions: row.note ? [row.note] : [],
    equationVariants: row.id === 'v3-seed-f-34' ? [{
      id: row.id + '-formula-variant', expression: row.expression, kind: 'molecular',
    }] : [],
    topics: topicalTags[section],
    modelKind,
    scope: 'advanced_reference',
    limitations: ['附录候选。仅已核算列出物种的原子与电荷，对条件、来源和结构对应保留复核。'],
    sources: [evidenceOf(row)],
    reviewState: { evidence: 'unreviewed', teacher: 'unreviewed' },
  }
}

function compileAnnex() {
  const audit: ReactionSeedAuditRow[] = []
  const records = new Map<string, ReactionRecord>()
  const signatures = new Map<string, string>()
  for (const row of annex) {
    const output = { ...row, section: reactionSection(row), unspecifiedPhases: 0 }
    if (unresolvedIds.has(row.id)) {
      audit.push({ ...output, status: 'unresolved', reason: '重复单元、端基或具体反应尚未定义，留在人工复核队列。' })
      continue
    }
    try {
      const reaction = reactionFrom(row)
      output.unspecifiedPhases = [...reaction.reactants, ...reaction.products]
        .filter((term) => term.speciesId !== 'electron' && !term.phase).length
      const checked = validateReaction(reaction)
      if (!checked.valid) {
        audit.push({ ...output, status: 'invalid', reason: checked.issues.map((issue) => issue.message).join(' ') })
        continue
      }

      const signature = reactionSignature(reaction)
      const relation = linkedVariants[row.id]
      const canonicalId = relation?.id ?? signatures.get(signature)
      if (canonicalId) {
        const original = records.get(canonicalId)
        if (!original) throw new Error('关联的候选记录缺失（' + canonicalId + '）。')
        const variant: EquationVariant = {
          id: row.id, expression: row.expression, titleZh: row.titleZh, conditions: reaction.conditions,
          kind: relation?.kind ?? 'reverse',
        }
        records.set(canonicalId, {
          ...original,
          aliases: [...(original.aliases ?? []), row.titleZh, row.expression],
          equationVariants: [...(original.equationVariants ?? []), variant],
          sources: [...(original.sources ?? []), evidenceOf(row)],
        })
        signatures.set(signature, canonicalId)
        audit.push({
          ...output, status: 'duplicate', canonicalId,
          reason: relation?.reason ?? '净式按系数最简化和方向归一后重复。',
        })
        continue
      }

      signatures.set(signature, reaction.id)
      records.set(reaction.id, reaction)
      audit.push({ ...output, status: 'conserved' })
    } catch (error) {
      audit.push({ ...output, status: 'invalid', reason: error instanceof Error ? error.message : '未知导入错误。' })
    }
  }
  return { records: Array.from(records.values()), audit }
}

const compiled = compileAnnex()

/** Validated annex candidates. They remain independent of manually designed playable scenes. */
export const reactionSeeds: ReactionRecord[] = compiled.records
/** Every authored source row, including duplicate and unresolved candidates. */
export const reactionSeedAudit: readonly ReactionSeedAuditRow[] = compiled.audit
