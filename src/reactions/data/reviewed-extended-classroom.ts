import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

const phreeqc = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'
const openstax = 'https://openstax.org/books/chemistry-2e/pages/'
const phreeqcManual = 'https://water.usgs.gov/water-resources/software/PHREEQC/documentation/phreeqc3-html/'
const logConvention: Readonly<Record<'PHASES' | 'SOLUTION_SPECIES', EvidenceRef>> = {
  PHASES: {
    id: 'usgs-phreeqc-phases-log-25c', title: 'USGS PHREEQC Version 3 · PHASES',
    url: phreeqcManual + 'phreeqc3-36.htm',
    locator: 'log_k 参数定义为 25 °C 的平衡常数常用对数', kind: 'reference',
  },
  SOLUTION_SPECIES: {
    id: 'usgs-phreeqc-solution-log-25c', title: 'USGS PHREEQC Version 3 · SOLUTION_SPECIES',
    url: phreeqcManual + 'phreeqc3-50.htm#50593793_96148',
    locator: 'log_k 参数定义为 25 °C 的平衡常数常用对数', kind: 'reference',
  },
}

type NamedSpecies = readonly [id: string, nameZh: string, structureId?: string]
const named: Readonly<Record<string, NamedSpecies>> = {
  'Ca²⁺': ['calcium-ion', '钙离子'], 'Mg²⁺': ['magnesium-ion', '镁离子'], 'Mn²⁺': ['manganese-ii-ion', '锰(Ⅱ)离子'],
  'Fe²⁺': ['ferrous', '亚铁离子'], 'Fe³⁺': ['ferric', '三价铁离子'], 'Al³⁺': ['aluminium-ion', '铝离子'],
  'Na⁺': ['sodium-ion', '钠离子'], 'K⁺': ['potassium-ion', '钾离子'], 'H⁺': ['proton', '氢离子'], 'OH⁻': ['hydroxide', '氢氧根'],
  'CO₃²⁻': ['carbonate', '碳酸根'], 'SO₄²⁻': ['sulfate', '硫酸根'],
  'PO₄³⁻': ['phosphate', '磷酸根'],
  '[Al(OH)₄]⁻': ['tetrahydroxoaluminate', '四羟基合铝酸根'],
  'H₄SiO₄': ['orthosilicic-acid', '正硅酸'], 'H₃SiO₄⁻': ['orthosilicate-monodeprotonated', '正硅酸一级解离产物'],
  'H₂O': ['water', '水', 'h2o'],
  'CaMg(CO₃)₂': ['dolomite', '白云石'], 'MnCO₃': ['rhodochrosite', '菱锰矿'],
  'SiO₂': ['quartz', '石英'], 'Al₂Si₂O₅(OH)₄': ['kaolinite', '高岭石'],
  'NaAlSi₃O₈': ['albite', '钠长石'], 'CaAl₂Si₂O₈': ['anorthite', '钙长石'], 'KAlSi₃O₈': ['potassium-feldspar', '钾长石'],
  'KAl₃Si₃O₁₀(OH)₂': ['potassium-mica', '钾云母'], 'Mg₅Al₂Si₃O₁₀(OH)₈': ['chlorite-14a', '绿泥石 14 Å 相'],
  'Mg₃Si₄O₁₀(OH)₂': ['talc', '滑石'], 'Fe₂O₃': ['iron-iii-oxide', '赤铁矿（氧化铁）'],
  'FeOOH': ['goethite', '针铁矿'], 'Fe₃(PO₄)₂·8H₂O': ['vivianite', '蓝铁矿'],
  'CaSO₄': ['aqueous-calcium-sulfate-pair', '硫酸根合钙离子对'],
  'NaSO₄⁻': ['aqueous-sodium-sulfate-anion', '硫酸根合钠离子对'],
  Al: ['aluminium-metal', '铝'], 'I₂': ['iodine', '碘'], 'AlI₃': ['aluminium-iodide', '碘化铝'],
  Ga: ['gallium-metal', '镓'], 'Ga₂O₃': ['gallium-oxide', '氧化镓'], 'O₂': ['oxygen', '氧气', 'mol-mymofizgzyhomd-uhfffaoysa-n'],
  'Co²⁺': ['cobalt-ii-ion', '钴(Ⅱ)离子'], 'Co(OH)₂': ['cobalt-ii-hydroxide', '氢氧化钴(Ⅱ)'],
  'Ni²⁺': ['nickel-ii-ion', '镍(Ⅱ)离子'], 'NiCO₃': ['nickel-ii-carbonate', '碳酸镍(Ⅱ)'],
}

