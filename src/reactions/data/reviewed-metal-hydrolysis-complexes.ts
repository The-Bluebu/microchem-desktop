import { parseEquation, type ReactionRecord, type Term } from '../core'

const sourceUrl = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'
type NamedSpecies = readonly [id: string, nameZh: string, structureId?: string]

const species: Readonly<Record<string, NamedSpecies>> = {
  'Fe³⁺': ['ferric', '三价铁离子'],
  'Fe²⁺': ['ferrous', '亚铁离子'],
  'Zn²⁺': ['zinc-ion', '锌离子'],
  'Mg²⁺': ['magnesium-ion', '镁离子'],
  'H⁺': ['proton', '氢离子'],
  'H₂O': ['water', '水', 'h2o'],
  'F⁻': ['fluoride', '氟离子'],
  'Cl⁻': ['chloride', '氯离子'],
  'CO₃²⁻': ['carbonate', '碳酸根'],
  'Fe(OH)₂⁺': ['aqueous-iron-iii-dihydroxido-cation', '二羟基合铁(Ⅲ)离子'],
  '[Fe(OH)₄]⁻': ['aqueous-iron-iii-tetrahydroxido-anion', '四羟基合铁(Ⅲ)阴离子'],
  'FeCl₃': ['aqueous-iron-iii-trichloride', '三氯合铁(Ⅲ)水相物种'],
  'FeF²⁺': ['aqueous-iron-iii-fluoride-cation', '一氟合铁(Ⅲ)离子'],
  'FeF₂⁺': ['aqueous-iron-iii-difluoride-cation', '二氟合铁(Ⅲ)离子'],
  'FeF₃': ['aqueous-iron-iii-trifluoride', '三氟合铁(Ⅲ)水相物种'],
  'ZnOH⁺': ['aqueous-zinc-hydroxido-cation', '羟基合锌(Ⅱ)离子'],
  'FeF⁺': ['aqueous-iron-ii-fluoride-cation', '一氟合铁(Ⅱ)离子'],
  '[HF₂]⁻': ['hydrogen-difluoride-anion', '二氟合氢酸根'],
  'MgCO₃': ['aqueous-magnesium-carbonate-pair', '碳酸镁水相离子对'],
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
    id: 'iron-iii-second-hydrolysis', title: '铁(Ⅲ)的第二级水解平衡',
    raw: 'Fe+3 + 2 H2O = Fe(OH)2+ + 2 H+', expression: 'Fe³⁺(aq) + 2 H₂O(l) ⇌ Fe(OH)₂⁺(aq) + 2 H⁺(aq)', logK: '−5.67',
    explanation: '第二级水解从游离铁(Ⅲ)再消耗两份水并释放两个质子，产物带一个正电荷。',
    boundary: '表列常数以游离铁(Ⅲ)和质子活度为基准，只描述单核水解步骤。聚合羟合物、固相沉淀和真实动力学另计。',
  },
  {
    id: 'iron-iii-fourth-hydrolysis', title: '铁(Ⅲ)第四级水解生成四羟基合铁(Ⅲ)阴离子',
    raw: 'Fe+3 + 4 H2O = Fe(OH)4- + 4 H+', expression: 'Fe³⁺(aq) + 4 H₂O(l) ⇌ [Fe(OH)₄]⁻(aq) + 4 H⁺(aq)', logK: '−21.6',
    explanation: '四份水给出四个羟基和四个质子，净式保留了高 pH 侧的阴离子形态。',
    boundary: '铁(Ⅲ)在强碱中还能生成多核物种。本条只覆盖单核四羟基形态，不能据此判定真实溶液中的物种分布。',
  },
  {
    id: 'iron-iii-trichloride-aqueous-formation', title: '三氯合铁(Ⅲ)水相物种的总形成平衡',
    raw: 'Fe+3 + 3 Cl- = FeCl3', expression: 'Fe³⁺(aq) + 3 Cl⁻(aq) ⇌ FeCl₃(aq)', logK: '1.13',
    explanation: '三份氯配体与铁(Ⅲ)形成电中性水相物种，浓缩盐酸中黄褐色加深与此类配位有关。',
    boundary: 'FeCl₃ 在这里是水相物种，不是固体氯化铁。颜色与配位数的对应关系需要独立光谱证据。',
  },
  {
    id: 'iron-iii-fluoride-aqueous-formation', title: '一氟合铁(Ⅲ)离子的水相形成平衡',
    raw: 'Fe+3 + F- = FeF+2', expression: 'Fe³⁺(aq) + F⁻(aq) ⇌ FeF²⁺(aq)', logK: '6.2',
    explanation: '一份氟离子与游离铁(Ⅲ)配位，产物仍带两个正电荷。',
    boundary: '总形成常数只约束组成与电荷。实际配位分布还取决于氟活度、pH 与其他配体。',
  },
  {
    id: 'iron-iii-difluoride-aqueous-formation', title: '二氟合铁(Ⅲ)离子的水相形成平衡',
    raw: 'Fe+3 + 2 F- = FeF2+', expression: 'Fe³⁺(aq) + 2 F⁻(aq) ⇌ FeF₂⁺(aq)', logK: '10.8',
    explanation: '第二份氟配体进入后净电荷降为一个正电荷，逐级常数明显大于第一级。',
    boundary: '逐级常数按游离铁(Ⅲ)为基准表示，不能直接当作相邻形态之间的连续平衡常数。',
  },
  {
    id: 'iron-iii-trifluoride-aqueous-formation', title: '三氟合铁(Ⅲ)水相物种的总形成平衡',
    raw: 'Fe+3 + 3 F- = FeF3', expression: 'Fe³⁺(aq) + 3 F⁻(aq) ⇌ FeF₃(aq)', logK: '14.0',
    explanation: '三份氟配体与铁(Ⅲ)形成电中性水相物种，氟过量时游离铁显著减少。',
    boundary: '本行只是水相物种的组成平衡。若生成固体氟化物，需另设固相及其溶度积。',
  },
  {
    id: 'zinc-ii-first-hydrolysis', title: '锌(Ⅱ)的第一级水解平衡',
    raw: 'Zn+2 + H2O = ZnOH+ + H+', expression: 'Zn²⁺(aq) + H₂O(l) ⇌ ZnOH⁺(aq) + H⁺(aq)', logK: '−8.96',
    explanation: '一份水给出一个羟基并释放一个质子，产物带一个正电荷。',
    boundary: '只描述单核第一级水解。锌酸根的进一步水解、聚合及氢氧化锌沉淀分别处理。',
  },
  {
    id: 'iron-ii-fluoride-aqueous-formation', title: '一氟合铁(Ⅱ)离子的水相形成平衡',
    raw: 'Fe+2 + F- = FeF+', expression: 'Fe²⁺(aq) + F⁻(aq) ⇌ FeF⁺(aq)', logK: '1.000',
    explanation: '亚铁与一份氟配位后净电荷降为一个正电荷。',
    boundary: '亚铁的氟配位远弱于铁(Ⅲ)。两套常数不能混用，也不能据此推断氧化还原电位。',
  },
  {
    id: 'hydrogen-difluoride-formation', title: '二氟合氢酸根的生成平衡',
    raw: 'H+ + 2 F- = HF2-', expression: 'H⁺(aq) + 2 F⁻(aq) ⇌ [HF₂]⁻(aq)', logK: '3.760',
    explanation: '一个质子与两份氟离子形成二氟合氢酸根，浓氢氟酸中这一同离子缔合使表观酸度高于按单一 HF 的估算。',
    boundary: '该式只描述水相缔合。氢氟酸的腐蚀性、玻璃反应速率和真实活度系数不在本行范围内。',
  },
  {
    id: 'magnesium-carbonate-aqueous-pairing', title: '碳酸镁水相离子对的缔合平衡',
    raw: 'Mg+2 + CO3-2 = MgCO3', expression: 'Mg²⁺(aq) + CO₃²⁻(aq) ⇌ MgCO₃(aq)', logK: '2.98',
    explanation: '游离镁与碳酸根形成电中性水相离子对，不产生固相。',
    boundary: '离子对与碳酸镁固体是不同身份。实测溶解度高于按纯固相溶度积的理想估算时，离子对只是可能原因之一。',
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

export const reviewedMetalHydrolysisComplexes: ReactionRecord[] = rows.map((row) => {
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
    conditions: ['采用 USGS 原表方向的活度基准，25 °C 的 log₁₀ K = ' + row.logK + '。'],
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