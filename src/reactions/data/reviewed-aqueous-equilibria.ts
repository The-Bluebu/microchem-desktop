import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

type NamedSpecies = readonly [string, string, string?]
const species: Record<string, NamedSpecies> = {
  'Ba²⁺': ['barium-ion', '钡离子'], 'BaF₂': ['barium-fluoride', '氟化钡'],
  'BaC₂O₄·2H₂O': ['barium-oxalate-dihydrate', '二水合草酸钡'],
  'Ba(OH)₂·8H₂O': ['barium-hydroxide-octahydrate', '八水合氢氧化钡'],
  'Ba₃(PO₄)₂': ['barium-phosphate', '磷酸钡'],
  'Pb²⁺': ['lead-ii-ion', '铅(Ⅱ)离子'], 'Pb(OH)₂': ['lead-ii-hydroxide', '氢氧化铅(Ⅱ)'],
  'PbF₂': ['lead-ii-fluoride', '氟化铅(Ⅱ)'], 'PbCl₂': ['lead-ii-chloride', '氯化铅(Ⅱ)'],
  'PbBr₂': ['lead-ii-bromide', '溴化铅(Ⅱ)'], 'Pb₃(PO₄)₂': ['lead-ii-phosphate', '磷酸铅(Ⅱ)'],
  'Sr²⁺': ['strontium-ion', '锶离子'], 'Sr(OH)₂·8H₂O': ['strontium-hydroxide-octahydrate', '八水合氢氧化锶'],
  'SrC₂O₄·H₂O': ['strontium-oxalate-monohydrate', '一水合草酸锶'],
  'Zn²⁺': ['zinc-ion', '锌离子'], 'ZnCO₃': ['zinc-carbonate', '碳酸锌'],
  'Zn(OH)₂': ['epsilon-zinc-hydroxide', 'ε 型氢氧化锌'], 'ZnSO₄': ['aqueous-zinc-sulfate-pair', '硫酸根合锌(Ⅱ)离子对'],
  'ZnCl⁺': ['aqueous-zinc-chloride-cation', '氯合锌(Ⅱ)离子'],
  'Mg²⁺': ['magnesium-ion', '镁离子'], 'MgSO₄': ['aqueous-magnesium-sulfate-pair', '硫酸根合镁离子对'],
  'MgF⁺': ['aqueous-magnesium-fluoride-cation', '氟合镁离子'], 'MgOH⁺': ['aqueous-magnesium-hydroxide-cation', '羟合镁离子'],
  'SrHCO₃⁺': ['aqueous-strontium-bicarbonate-cation', '碳酸氢根合锶离子'],
  'PbCl⁺': ['aqueous-lead-ii-chloride-cation', '氯合铅(Ⅱ)离子'],
  'Al³⁺': ['aluminium-ion', '铝离子'], 'AlF²⁺': ['aqueous-aluminium-fluoride-cation', '氟合铝(Ⅲ)离子'],
  'AlSO₄⁺': ['aqueous-aluminium-sulfate-cation', '硫酸根合铝(Ⅲ)离子'],
  'KAl₃(SO₄)₂(OH)₆': ['alunite', '明矾石'],
  'OH⁻': ['hydroxide', '氢氧根'], 'H⁺': ['proton', '氢离子'], 'H₂O': ['water', '水', 'h2o'],
  'F⁻': ['fluoride', '氟离子'], 'Cl⁻': ['chloride', '氯离子'], 'Br⁻': ['bromide', '溴离子'],
  'K⁺': ['potassium-ion', '钾离子'], 'PO₄³⁻': ['phosphate', '磷酸根'], 'C₂O₄²⁻': ['oxalate', '草酸根'],
  'CO₃²⁻': ['carbonate', '碳酸根'], 'HCO₃⁻': ['bicarbonate', '碳酸氢根'],
  'SO₄²⁻': ['sulfate', '硫酸根'],
}

const openStax = 'https://openstax.org/books/chemistry-2e/pages/j-solubility-products'
const phreeqc = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'
const usgsTable = 'https://pubs.usgs.gov/pp/1273f/report.pdf#page=27'

interface SolubilityRow {
  expression: string
  group: 'barium' | 'lead' | 'strontium' | 'zinc'
  ksp: string
  boundary: string
}