interface RecordCore {
  id: string
  title: string
  equation: string
  limit: string
}

interface EquilibriumRow extends RecordCore {
  row: string
  logK: string
  phenomenon: string
  seed?: string
}

const mineralRows: readonly EquilibriumRow[] = [
  { id: 'dolomite-dissolution', title: '白云石固相溶解平衡', equation: 'CaMg(CO₃)₂(s) ⇌ Ca²⁺(aq) + Mg²⁺(aq) + 2 CO₃²⁻(aq)',
    row: 'Dolomite · CaMg(CO3)2 = Ca+2 + Mg+2 + 2 CO3-2', logK: '−17.090',
    phenomenon: '每一式量白云石关联等量的溶解钙和镁。',
    limit: '白云石作为独立矿物相。方解石、碳酸族质子化和实际矿物转化速率须分别考虑。' },
  { id: 'rhodochrosite-dissolution', title: '菱锰矿固相溶解平衡', equation: 'MnCO₃(s) ⇌ Mn²⁺(aq) + CO₃²⁻(aq)',
    row: 'Rhodochrosite · MnCO3 = Mn+2 + CO3-2', logK: '−11.130',
    phenomenon: '菱锰矿与水相 Mn²⁺、CO₃²⁻ 的活度相联系。',
    limit: '只保留二价锰。二氧化锰固相或其他氧化还原态须另计。' },
  { id: 'quartz-orthosilicic-acid', title: '石英固相与正硅酸平衡', equation: 'SiO₂(s) + 2 H₂O(l) ⇌ H₄SiO₄(aq)',
    row: 'Quartz · SiO2 + 2 H2O = H4SiO4', logK: '−3.980',
    phenomenon: '在此模型中，石英释出硅的水相形态为单体正硅酸。',
    limit: '仅采用 Quartz 行的常数。无定形二氧化硅和玉髓的相同计量式在数据库中有各自常数，未另作独立记录。' },
  { id: 'kaolinite-acid-dissolution', title: '高岭石的酸性溶解平衡',
    equation: 'Al₂Si₂O₅(OH)₄(s) + 6 H⁺(aq) ⇌ H₂O(l) + 2 H₄SiO₄(aq) + 2 Al³⁺(aq)',
    row: 'Kaolinite · Al2Si2O5(OH)4 + 6 H+ = H2O + 2 H4SiO4 + 2 Al+3', logK: '7.435',
    phenomenon: '每式量高岭石同时向水相提供两份铝与两份硅。',
    limit: '平衡式指定自由 Al³⁺。实际酸性水相的铝配位、水解和再沉淀需另评估。' },
  { id: 'albite-dissolution', title: '钠长石的水相风化平衡',
    equation: 'NaAlSi₃O₈(s) + 8 H₂O(l) ⇌ Na⁺(aq) + [Al(OH)₄]⁻(aq) + 3 H₄SiO₄(aq)',
    row: 'Albite · NaAlSi3O8 + 8 H2O = Na+ + Al(OH)4- + 3 H4SiO4', logK: '−18.002',
    phenomenon: '该式在钠、铝、硅三类组分之间建立 1∶1∶3 的计量关系。',
    limit: '数据库以四羟基合铝酸根作为所示反应的组分。硅和铝在实际水相中的其他形态及形成的黏土矿物另计。' },
  { id: 'anorthite-dissolution', title: '钙长石的水相风化平衡',
    equation: 'CaAl₂Si₂O₈(s) + 8 H₂O(l) ⇌ Ca²⁺(aq) + 2 [Al(OH)₄]⁻(aq) + 2 H₄SiO₄(aq)',
    row: 'Anorthite · CaAl2Si2O8 + 8 H2O = Ca+2 + 2 Al(OH)4- + 2 H4SiO4', logK: '−19.714',
    phenomenon: '钙长石每式量对应一份钙、两份铝和两份硅。',
    limit: '按纯钙长石端元计算。混合斜长石的组成和固相活度会影响解释。' },
  { id: 'potassium-feldspar-dissolution', title: '钾长石的水相风化平衡',
    equation: 'KAlSi₃O₈(s) + 8 H₂O(l) ⇌ K⁺(aq) + [Al(OH)₄]⁻(aq) + 3 H₄SiO₄(aq)',
    row: 'K-feldspar · KAlSi3O8 + 8 H2O = K+ + Al(OH)4- + 3 H4SiO4', logK: '−20.573',
    phenomenon: '指定的钾长石净式向水相供给钾和硅铝组分。',
    limit: '采用数据库所列端元与常数。固溶体、其他钾长石结构及离子交换需另计。' },
  { id: 'potassium-mica-acid-dissolution', title: '钾云母的酸性溶解平衡',
    equation: 'KAl₃Si₃O₁₀(OH)₂(s) + 10 H⁺(aq) ⇌ K⁺(aq) + 3 Al³⁺(aq) + 3 H₄SiO₄(aq)',
    row: 'K-mica · KAl3Si3O10(OH)2 + 10 H+ = K+ + 3 Al+3 + 3 H4SiO4', logK: '12.703',
    phenomenon: '在此计量表示中，一份钾云母关联一份钾及各三份铝、硅。',
    limit: '仅指该理想矿物端元。不同云母的层间离子、水相配位和动力学需独立建模。' },
  { id: 'chlorite-14a-acid-dissolution', title: '绿泥石 14 Å 相的酸性溶解平衡',
    equation: 'Mg₅Al₂Si₃O₁₀(OH)₈(s) + 16 H⁺(aq) ⇌ 5 Mg²⁺(aq) + 2 Al³⁺(aq) + 3 H₄SiO₄(aq) + 6 H₂O(l)',
    row: 'Chlorite(14A) · Mg5Al2Si3O10(OH)8 + 16H+ = 5Mg+2 + 2Al+3 + 3H4SiO4 + 6H2O', logK: '68.38',
    phenomenon: '所选绿泥石组分含镁、铝与硅，溶解时按式量守恒。',
    limit: '使用原表指定的镁铝端元。天然绿泥石中的铁取代、结构和其他固相不可沿用此常数。' },
  { id: 'talc-acid-dissolution', title: '滑石的酸性溶解平衡',
    equation: 'Mg₃Si₄O₁₀(OH)₂(s) + 4 H₂O(l) + 6 H⁺(aq) ⇌ 3 Mg²⁺(aq) + 4 H₄SiO₄(aq)',
    row: 'Talc · Mg3Si4O10(OH)2 + 4 H2O + 6 H+ = 3 Mg+2 + 4 H4SiO4', logK: '21.399',
    phenomenon: '一份滑石的净式关联三份镁和四份溶解硅。',
    limit: '指定纯端元且按热力学平衡表述。表中常数不反映反应达到平衡的时间。' },
  { id: 'hematite-acid-dissolution', title: '赤铁矿在酸性水相中的溶解平衡',
    equation: 'Fe₂O₃(s) + 6 H⁺(aq) ⇌ 2 Fe³⁺(aq) + 3 H₂O(l)',
    row: 'Hematite · Fe2O3 + 6 H+ = 2 Fe+3 + 3 H2O', logK: '−4.008', seed: 'v3-seed-b-32',
    phenomenon: '赤铁矿中的铁以形式化学式所示的 +3 氧化态进入水相。',
    limit: '常数指赤铁矿固相。不同氧化铁和水合氧化物、铁离子水解以及络合需另计。' },
  { id: 'goethite-acid-dissolution', title: '针铁矿在酸性水相中的溶解平衡',
    equation: 'FeOOH(s) + 3 H⁺(aq) ⇌ Fe³⁺(aq) + 2 H₂O(l)',
    row: 'Goethite · FeOOH + 3 H+ = Fe+3 + 2 H2O', logK: '−1.000',
    phenomenon: '针铁矿含羟基，净式保留固相结构式中的氢，并计入水生成。',
    limit: '在此选定针铁矿。水合氧化铁其他相和铁的氧化还原分配需分别建模。' },
  { id: 'vivianite-dissolution', title: '蓝铁矿固相溶解平衡',
    equation: 'Fe₃(PO₄)₂·8H₂O(s) ⇌ 3 Fe²⁺(aq) + 2 PO₄³⁻(aq) + 8 H₂O(l)',
    row: 'Vivianite · Fe3(PO4)2:8H2O = 3 Fe+2 + 2 PO4-3 + 8 H2O', logK: '−36.000',
    phenomenon: '按八水合磷酸亚铁结构式，溶解净计量保留八份结晶水。',
    limit: '指定二价铁矿物与自由 PO₄³⁻。磷酸质子化、铁再氧化及其他含铁固相要单独考虑。' },
]

