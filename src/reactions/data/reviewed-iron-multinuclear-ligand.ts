import { parseEquation, type ReactionRecord, type Term } from '../core'

const sourceUrl = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'
type NamedSpecies = readonly [id: string, nameZh: string, structureId?: string]

const species: Readonly<Record<string, NamedSpecies>> = {
  'Fe³⁺': ['ferric', '三价铁离子'],
  'Fe²⁺': ['ferrous', '亚铁离子'],
  'H⁺': ['proton', '氢离子'],
  'H₂O': ['water', '水', 'h2o'],
  'HS⁻': ['hydrogen-sulfide-ion', '硫氢根'],
  'HPO₄²⁻': ['hydrogen-phosphate', '磷酸氢根'],
  '[Fe₃(OH)₄]⁵⁺': ['aqueous-iron-iii-trinuclear-hydroxido-cation', '三核四羟基合铁(Ⅲ)离子'],
  'Fe(HS)₂': ['aqueous-iron-ii-bisulfide', '二硫氢合铁(Ⅱ)水相物种'],
  '[Fe(HS)₃]⁻': ['aqueous-iron-ii-trisulfide-anion', '三硫氢合铁(Ⅱ)阴离子'],
  'FeHPO₄': ['aqueous-iron-ii-hydrogen-phosphate-pair', '磷酸氢铁(Ⅱ)水相离子对'],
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
    id: 'iron-iii-trinuclear-hydrolysis', title: '铁(Ⅲ)生成三核四羟基合物的水解平衡',
    raw: '3 Fe+3 + 4 H2O = Fe3(OH)4+5 + 4 H+', expression: '3 Fe³⁺(aq) + 4 H₂O(l) ⇌ [Fe₃(OH)₄]⁵⁺(aq) + 4 H⁺(aq)', logK: '−6.3',
    explanation: '三个铁(Ⅲ)共用四个羟基，只释放四个质子，聚合度上升后每个铁平均给出的质子少于单核水解。',
    boundary: '这是以游离铁(Ⅲ)为基准的多核累积常数，只描述一个三核形态。更高聚合度、固相和真实聚合速率另计，不能用单核常数外推。',
  },
  {
    id: 'iron-ii-bisulfide-formation', title: '亚铁与两份硫氢根形成二硫氢合铁(Ⅱ)',
    raw: 'Fe+2 + 2HS- = Fe(HS)2', expression: 'Fe²⁺(aq) + 2 HS⁻(aq) ⇌ Fe(HS)₂(aq)', logK: '8.95',
    explanation: '在还原性、富硫氢根的水中，亚铁可与两份 HS⁻ 形成电中性水相物种。',
    boundary: '常数按 HS⁻ 活度表示，只在原表定义的硫化物体系内成立。硫化亚铁固相、多硫物种和氧化条件另计。',
  },
  {
    id: 'iron-ii-trisulfide-formation', title: '亚铁与三份硫氢根形成三硫氢合铁(Ⅱ)阴离子',
    raw: 'Fe+2 + 3HS- = Fe(HS)3-', expression: 'Fe²⁺(aq) + 3 HS⁻(aq) ⇌ [Fe(HS)₃]⁻(aq)', logK: '10.987',
    explanation: '第三份 HS⁻ 配位后净电荷转负，说明高硫氢根活度下亚铁可进入阴离子形态。',
    boundary: '只描述单核三配位物种。该形态的实际比例取决于 pH、总硫和氧化还原条件，本行不给出分布计算。',
  },
  {
    id: 'iron-ii-hydrogen-phosphate-pairing', title: '亚铁与磷酸氢根形成水相离子对',
    raw: 'Fe+2 + HPO4-2 = FeHPO4', expression: 'Fe²⁺(aq) + HPO₄²⁻(aq) ⇌ FeHPO₄(aq)', logK: '3.6',
    explanation: '亚铁与磷酸氢根缔合成电中性离子对，是中性至微碱性水中磷被铁固定的一个水相途径。',
    boundary: '离子对不等于磷酸铁固相。真实磷固定还涉及固相沉淀、吸附与氧化，本行只给出 25 °C 的缔合常数。',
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

export const reviewedIronMultinuclearLigand: ReactionRecord[] = rows.map((row) => {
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
    topics: ['aqueous-equilibrium', 'ion-reactions', 'equilibrium'],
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