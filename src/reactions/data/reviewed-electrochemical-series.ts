import { parseEquation, type EquationVariant, type EvidenceRef, type ReactionRecord, type Term } from '../core'

const chemistry = 'https://openstax.org/books/chemistry-2e/pages/'
const batteriesUrl = 'https://www.sandia.gov/app/uploads/sites/163/2021/09/ESHB_Ch5_Zinc_Lim.pdf'
const rscUrl = 'https://edu.rsc.org/'

type NamedSpecies = readonly [id: string, name: string, structureId?: string]
const species: Record<string, NamedSpecies> = {
  'Ag⁺': ['silver-ion', '银离子'], Ag: ['silver-metal', '银'],
  Cu: ['copper-metal', '铜'], 'Cu²⁺': ['cupric', '铜(Ⅱ)离子'],
  Fe: ['iron-metal', '铁'], 'Fe²⁺': ['ferrous', '亚铁离子'], 'Fe³⁺': ['ferric', '三价铁离子'],
  Mg: ['magnesium-metal', '镁'], 'Mg²⁺': ['magnesium-ion', '镁离子'],
  Cr: ['chromium-metal', '铬'], 'Cr³⁺': ['chromium-iii-ion', '铬(Ⅲ)离子'],
  'MnO₄⁻': ['permanganate', '高锰酸根'], 'Mn²⁺': ['manganese-ii-ion', '锰(Ⅱ)离子'],
  'MnO₂': ['manganese-dioxide', '二氧化锰'], 'Mn₂O₃': ['manganese-iii-oxide', '氧化锰(Ⅲ)'],
  MnOOH: ['manganese-oxyhydroxide', '羟基氧化锰(Ⅲ)'],
  'Ni(OH)₂': ['nickel-ii-hydroxide', '氢氧化镍(Ⅱ)'], NiOOH: ['nickel-oxyhydroxide', '羟基氧化镍'],
  Pb: ['lead-metal', '铅'], 'PbO₂': ['lead-dioxide', '二氧化铅'], 'PbSO₄': ['lead-ii-sulfate', '硫酸铅(Ⅱ)'],
  Zn: ['zinc-metal', '锌'], 'Zn²⁺': ['zinc-ion', '锌离子'], ZnO: ['zinc-oxide', '氧化锌'],
  'H⁺': ['proton', '氢离子'], 'OH⁻': ['hydroxide', '氢氧根'], 'H₂O': ['water', '水', 'h2o'],
  'H₂SO₄': ['sulfuric-acid', '硫酸'], 'HSO₄⁻': ['hydrogen-sulfate', '硫酸氢根'],
  'I⁻': ['iodide', '碘离子'], 'I₂': ['iodine', '碘'],
  'C₂O₄²⁻': ['oxalate', '草酸根'], 'CO₂': ['carbon-dioxide', '二氧化碳', 'co2'],
  'NH₄⁺': ['ammonium', '铵根'], 'NH₃': ['ammonia', '氨', 'nh3'], 'e⁻': ['electron', '电子'],
}

function textbook(id: string, section: string, locator: string): EvidenceRef {
  return {
    id: 'openstax-chem2e-' + id, title: 'OpenStax Chemistry 2e', url: chemistry + section, locator, kind: 'textbook',
  }
}

function handbook(id: string, page: string, locator: string): EvidenceRef {
  return {
    id: 'sandia-doe-zinc-' + id, title: '美国能源部储能手册 · Sandia 第 5 章',
    url: batteriesUrl + '#page=' + page, locator, kind: 'reference',
  }
}

function education(id: string, slug: string, locator: string): EvidenceRef {
  return { id: 'rsc-edu-' + id, title: 'Royal Society of Chemistry Education', url: rscUrl + slug, locator, kind: 'reference' }
}

type Variant = readonly [kind: EquationVariant['kind'], description: string, expression: string]
interface ReviewedEntry {
  id: string
  titleZh: string
  expression: string
  source: EvidenceRef
  condition: string
  phenomenon: string
  boundary: string
  scope?: NonNullable<ReactionRecord['scope']>
  seeds?: readonly string[]
  variants?: readonly Variant[]
  context: 'redox' | 'cell'
}