const solutionRows: readonly EquilibriumRow[] = [
  { id: 'calcium-sulfate-aqueous-association', title: '水相硫酸根合钙离子对',
    equation: 'Ca²⁺(aq) + SO₄²⁻(aq) ⇌ CaSO₄(aq)',
    row: 'Ca+2 + SO4-2 = CaSO4', logK: '2.300',
    phenomenon: '两个相反电荷的水相离子形成电中性的溶解物种。',
    limit: '水相 CaSO₄ 与无水硫酸钙、石膏等固相分别建模。分析总钙不直接代表自由 Ca²⁺。' },
  { id: 'sodium-sulfate-aqueous-association', title: '水相硫酸根合钠离子对',
    equation: 'Na⁺(aq) + SO₄²⁻(aq) ⇌ NaSO₄⁻(aq)',
    row: 'Na+ + SO4-2 = NaSO4-', logK: '0.700',
    phenomenon: '一份自由钠离子和一份自由硫酸根形成带一单位负电荷的水相物种。',
    limit: '离子对组成不同于 Na₂SO₄ 固相。盐水中的活度和其他离子缔合需另计。' },
  { id: 'orthosilicic-acid-first-dissociation', title: '正硅酸的第一级解离',
    equation: 'H₄SiO₄(aq) ⇌ H₃SiO₄⁻(aq) + H⁺(aq)',
    row: 'H4SiO4 = H3SiO4- + H+', logK: '−9.83',
    phenomenon: '每次一级解离释放一份 H⁺ 并形成一价阴离子。',
    limit: '仅对应指定的水相单体和一级解离。硅酸进一步解离、聚合和固相平衡另计。' },
]

