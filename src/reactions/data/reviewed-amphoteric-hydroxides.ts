import { parseEquation, type ReactionRecord, type Term } from '../core'

const sourceUrl = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'
type NamedSpecies = readonly [id: string, nameZh: string, structureId?: string]

const species: Readonly<Record<string, NamedSpecies>> = {
  'Zn²⁺': ['zinc-ion', '锌离子'],
  'Cu²⁺': ['cupric', '铜(Ⅱ)离子'],
  'H⁺': ['proton', '氢离子'],
  'H₂O': ['water', '水', 'h2o'],
  '[Zn(OH)₃]⁻': ['aqueous-zinc-trihydroxido-anion', '三羟基合锌(Ⅱ)阴离子'],
  '[Zn(OH)₄]²⁻': ['aqueous-zinc-tetrahydroxido-anion', '四羟基合锌(Ⅱ)阴离子'],
  '[Cu(OH)₃]⁻': ['aqueous-copper-ii-trihydroxido-anion', '三羟基合铜(Ⅱ)阴离子'],
  '[Cu(OH)₄]²⁻': ['aqueous-copper-ii-tetrahydroxido-anion', '四羟基合铜(Ⅱ)阴离子'],
}

interface SourceRow {
  id: string
  title: string
  raw: string
  expression: string
  logK: string
  explanation: string
  boundary: string
}

const rows: readonly SourceRow[] = [
  {
    id: 'zinc-ii-third-hydrolysis', title: '锌(Ⅱ)第三级水解生成三羟基合锌(Ⅱ)阴离子',
    raw: 'Zn+2 + 3 H2O = Zn(OH)3- + 3 H+', expression: 'Zn²⁺(aq) + 3 H₂O(l) ⇌ [Zn(OH)₃]⁻(aq) + 3 H⁺(aq)', logK: '−28.400',
    explanation: '第三份水给出第三个羟基并释放第三个质子，产物由阳离子转为带一个负电荷的羟合物。',
    boundary: '这是以游离锌为基准的累积常数，只描述单核形态。氢氧化锌固相、多核羟合物和真实活度系数另计。',
  },
  {
    id: 'zinc-ii-fourth-hydrolysis', title: '锌(Ⅱ)第四级水解生成四羟基合锌(Ⅱ)阴离子',
    raw: 'Zn+2 + 4 H2O = Zn(OH)4-2 + 4 H+', expression: 'Zn²⁺(aq) + 4 H₂O(l) ⇌ [Zn(OH)₄]²⁻(aq) + 4 H⁺(aq)', logK: '−41.200',
    explanation: '强碱过量时第四份水继续配位，生成带两个负电荷的四羟基合锌(Ⅱ)阴离子，即通常所说的锌酸根形态。',
    boundary: '常数只说明该单核阴离子在平衡中的相对稳定。教材中“锌溶于强碱”还涉及氢氧化锌固相的溶解与传质，不由本行单独给出。',
  },
  {
    id: 'copper-ii-third-hydrolysis', title: '铜(Ⅱ)第三级水解生成三羟基合铜(Ⅱ)阴离子',
    raw: 'Cu+2 + 3 H2O = Cu(OH)3- + 3 H+', expression: 'Cu²⁺(aq) + 3 H₂O(l) ⇌ [Cu(OH)₃]⁻(aq) + 3 H⁺(aq)', logK: '−26.900',
    explanation: '第三份水配位后净电荷转负，铜(Ⅱ)在高 pH 侧出现阴离子羟合形态。',
    boundary: '单核羟合物与氢氧化铜固相是不同身份。真实强碱溶液还可能存在多核物种，本行不作推断。',
  },
  {
    id: 'copper-ii-fourth-hydrolysis', title: '铜(Ⅱ)第四级水解生成四羟基合铜(Ⅱ)阴离子',
    raw: 'Cu+2 + 4 H2O = Cu(OH)4-2 + 4 H+', expression: 'Cu²⁺(aq) + 4 H₂O(l) ⇌ [Cu(OH)₄]²⁻(aq) + 4 H⁺(aq)', logK: '−39.600',
    explanation: '第四份水完成配位，产物带两个负电荷，与锌的对应形态同构。',
    boundary: '这是 25 °C 的累积水解常数，不含固相溶解、氧化或与氨等其它配体的竞争。',
  },
]

function identify(term: Omit<Term, 'speciesId'>): Term {
  const known = species[term.formula]
  if (!known || !term.phase) {
    throw new Error('USGS 水相记录缺少物种或相态信息 ' + term.formula)
  }
  const [speciesId, nameZh, structureId] = known
  return { ...term, speciesId, nameZh, ...(structureId ? { structureId } : {}) }
}

export const reviewedAmphotericHydroxides: ReactionRecord[] = rows.map((row) => {
  const parsed = parseEquation(row.expression)
  return {
    id: 'rx-reviewed-' + row.id,
    titleZh: row.title,
    revision: 1,
    reactants: parsed.reactants.map(identify),
    products: parsed.products.map(identify),
    reversible: parsed.reversible,
    modelKind: 'equilibrium',
    scope: 'advanced_reference',
    topics: ['aqueous-equilibrium', 'ion-reactions', 'equilibrium', 'elements'],
    phenomenon: row.explanation,
    conditions: ['采用 USGS 原表方向的活度基准，25 °C 的累积 log₁₀ K = ' + row.logK + '。'],
    limitations: [row.boundary],
    sources: [{
      id: 'usgs-phreeqc-v1-solute-' + row.id,
      title: 'USGS PHREEQC · Attachment B',
      url: sourceUrl,
      kind: 'data',
      locator: 'phreeqc.dat · SOLUTION_SPECIES · ' + row.raw + ' · log₁₀ K = ' + row.logK,
    }],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})