const galv = '17-2-galvanic-cells'
const potentials = '17-3-electrode-and-cell-potentials'
const batteries = '17-5-batteries-and-fuel-cells'
const acid = '酸性水相的理想净计量，参与物种维持方程式所示形态。'
const separated = '水相原电池半电池分隔，外电路闭合且有离子通路。'
const leadCondition = '铅蓄电池放电，硫酸酸性水相。'
const alkalineCondition = '碱性锌锰电池放电，采用手册中的一电子锰还原段。'
const zincOxidation = 'Zn(s) + 2 OH⁻(aq) → ZnO(s) + H₂O(l) + 2 e⁻'
const manganeseReduction = 'MnO₂(s) + H₂O(l) + e⁻ → MnOOH(s) + OH⁻(aq)'
const zincManganeseTotal = 'Zn(s) + 2 MnO₂(s) + H₂O(l) → ZnO(s) + 2 MnOOH(s)'
const leadOxidation = 'Pb(s) + HSO₄⁻(aq) → PbSO₄(s) + H⁺(aq) + 2 e⁻'
const leadReduction = 'PbO₂(s) + HSO₄⁻(aq) + 3 H⁺(aq) + 2 e⁻ → PbSO₄(s) + 2 H₂O(l)'
const leadIonic = 'Pb(s) + PbO₂(s) + 2 HSO₄⁻(aq) + 2 H⁺(aq) → 2 PbSO₄(s) + 2 H₂O(l)'