interface TextbookRow extends RecordCore {
  context: '4.3' | '19.1'
  locator: string
  conditions: string
  phenomenon: string
  topics: readonly string[]
}

const textbookRows: readonly TextbookRow[] = [
  { id: 'aluminium-iodide-formation', title: '铝与碘的化合净式', equation: '2 Al(s) + 3 I₂(s) → 2 AlI₃(s)',
    context: '4.3', locator: 'Example 4.8 Moles of Reactant Required in a Reaction；图 4.10',
    conditions: '按教材 2∶3∶2 的净计量，物态按起始固体及冷却固体的记账约定填入。',
    phenomenon: '铝由 0 价变为 +3，碘由 0 价变为 −1。',
    limit: '教材等式给出组成比例。高温气相物种、反应路径和实际转化程度未计入。',
    topics: ['redox', 'elements'] },
  { id: 'gallium-oxide-formation', title: '镓形成氧化镓的化合净式', equation: '4 Ga(s) + 3 O₂(g) → 2 Ga₂O₃(s)',
    context: '4.3', locator: 'Example 4.10 后 Check Your Learning 的氧化镓理论产量题',
    conditions: '教材以 Ga₂O₃ 为指定产物，物态按一般环境温度下的起始固态镓和固体产物记账。',
    phenomenon: '镓的形式氧化数升至 +3，每四份镓对应三份 O₂。',
    limit: '这是理论产量用计量式。高温镓相态、形成速率和产物结构均未由该题给出。',
    topics: ['redox', 'elements'] },
  { id: 'cobalt-ii-hydroxide-net-precipitation', title: '水相钴(Ⅱ)生成氢氧化钴沉淀', equation: 'Co²⁺(aq) + 2 OH⁻(aq) → Co(OH)₂(s)',
    context: '19.1', locator: 'Hydroxides 小节 · cobalt sulfate 与 sodium hydroxide 的净离子方程',
    conditions: '采用教材示例中水相 Co²⁺ 与 OH⁻ 形成固体的条件。',
    phenomenon: '教材描述为可呈粉色或蓝色的胶状沉淀。',
    limit: '净计量不依颜色鉴定具体固相，也不求水合程度、老化及过量配体条件下的分布。',
    topics: ['ion-reactions', 'precipitation'] },
  { id: 'nickel-ii-carbonate-net-precipitation', title: '水相镍(Ⅱ)生成碳酸镍沉淀', equation: 'Ni²⁺(aq) + CO₃²⁻(aq) → NiCO₃(s)',
    context: '19.1', locator: 'Carbonates 小节 · nickel nitrate 与 sodium carbonate 的净离子方程',
    conditions: '按教材的水相示例和指定固相组成记账。',
    phenomenon: '一份可溶镍离子与一份碳酸根对应一份指定固体。',
    limit: '未由这一式确定真实沉淀的水合态或碱式组分。pH 与碳酸族分布需另建模型。',
    topics: ['ion-reactions', 'precipitation'] },
]

