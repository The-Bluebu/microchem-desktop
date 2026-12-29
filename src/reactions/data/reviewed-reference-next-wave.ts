import { parseEquation, type ReactionRecord, type Term } from '../core'

const sourceUrl = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'
type NamedSpecies = readonly [id: string, nameZh: string, structureId?: string]

const species: Readonly<Record<string, NamedSpecies>> = {
  'B(OH)₃': ['boric-acid', '硼酸'],
  'F⁻': ['fluoride', '氟离子'],
  'H⁺': ['proton', '氢离子'],
  'H₂O': ['water', '水', 'h2o'],
  '[BF(OH)₃]⁻': ['aqueous-boron-fluoride-trihydroxido-anion', '一氟三羟基合硼阴离子'],
  '[BF₂(OH)₂]⁻': ['aqueous-boron-difluoride-dihydroxido-anion', '二氟二羟基合硼阴离子'],
  '[BF₃(OH)]⁻': ['aqueous-boron-trifluoride-hydroxido-anion', '三氟一羟基合硼阴离子'],
  'BF₄⁻': ['tetrafluoroborate', '四氟硼酸根'],
  'Mn²⁺': ['manganese-ii-ion', '锰(Ⅱ)离子'],
  'Mn³⁺': ['manganese-iii-ion', '锰(Ⅲ)离子'],
  'Cl⁻': ['chloride', '氯离子'],
  '[MnCl₃]⁻': ['aqueous-manganese-ii-trichloride-anion', '三氯合锰(Ⅱ)离子'],
  'e⁻': ['electron', '电子'],
  'Al³⁺': ['aluminium-ion', '铝离子'],
  '[AlF₂]⁺': ['aqueous-aluminium-difluoride-cation', '二氟合铝(Ⅲ)离子'],
  'AlF₃': ['aqueous-aluminium-trifluoride', '三氟合铝(Ⅲ)水相物种'],
  '[AlF₄]⁻': ['aqueous-aluminium-tetrafluoride-anion', '四氟合铝(Ⅲ)离子'],
  '[AlF₅]²⁻': ['aqueous-aluminium-pentafluoride-anion', '五氟合铝(Ⅲ)离子'],
}

interface SourceRow {
  id: string
  title: string
  raw: string
  expression: string
  logK: string
  explanation: string
  boundary: string
  halfReaction?: true
}