const solids: readonly SolubilityRow[] = [
  { expression: 'BaF₂(s) ⇌ Ba²⁺(aq) + 2 F⁻(aq)', group: 'barium', ksp: '2.4 × 10⁻⁵',
    boundary: '用于指定氟化钡固相和自由氟离子。氟化氢解离与含钡竞争固相需另计。' },
  { expression: 'BaC₂O₄·2H₂O(s) ⇌ Ba²⁺(aq) + C₂O₄²⁻(aq) + 2 H₂O(l)', group: 'barium', ksp: '1.1 × 10⁻⁷',
    boundary: '按表列二水合物。其他水合物、草酸逐级质子化及草酸根络合需要单独数据。' },
  { expression: 'Ba(OH)₂·8H₂O(s) ⇌ Ba²⁺(aq) + 2 OH⁻(aq) + 8 H₂O(l)', group: 'barium', ksp: '5.0 × 10⁻³',
    boundary: '仅指八水合固相。饱和时活度修正可能显著，水相 CO₂ 也会改变钡的分布。' },
  { expression: 'Ba₃(PO₄)₂(s) ⇌ 3 Ba²⁺(aq) + 2 PO₄³⁻(aq)', group: 'barium', ksp: '6 × 10⁻³⁹',
    boundary: '按表列组成和自由 PO₄³⁻。实际磷酸根通常在多个质子化态间分配。' },
  { expression: 'Pb(OH)₂(s) ⇌ Pb²⁺(aq) + 2 OH⁻(aq)', group: 'lead', ksp: '1.2 × 10⁻¹⁵',
    boundary: '形式固相沿用原表。实物可含不同水合氧化物；水相羟基络合和竞争固相需另计。' },
  { expression: 'PbF₂(s) ⇌ Pb²⁺(aq) + 2 F⁻(aq)', group: 'lead', ksp: '4 × 10⁻⁸',
    boundary: '组分为自由氟离子和二价铅。含其他卤离子的络合水相需另建模型。' },
  { expression: 'PbCl₂(s) ⇌ Pb²⁺(aq) + 2 Cl⁻(aq)', group: 'lead', ksp: '1.6 × 10⁻⁵',
    boundary: '本式的氯离子为自由种。较多氯离子时，不能以总铅替代自由 Pb²⁺。' },
  { expression: 'PbBr₂(s) ⇌ Pb²⁺(aq) + 2 Br⁻(aq)', group: 'lead', ksp: '4.6 × 10⁻⁶',
    boundary: '量值针对指定固相及自由离子。提高离子强度或引入卤素络合会改变表观溶解量。' },
  { expression: 'Pb₃(PO₄)₂(s) ⇌ 3 Pb²⁺(aq) + 2 PO₄³⁻(aq)', group: 'lead', ksp: '1 × 10⁻⁵⁴',
    boundary: '氯铅磷酸盐等其他固相和磷酸根质子化都须另计，不能据此判断实际含铅水样。' },
  { expression: 'Sr(OH)₂·8H₂O(s) ⇌ Sr²⁺(aq) + 2 OH⁻(aq) + 8 H₂O(l)', group: 'strontium', ksp: '3.2 × 10⁻⁴',
    boundary: '仅指表中八水合物，较高水相浓度须考虑活度修正。溶液与 CO₂ 的平衡另计。' },
  { expression: 'SrC₂O₄·H₂O(s) ⇌ Sr²⁺(aq) + C₂O₄²⁻(aq) + H₂O(l)', group: 'strontium', ksp: '4 × 10⁻⁷',
    boundary: '仅指表列一水合物。草酸质子化和其他固相不包含在本式。' },
  { expression: 'ZnCO₃(s) ⇌ Zn²⁺(aq) + CO₃²⁻(aq)', group: 'zinc', ksp: '2 × 10⁻¹⁰',
    boundary: '表列常数仅对应所示碳酸锌组成。碱式碳酸锌、溶液锌络合和 CO₂ 交换另计。' },
]

interface MediumRow {
  id: string
  title: string
  expression: string
  databaseKey: string
  logK: string
  condition: string
  boundary: string
  sourceUrl?: string
  alternateExpression?: string
}

const mineralRows: readonly MediumRow[] = [
  {
    id: 'epsilon-zinc-hydroxide-dissolution', title: 'ε 型氢氧化锌溶解平衡',
    expression: 'Zn(OH)₂(s) ⇌ Zn²⁺(aq) + 2 OH⁻(aq)',
    databaseKey: 'PHASES 的 Zn(OH)2(e) 酸溶行与 SOLUTION_SPECIES 水反应行',
    logK: '酸溶 log K 11.50，折成固相溶度积 log Ksp −16.50',
    condition: '以指定结晶固相为对象，转写时用同温水自解离，纯固相活度为 1。',
    boundary: '常数只适用于数据库的 ε 型，而非其他氢氧化锌晶型、无定形相或高 pH 配合体系。',
    alternateExpression: 'Zn(OH)₂(s) + 2 H⁺(aq) ⇌ Zn²⁺(aq) + 2 H₂O(l)',
  },
  {
    id: 'alunite-dissolution-acid-model', title: '明矾石的酸性溶解平衡',
    expression: 'KAl₃(SO₄)₂(OH)₆(s) + 6 H⁺(aq) ⇌ K⁺(aq) + 3 Al³⁺(aq) + 2 SO₄²⁻(aq) + 6 H₂O(l)',
    databaseKey: 'PHASES 的 Alunite 溶解反应',
    logK: '酸溶 log K −1.400',
    condition: '数据库中明矾石纯固相与酸性水相的热力学表示。',
    boundary: '自由离子与矿物模型的物种范围有限，硫酸的质子化、铝水解、共存固体与速率均需另计。',
  },
]