function terms(equation: string) {
  const parsed = parseEquation(equation)
  const name = (term: (typeof parsed.reactants)[number]): Term => {
    const identity = named[term.formula]
    if (!identity) throw new Error('扩展课堂资料物种未登记：' + term.formula)
    const [speciesId, nameZh, structureId] = identity
    return { ...term, speciesId, nameZh, structureId }
  }
  return { reactants: parsed.reactants.map(name), products: parsed.products.map(name), reversible: parsed.reversible }
}

function equilibriumRecord(data: EquilibriumRow, section: 'PHASES' | 'SOLUTION_SPECIES'): ReactionRecord {
  const locator = 'phreeqc.dat · ' + section + ' · ' + data.row
  return {
    ...terms(data.equation), id: 'rx-reviewed-' + data.id, revision: 1, titleZh: data.title, aliases: [data.equation],
    modelKind: 'equilibrium', scope: 'advanced_reference', topics: ['aqueous-equilibrium', 'ion-reactions'],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    conditions: ['25 °C 水相体系，按数据库所列方向使用活度。log₁₀ K = ' + data.logK + '。'],
    phenomenon: data.phenomenon, limitations: [data.limit],
    sources: [
      { id: 'usgs-phreeqc-' + data.id, title: 'USGS PHREEQC · Attachment B', url: phreeqc, kind: 'reference', locator },
      logConvention[section],
    ],
  }
}

function textbookRecord(data: TextbookRow): ReactionRecord {
  const page = data.context === '4.3' ? '4-3-reaction-stoichiometry'
    : '19-1-occurrence-preparation-and-properties-of-transition-metals-and-their-compounds'
  return {
    ...terms(data.equation), id: 'rx-reviewed-' + data.id, revision: 1, titleZh: data.title, aliases: [data.equation],
    modelKind: 'stoichiometry', scope: 'advanced_reference', topics: data.topics,
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    conditions: [data.conditions], phenomenon: data.phenomenon, limitations: [data.limit],
    sources: [{ id: 'openstax-' + data.id, title: 'OpenStax Chemistry 2e · §' + data.context,
      kind: 'textbook', url: openstax + page, locator: data.locator }],
  }
}

export const reviewedExtendedClassroom: ReactionRecord[] = [
  ...mineralRows.map((row) => equilibriumRecord(row, 'PHASES')),
  ...solutionRows.map((row) => equilibriumRecord(row, 'SOLUTION_SPECIES')),
  ...textbookRows.map(textbookRecord),
]

export const supersededExtendedClassroomSeeds = new Set(mineralRows.flatMap(({ seed }) => seed ? [seed] : []))