const entries: readonly ReviewedEntry[] = [
  {
    id: 'iron-copper-displacement', titleZh: '铁置换铜(Ⅱ)离子',
    expression: 'Fe(s) + Cu²⁺(aq) → Fe²⁺(aq) + Cu(s)', context: 'redox',
    source: education('iron-copper-displacement', 'cpd/displacement-reactions/4011106.article',
      'Displacement reactions produce new metals 图注及相邻的铁与硫酸铜水相例；移去旁观硫酸根'),
    condition: '金属铁与含溶解 Cu²⁺ 的水相接触，所示产物保持相应价态。',
    phenomenon: '铁失电子进入水相，铜(Ⅱ)离子得到电子形成金属铜。',
    boundary: '净式只说明元素、离子去向与电子计量。表面覆盖层会改变反应观察到的速率。',
    seeds: ['v3-seed-b-24'],
    variants: [['molecular', '硫酸盐反应式', 'Fe(s) + CuSO₄(aq) → FeSO₄(aq) + Cu(s)']],
  },
  {
    id: 'copper-silver-cell-net', titleZh: '铜与银(Ⅰ)离子的净式',
    expression: 'Cu(s) + 2 Ag⁺(aq) → Cu²⁺(aq) + 2 Ag(s)', context: 'cell',
    source: textbook('galvanic-copper-silver', galv, '图 17.2 的直接置换和图 17.3 对应铜银原电池的净式'),
    condition: '可表示银离子与金属铜直接接触的置换，或有离子通路的独立铜银半电池。',
    phenomenon: '铜端发生氧化，银离子在还原位置生成金属银。',
    boundary: '两种布置共用一个净式。原电池的电子流经外部回路，直接接触时的沉积位置和路径另行说明。',
    seeds: ['v3-seed-b-26'],
    variants: [
      ['half-reaction', '铜端氧化', 'Cu(s) → Cu²⁺(aq) + 2 e⁻'],
      ['half-reaction', '银端还原', 'Ag⁺(aq) + e⁻ → Ag(s)'],
    ],
  },
  {
    id: 'magnesium-iron-iii-cell', titleZh: '镁与三价铁离子原电池',
    expression: 'Mg(s) + 2 Fe³⁺(aq) → Mg²⁺(aq) + 2 Fe²⁺(aq)', context: 'cell',
    source: textbook('galvanic-magnesium-iron-iii', galv, '图 17.4 之前的净电池反应和两个半反应'),
    condition: separated + '铁电对在惰性电极界面进行，所示铁离子保持水相。',
    phenomenon: '镁作为氧化端消耗，三价铁还原为二价铁。',
    boundary: '镁与铁半电池分隔。净计量未描述镁钝化、铁水解或过程电压。',
    variants: [
      ['half-reaction', '镁端氧化', 'Mg(s) → Mg²⁺(aq) + 2 e⁻'],
      ['half-reaction', '铁电对还原', 'Fe³⁺(aq) + e⁻ → Fe²⁺(aq)'],
    ],
  },
  {
    id: 'chromium-copper-cell', titleZh: '铬铜原电池的净计量',
    expression: '2 Cr(s) + 3 Cu²⁺(aq) → 2 Cr³⁺(aq) + 3 Cu(s)', context: 'cell',
    source: textbook('galvanic-chromium-copper', galv, '例 17.3 以铬为阳极、铜为阴极的完整电池'),
    condition: separated + '铬按题设作为阳极，并采用三价铬这一水相产物。',
    phenomenon: '铬失电子进入水相，铜(Ⅱ)离子获得电子沉积为金属铜。',
    boundary: '按题设电对核算电子。实际铬表面的钝化、络合及极化会影响能否观察到相同过程。',
    scope: 'advanced_reference',
  },
  {
    id: 'chromium-iron-ii-displacement', titleZh: '二价铁与金属铬的标准态方向推断',
    expression: '2 Cr(s) + 3 Fe²⁺(aq) → 2 Cr³⁺(aq) + 3 Fe(s)', context: 'redox',
    source: textbook('chromium-iron-ii-direction', potentials, '例 17.5 Predicting Redox Spontaneity，所列半反应及电子配平与标准态方向'),
    condition: '标准态下选用题指定 Cr³⁺/Cr 和 Fe²⁺/Fe 两对；为热力学推断。',
    phenomenon: '该理想方向中铬为还原剂，二价铁还原为金属铁。',
    boundary: '相同标准态方向不保证可观察速率。钝化、氢析出及其他路径未计算。',
    scope: 'advanced_reference',
  },
  {
    id: 'permanganate-iron-ii-acid', titleZh: '酸性高锰酸根氧化二价铁',
    expression: 'MnO₄⁻(aq) + 5 Fe²⁺(aq) + 8 H⁺(aq) → Mn²⁺(aq) + 5 Fe³⁺(aq) + 4 H₂O(l)', context: 'redox',
    source: education('permanganate-iron-ii', 'practical/redox-practical-videos-16-18-students/4012311.article',
      '铁(Ⅱ)与高锰酸根氧化还原滴定段的完整净离子式及 1∶5 计量关系'),
    condition: acid + '指定锰产物为水相 Mn²⁺。',
    phenomenon: '一个高锰酸根接受五个电子，对应五个二价铁转为三价铁。',
    boundary: '介质改变可能使锰转化为其他形态或固体。该方程式不推定实验颜色测量值。',
    seeds: ['v3-seed-c-34'],
    variants: [
      ['half-reaction', '二价铁氧化', 'Fe²⁺(aq) → Fe³⁺(aq) + e⁻'],
      ['half-reaction', '酸性高锰酸根还原', 'MnO₄⁻(aq) + 8 H⁺(aq) + 5 e⁻ → Mn²⁺(aq) + 4 H₂O(l)'],
    ],
  },
  {
    id: 'iron-iii-iodide-water', titleZh: '三价铁氧化碘离子',
    expression: '2 Fe³⁺(aq) + 2 I⁻(aq) → 2 Fe²⁺(aq) + I₂(aq)', context: 'redox',
    source: textbook('iron-iii-iodide', '4-exercises', '第 4 章水相氧化还原配平练习 (g)，依据题设相态完成守恒'),
    condition: '水相中用指定的分子态溶解碘表示净产物，铁物种保持为水相离子。',
    phenomenon: '两个碘离子净失去两个电子，两个三价铁离子各得到一个电子。',
    boundary: '配平练习以 I₂(aq) 为指定物种。总碘在其他条件下可分配到 I₃⁻ 等形态。',
    seeds: ['v3-seed-c-39'],
  },
  {
    id: 'permanganate-oxalate-acid', titleZh: '酸性高锰酸根氧化草酸根',
    expression: '2 MnO₄⁻(aq) + 5 C₂O₄²⁻(aq) + 16 H⁺(aq) → 2 Mn²⁺(aq) + 10 CO₂(g) + 8 H₂O(l)', context: 'redox',
    source: education('permanganate-oxalate',
      'resources/investigating-the-reaction-between-manganatevii-and-ethanedioate-ions/2322.article',
      '酸性 manganate(VII) / ethanedioate 反应说明中的带相态净离子式'),
    condition: acid + '以草酸根和指定锰(Ⅱ)为计量对象。',
    phenomenon: '草酸根中的碳转为二氧化碳，锰(VII)转为锰(Ⅱ)。',
    boundary: '净式没有引入催化路径、草酸逐级解离或真实随时间的逸气量。',
    scope: 'advanced_reference',
  },
  {
    id: 'lead-acid-battery-net', titleZh: '铅酸电池放电总式',
    expression: 'Pb(s) + PbO₂(s) + 2 H₂SO₄(aq) → 2 PbSO₄(s) + 2 H₂O(l)', context: 'cell',
    source: textbook('lead-acid-cell', batteries, '图 17.13 前 Lead Acid Battery 的完整放电式'),
    condition: leadCondition,
    phenomenon: '两极均形成硫酸铅，负极铅失电子而正极二氧化铅中的铅价态降低。',
    boundary: 'H₂SO₄ 表示电解质的总分析成分。水相实际酸性形态见离子式，工程性能和充电过程不由此式计算。',
    seeds: ['v3-seed-e-21'],
    variants: [
      ['net-ionic', '硫酸氢根形式的放电净式', leadIonic],
      ['half-reaction', '负极放电', leadOxidation],
      ['half-reaction', '正极放电', leadReduction],
    ],
  },
  {
    id: 'lead-acid-battery-anode', titleZh: '铅酸电池负极放电半反应',
    expression: leadOxidation, context: 'cell',
    source: textbook('lead-acid-anode', batteries, '图 17.13 前 Lead Acid Battery 的 anode 一行'),
    condition: leadCondition + '本式为铅负极。',
    phenomenon: '金属铅变成固相硫酸铅，每份反应计量释放两份电子到外电路。',
    boundary: '半式需与正极反应联立，电子按电极侧记账。',
    seeds: ['v3-seed-e-19'],
    variants: [
      ['half-reaction', '硫酸根形式', 'Pb(s) + SO₄²⁻(aq) → PbSO₄(s) + 2 e⁻'],
      ['net-ionic', '完整铅酸电池放电', leadIonic],
    ],
  },
  {
    id: 'lead-acid-battery-cathode', titleZh: '铅酸电池正极放电半反应',
    expression: leadReduction, context: 'cell',
    source: textbook('lead-acid-cathode', batteries, '图 17.13 前 Lead Acid Battery 的 cathode 一行'),
    condition: leadCondition + '本式为二氧化铅正极。',
    phenomenon: '正极二氧化铅获得电子并转化为固体硫酸铅。',
    boundary: '半式需与负极反应联立，水相形态按指定的酸性计量。',
    seeds: ['v3-seed-e-20'],
    variants: [
      ['half-reaction', '硫酸根形式', 'PbO₂(s) + SO₄²⁻(aq) + 4 H⁺(aq) + 2 e⁻ → PbSO₄(s) + 2 H₂O(l)'],
      ['net-ionic', '完整铅酸电池放电', leadIonic],
    ],
  },
  {
    id: 'alkaline-zinc-manganese-net', titleZh: '碱性锌锰电池放电总式',
    expression: zincManganeseTotal, context: 'cell',
    source: handbook('manganese-first-electron', '3', '§1.2.1 Zn–MnO₂ Batteries · 方程 (1)–(3) 的完整放电式'),
    condition: alkalineCondition,
    phenomenon: '锌侧转为氧化锌，锰侧由二氧化锰转为羟基氧化锰。',
    boundary: '简明放电计量涵盖一电子段。更深放电、相混合和锌酸根中间体另行处理。',
    seeds: ['v3-seed-e-24'],
    variants: [
      ['half-reaction', '锌电极放电', zincOxidation],
      ['half-reaction', '锰电极放电', manganeseReduction],
    ],
  },
  {
    id: 'alkaline-zinc-anode', titleZh: '碱性锌锰电池负极净半反应',
    expression: zincOxidation, context: 'cell',
    source: handbook('alkaline-zinc-anode', '3', '§1.2.1 · 方程 (2) 和完整放电式 (3)'),
    condition: alkalineCondition + '本式为金属锌负极。',
    phenomenon: '锌被氧化，净产物中锌以氧化锌计量，每份锌对应两份电子。',
    boundary: '净半式省去溶解锌酸根等中间形态。电子在外电路计量。',
    seeds: ['v3-seed-e-22'],
    variants: [['net-ionic', '完整碱性锌锰电池放电', zincManganeseTotal]],
  },
  {
    id: 'alkaline-manganese-cathode', titleZh: '碱性锌锰电池一电子正极半反应',
    expression: manganeseReduction, context: 'cell',
    source: handbook('alkaline-manganese-cathode', '3', '§1.2.1 · 方程 (1) 和完整放电式 (3)'),
    condition: alkalineCondition + '本式为二氧化锰正极。',
    phenomenon: '正极获得电子，指定产物为 MnOOH。',
    boundary: '实际锰固相随反应程度变化。该半式与锌端反应配对，电子按外回路记账。',
    seeds: ['v3-seed-e-23'],
    variants: [['net-ionic', '完整碱性锌锰电池放电', zincManganeseTotal]],
  },
  {
    id: 'zinc-carbon-dry-cell', titleZh: '含铵锌碳干电池的一种放电净式',
    expression: 'Zn(s) + 2 MnO₂(s) + 2 NH₄⁺(aq) → Zn²⁺(aq) + Mn₂O₃(s) + 2 NH₃(aq) + H₂O(l)',
    context: 'cell',
    source: textbook('zinc-carbon-dry-cell', batteries, '图 17.9 前 Dry Cell 放电净式，氯离子作为旁观项移去'),
    condition: '教材的锌碳干电池简化计量，含铵水相电解质下放电。',
    phenomenon: '锌被氧化，锰材料被还原，铵根与氨承担教材形式的质子转移。',
    boundary: '沿用教材所列 Mn₂O₃ 固相和简化溶液物种。真实糊状电解质及锌络合、产物相分配需另建模。',
    scope: 'advanced_reference',
  },
  {
    id: 'nickel-zinc-battery-net', titleZh: '镍锌电池放电总式',
    expression: 'Zn(s) + 2 NiOOH(s) + H₂O(l) → ZnO(s) + 2 Ni(OH)₂(s)', context: 'cell',
    source: handbook('nickel-zinc', '3', '§1.2.2 Zn–Ni Batteries · 方程 (5)–(7)、完整放电式 (7)'),
    condition: '采用手册的碱性水相镍锌电池放电理想计量。',
    phenomenon: '锌氧化为氧化锌，镍氧羟化物在正极还原为氢氧化镍。',
    boundary: '本条区分镍锌和含镉电池。未计算相变、中间物和循环容量。',
    scope: 'advanced_reference',
    variants: [
      ['half-reaction', '锌电极放电', zincOxidation],
      ['half-reaction', '镍电极放电', 'NiOOH(s) + H₂O(l) + e⁻ → Ni(OH)₂(s) + OH⁻(aq)'],
    ],
  },
]