const rows: readonly SourceRow[] = [
  {
    id: 'boron-fluoride-trihydroxido-association', title: '硼酸与一个氟离子的水相缔合平衡',
    raw: 'H3BO3 + F- = BF(OH)3-',
    expression: 'B(OH)₃(aq) + F⁻(aq) ⇌ [BF(OH)₃]⁻(aq)', logK: '−0.400',
    explanation: '产物同时记入三个羟基和一个氟，硼的形式氧化数保持 +3。',
    boundary: '这条总式对应一个水相物种。其他硼酸形态及含氟物种各用对应的平衡式。',
  },
  {
    id: 'boron-difluoride-dihydroxido-formation', title: '二氟二羟基合硼阴离子的总生成平衡',
    raw: 'H3BO3 + 2 F- + H+ = BF2(OH)2- + H2O',
    expression: 'B(OH)₃(aq) + 2 F⁻(aq) + H⁺(aq) ⇌ [BF₂(OH)₂]⁻(aq) + H₂O(l)', logK: '7.63',
    explanation: '原表以硼酸、两个游离氟离子及一个质子为基准，产物侧计入一份液态水。',
    boundary: '化学计量只约束总式。实际水相分布还取决于活度与其他含硼、含氟物种。',
  },
  {
    id: 'boron-trifluoride-hydroxido-formation', title: '三氟一羟基合硼阴离子的总生成平衡',
    raw: 'H3BO3 + 2 H+ + 3 F- = BF3OH- + 2 H2O',
    expression: 'B(OH)₃(aq) + 2 H⁺(aq) + 3 F⁻(aq) ⇌ [BF₃(OH)]⁻(aq) + 2 H₂O(l)', logK: '13.67',
    explanation: '水相产物仍保留一个羟基。净式体现三个氟配体和两个水分子的计量关系。',
    boundary: '化学式确定的是组成和电荷。该表行未给出微观反应路径或结构参数。',
  },
  {
    id: 'tetrafluoroborate-aqueous-formation', title: '四氟硼酸根的水相总生成平衡',
    raw: 'H3BO3 + 3 H+ + 4 F- = BF4- + 3 H2O',
    expression: 'B(OH)₃(aq) + 3 H⁺(aq) + 4 F⁻(aq) ⇌ BF₄⁻(aq) + 3 H₂O(l)', logK: '20.28',
    explanation: '三个氧在产物侧全部计入水，溶解态四氟硼酸根含四个氟且带一个负电荷。',
    boundary: '净式使用表列质子与氟离子的活度基准。各水相物种比例仍需联立求解。',
  },
  {
    id: 'manganese-ii-trichloride-aqueous-association', title: '三氯合锰(Ⅱ)离子的水相总缔合平衡',
    raw: 'Mn+2 + 3 Cl- = MnCl3-',
    expression: 'Mn²⁺(aq) + 3 Cl⁻(aq) ⇌ [MnCl₃]⁻(aq)', logK: '−0.310',
    explanation: '三个氯离子合计带三个负电荷，缔合产物带一个负电荷，锰仍为二价。',
    boundary: '此行只描述溶解态三氯物种。游离锰和一氯、二氯物种应在分布计算中分别计量。',
  },
  {
    id: 'manganese-ii-iii-aqueous-oxidation-half', title: '水相锰(Ⅱ)与锰(Ⅲ)的氧化还原半式',
    raw: 'Mn+2 = Mn+3 + e-',
    expression: 'Mn²⁺(aq) ⇌ Mn³⁺(aq) + e⁻', logK: '−25.510',
    explanation: '按原表方向，一份水相锰(Ⅱ)氧化为锰(Ⅲ)时记出一份电子。',
    boundary: 'e⁻ 是电子活度与氧化还原的形式记账项。半式需与另一半式配对，表列 log₁₀ K 的物理量是平衡常数的对数。',
    halfReaction: true,
  },
  {
    id: 'aluminium-difluoride-aqueous-association', title: '二氟合铝(Ⅲ)离子的水相总缔合平衡',
    raw: 'Al+3 + 2 F- = AlF2+',
    expression: 'Al³⁺(aq) + 2 F⁻(aq) ⇌ [AlF₂]⁺(aq)', logK: '12.700',
    explanation: '两份氟离子与一份铝(Ⅲ)合计保留一个正电荷。',
    boundary: '这是以游离铝和游离氟为基准的总形成式。相邻含氟物种与铝水解分别计量。',
  },
  {
    id: 'aluminium-trifluoride-aqueous-association', title: '电中性三氟合铝(Ⅲ)水相物种的总缔合平衡',
    raw: 'Al+3 + 3 F- = AlF3',
    expression: 'Al³⁺(aq) + 3 F⁻(aq) ⇌ AlF₃(aq)', logK: '16.800',
    explanation: '一份铝(Ⅲ)与三份氟离子的净电荷合计为零。',
    boundary: '表列 AlF₃ 是水相物种。若考虑同组成固体，须另设固相及其平衡。',
  },
  {
    id: 'aluminium-tetrafluoride-aqueous-association', title: '四氟合铝(Ⅲ)离子的水相总缔合平衡',
    raw: 'Al+3 + 4 F- = AlF4-',
    expression: 'Al³⁺(aq) + 4 F⁻(aq) ⇌ [AlF₄]⁻(aq)', logK: '19.400',
    explanation: '在总组分计量中加入第四份氟离子后，水相产物带一个负电荷。',
    boundary: '表行给出组成和总平衡关系。物种的空间构型及水合壳需要独立结构证据。',
  },
  {
    id: 'aluminium-pentafluoride-aqueous-association', title: '五氟合铝(Ⅲ)离子的水相总缔合平衡',
    raw: 'Al+3 + 5 F- = AlF5-2',
    expression: 'Al³⁺(aq) + 5 F⁻(aq) ⇌ [AlF₅]²⁻(aq)', logK: '20.600',
    explanation: '一份铝和五份氟在产物侧合计保留两个负电荷。',
    boundary: '表列五氟与六氟总形成常数的数值相同。两种物种的配体数不同，分布用各自的活度表达式求解。',
  },
]

function identify(term: Omit<Term, 'speciesId'>): Term {
  const known = species[term.formula]
  if (!known || (!term.phase && term.formula !== 'e⁻')) {
    throw new Error('USGS 水相记录缺少物种或相态信息 ' + term.formula)
  }
  const [speciesId, nameZh, structureId] = known
  return { ...term, speciesId, nameZh, ...(structureId ? { structureId } : {}) }
}

export const reviewedReferenceNextWave: ReactionRecord[] = rows.map((row) => {
  const parsed = parseEquation(row.expression)
  return {
    id: 'rx-reviewed-' + row.id,
    titleZh: row.title,
    revision: 1,
    reactants: parsed.reactants.map(identify),
    products: parsed.products.map(identify),
    reversible: parsed.reversible,
    modelKind: row.halfReaction ? 'electrochemical' : 'equilibrium',
    scope: 'advanced_reference',
    topics: ['aqueous-equilibrium', 'ion-reactions', ...(row.halfReaction ? ['redox', 'electrochemistry'] : [])],
    phenomenon: row.explanation,
    conditions: ['采用 USGS 原表方向的活度基准。表列 log₁₀ K = ' + row.logK + '。'],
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