const associations: readonly MediumRow[] = [
  { id: 'magnesium-sulfate-aqueous-pair', title: '水相硫酸根合镁离子对',
    expression: 'Mg²⁺(aq) + SO₄²⁻(aq) ⇌ MgSO₄(aq)', databaseKey: 'SOLUTION_SPECIES 中 MgSO4(aq) 缔合行',
    logK: '缔合 log K 2.370', condition: '水相中自由 Mg²⁺ 与 SO₄²⁻ 可形成电中性的溶解态离子对。',
    boundary: '不计算固态镁盐的稳定性，也不将水相分析总镁直接换成 Mg²⁺。' },
  { id: 'magnesium-fluoride-aqueous-complex', title: '水相氟合镁(Ⅱ)离子',
    expression: 'Mg²⁺(aq) + F⁻(aq) ⇌ MgF⁺(aq)', databaseKey: 'SOLUTION_SPECIES 中 MgF+ 缔合行',
    logK: '缔合 log K 1.820', condition: '水相自由 F⁻ 与 Mg²⁺ 缔合。',
    boundary: '氟化镁固相及氟的质子化另有平衡；本式只计算一种溶解离子。' },
  { id: 'magnesium-first-hydrolysis', title: '镁离子的第一级水解',
    expression: 'Mg²⁺(aq) + H₂O(l) ⇌ MgOH⁺(aq) + H⁺(aq)', databaseKey: 'SOLUTION_SPECIES 中 MgOH+ 水解行',
    logK: '水解 log K −11.440', condition: '水相中水合镁发生一次质子转移。',
    boundary: '本式不同时求氢氧化镁沉淀或络合，不能据其一式求高 pH 总溶解镁。' },
  { id: 'zinc-sulfate-aqueous-pair', title: '水相硫酸根合锌(Ⅱ)离子对',
    expression: 'Zn²⁺(aq) + SO₄²⁻(aq) ⇌ ZnSO₄(aq)', databaseKey: 'SOLUTION_SPECIES 中 ZnSO4(aq) 缔合行',
    logK: '缔合 log K 2.37', condition: '水相中自由 Zn²⁺ 和硫酸根形成指定的电中性离子对。',
    boundary: '在强酸时硫酸氢根、较多硫酸根时更高配位态以及固态盐都需单独建模。' },
  { id: 'zinc-chloride-aqueous-complex', title: '水相氯合锌(Ⅱ)离子',
    expression: 'Zn²⁺(aq) + Cl⁻(aq) ⇌ ZnCl⁺(aq)', databaseKey: 'SOLUTION_SPECIES 中 ZnCl+ 缔合行',
    logK: '缔合 log K 0.43', condition: '水相中自由 Zn²⁺ 与一个 Cl⁻ 配位。',
    boundary: '高氯水相会出现多种氯合锌形态，不能将第一步形成常数当作总结合常数。' },
  { id: 'strontium-bicarbonate-aqueous-complex', title: '水相碳酸氢根合锶离子',
    expression: 'Sr²⁺(aq) + HCO₃⁻(aq) ⇌ SrHCO₃⁺(aq)', databaseKey: '印刷页 F19 表 6 · Sr²⁺ + HCO₃⁻ 的缔合行',
    logK: '缔合 log K 1.18', condition: '水相自由 Sr²⁺ 与 HCO₃⁻ 形成可溶离子。',
    boundary: '只适用于所示水相离子，其他无机碳形态和平衡固相需单独建模。', sourceUrl: usgsTable },
  { id: 'lead-chloride-aqueous-complex', title: '水相氯合铅(Ⅱ)离子',
    expression: 'Pb²⁺(aq) + Cl⁻(aq) ⇌ PbCl⁺(aq)', databaseKey: 'SOLUTION_SPECIES 中 PbCl+ 缔合行',
    logK: '缔合 log K 1.600', condition: '自由 Pb²⁺ 在含自由氯离子的水相形成一个配体的水相物种。',
    boundary: '与氯化铅(Ⅱ)固相及更高氯配位物并存时须解多个平衡。' },
  { id: 'aluminium-fluoride-aqueous-complex', title: '水相氟合铝(Ⅲ)离子',
    expression: 'Al³⁺(aq) + F⁻(aq) ⇌ AlF²⁺(aq)', databaseKey: 'SOLUTION_SPECIES 中 AlF+2 缔合行',
    logK: '缔合 log K 7.000', condition: '水相自由 F⁻ 和 Al³⁺ 形成一个配体的指定溶解态络合物。',
    boundary: '有更高氟配位、水解或沉淀时需分开建模。表中常数只对应这一个配位式。' },
  { id: 'aluminium-sulfate-aqueous-complex', title: '水相硫酸根合铝(Ⅲ)离子',
    expression: 'Al³⁺(aq) + SO₄²⁻(aq) ⇌ AlSO₄⁺(aq)', databaseKey: 'SOLUTION_SPECIES 中 AlSO4+ 缔合行',
    logK: '缔合 log K 3.5', condition: '含自由硫酸根和自由三价铝的水相中形成指定的可溶络合物。',
    boundary: '只指一配位态。强酸中硫酸氢根和其他 pH 条件下铝水解均需另外纳入。' },
]