function identifyTerm<T extends { formula: string }>(term: T): T & Pick<Term, 'speciesId' | 'nameZh' | 'structureId'> {
  const named = species[term.formula]
  if (!named) throw new Error('电化学物种未登记：' + term.formula)
  const [speciesId, nameZh, structureId] = named
  return { ...term, speciesId, nameZh, structureId }
}

export const reviewedElectrochemicalSeries: ReactionRecord[] = entries.map((entry) => {
  const equation = parseEquation(entry.expression)
  return {
    id: 'rx-reviewed-' + entry.id,
    revision: 1,
    titleZh: entry.titleZh,
    aliases: [entry.expression],
    reactants: equation.reactants.map(identifyTerm),
    products: equation.products.map(identifyTerm),
    reversible: equation.reversible,
    conditions: [entry.condition],
    modelKind: entry.context === 'cell' ? 'electrochemical' : 'stoichiometry',
    sources: [entry.source],
    topics: entry.context === 'cell' ? ['redox', 'electrochemistry'] : ['redox', 'metals', 'ion-reactions'],
    phenomenon: entry.phenomenon,
    limitations: [entry.boundary],
    scope: entry.scope ?? 'classroom_core',
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    equationVariants: entry.variants?.map(([kind, titleZh, expression], index) => ({
      id: entry.id + '-variant-' + (index + 1), kind, titleZh, expression,
    })),
  }
})

export const supersededElectrochemicalSeeds = new Set(entries.flatMap(({ seeds }) => seeds ?? []))