function namedTerm<T extends { formula: string }>(term: T): T & Pick<Term, 'speciesId' | 'nameZh' | 'structureId'> {
  const named = species[term.formula]
  if (!named) throw new Error('水相平衡物种未登记：' + term.formula)
  const [speciesId, nameZh, structureId] = named
  return { ...term, speciesId, nameZh, structureId }
}

const reviewState = { evidence: 'source-reviewed', teacher: 'unreviewed' } as const
function withEquation(expression: string): Pick<ReactionRecord, 'reactants' | 'products' | 'reversible' | 'aliases' |
  'reviewState' | 'modelKind' | 'scope' | 'revision'> {
  const parsed = parseEquation(expression)
  return {
    reactants: parsed.reactants.map(namedTerm), products: parsed.products.map(namedTerm),
    reversible: parsed.reversible, aliases: [expression], revision: 1, reviewState,
    modelKind: 'equilibrium', scope: 'advanced_reference',
  }
}

const solidRecords: ReactionRecord[] = solids.map(({ expression, group, ksp, boundary }) => {
  const equation = withEquation(expression)
  const solid = equation.reactants[0]!
  return {
    ...equation,
    id: 'rx-reviewed-sp-' + solid.speciesId, titleZh: solid.nameZh + '溶解平衡',
    conditions: ['25 °C 水相与指定固相，纯固相活度为 1。含结晶水时，稀水相的水活度近似为 1。原表 Ksp = ' + ksp + '。'],
    phenomenon: '净溶解产生所列水相物种。离子活度积超过 Ksp 时，有形成指定固相的热力学趋势。',
    limitations: [boundary, '只载录表中平衡常数与指定固相，不给实际混合物的溶解度或析出速率。'],
    topics: ['precipitation', 'ion-reactions', 'aqueous-equilibrium'],
    sources: [{
      id: 'os-appendix-j-' + solid.speciesId, title: 'OpenStax Chemistry 2e · Appendix J',
      url: openStax, locator: '表 J1 · 25 °C · ' + group + ' 分组 · ' + solid.formula + ' 行', kind: 'textbook',
    }],
  }
})

function databaseEvidence(row: MediumRow): EvidenceRef {
  return {
    id: 'usgs-' + row.id, title: row.sourceUrl ? 'USGS Professional Paper 1273-F' : 'USGS PHREEQC · Attachment B',
    url: row.sourceUrl ?? phreeqc, locator: row.databaseKey, kind: 'reference',
  }
}
const otherRecords: ReactionRecord[] = [...mineralRows, ...associations].map((row) => {
  const reaction = withEquation(row.expression)
  const includesSolid = reaction.reactants.some(({ phase }) => phase === 's')
  return {
    ...reaction,
    id: 'rx-reviewed-' + row.id, titleZh: row.title,
    conditions: ['25 °C。' + row.condition + ' 常数按所列反应活度比和指定标准态，' + row.logK + '。'],
    phenomenon: includesSolid ? '指定矿物固相与所列水相组分分配。' : '游离离子与其指定水相物种按方程式分配。',
    limitations: [row.boundary, '录入值不随温度自动外推，浓度与活度的转换仍需适当的水相模型。'],
    sources: [databaseEvidence(row)],
    topics: includesSolid ? ['ion-reactions', 'aqueous-equilibrium', 'precipitation'] : ['ion-reactions', 'aqueous-equilibrium'],
    equationVariants: row.alternateExpression ? [{
      id: row.id + '-acid-form', expression: row.alternateExpression, kind: 'net-ionic', titleZh: '随来源列出的酸溶等价式',
    }] : undefined,
  }
})

export const reviewedAqueousEquilibria: ReactionRecord[] = [...solidRecords, ...otherRecords]
