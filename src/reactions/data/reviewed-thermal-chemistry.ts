import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

type Identity = Pick<Term, 'speciesId' | 'nameZh' | 'structureId' | 'displayFormula'>

const species: Readonly<Record<string, Identity>> = {
  C: { speciesId: 'graphite', nameZh: '石墨' },
  'O₂': { speciesId: 'oxygen', nameZh: '氧气', structureId: 'mol-mymofizgzyhomd-uhfffaoysa-n' },
  CO: { speciesId: 'carbon-monoxide', nameZh: '一氧化碳', structureId: 'mol-ugfairiumavxcw-uhfffaoysa-n' },
  'CO₂': { speciesId: 'carbon-dioxide', nameZh: '二氧化碳', structureId: 'co2' },
  Mg: { speciesId: 'magnesium-metal', nameZh: '镁' },
  MgO: { speciesId: 'magnesium-oxide', nameZh: '氧化镁' },
  S: { speciesId: 'sulfur-element', nameZh: '硫' },
  'SO₂': { speciesId: 'sulfur-dioxide', nameZh: '二氧化硫' },
  'CH₄': { speciesId: 'methane', nameZh: '甲烷', structureId: 'ch4' },
  'C₂H₂': { speciesId: 'ethyne', nameZh: '乙炔', structureId: 'mol-hsfwrngvrcdjhi-uhfffaoysa-n', displayFormula: 'HC≡CH' },
  'C₂H₅OH': { speciesId: 'ethanol', nameZh: '乙醇', structureId: 'mol-lfqscwfljhtthz-uhfffaoysa-n', displayFormula: 'CH₃CH₂OH' },
  'CH₃OH': { speciesId: 'methanol', nameZh: '甲醇', structureId: 'mol-okkjlvbelutlkv-uhfffaoysa-n' },
  'H₂O': { speciesId: 'water', nameZh: '水', structureId: 'h2o' },
  'CaCO₃': { speciesId: 'calcium-carbonate', nameZh: '碳酸钙（方解石）', structureId: 'cod-7020139' },
  CaO: { speciesId: 'calcium-oxide', nameZh: '氧化钙' },
}

function enthalpyTextbook(id: string, locator: string): EvidenceRef {
  return {
    id: 'openstax-chem2e-thermochemistry-' + id,
    title: 'OpenStax Chemistry 2e · 5.3 Enthalpy',
    url: 'https://openstax.org/books/chemistry-2e/pages/5-3-enthalpy',
    locator,
    kind: 'textbook',
  }
}

const formationSource = {
  carbonMonoxide: {
    id: 'nist-webbook-co-codata-formation',
    title: 'NIST Chemistry WebBook · 一氧化碳',
    url: 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C630080&Units=SI&Mask=1#Thermo-Gas',
    locator: '气相热化学数据 · ΔfH°gas · CODATA Review，−110.53 ± 0.17 kJ/mol',
    kind: 'data',
  },
  carbonDioxide: {
    id: 'nist-webbook-co2-codata-formation',
    title: 'NIST Chemistry WebBook · 二氧化碳',
    url: 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C124389&Units=SI&Mask=1#Thermo-Gas',
    locator: '气相热化学数据 · ΔfH°gas · CODATA Review，−393.51 ± 0.13 kJ/mol',
    kind: 'data',
  },
} as const satisfies Record<string, EvidenceRef>

interface ThermalEntry {
  id: string
  titleZh: string
  expression: string
  sources: readonly EvidenceRef[]
  condition: string
  interpretation: string
  boundary: string
  seed?: string
}

const carbonReference = '298.15 K、标准压力 1 bar。碳取标准态石墨，氧取 O₂(g)。'
const noMechanism = '本式给出净计量和所列物态下的热化学记账，未构建机理或速率。'

const carbonEntries: readonly ThermalEntry[] = [
  {
    id: 'graphite-combustion',
    titleZh: '石墨完全氧化',
    expression: 'C(s) + O₂(g) → CO₂(g)',
    sources: [
      enthalpyTextbook('graphite-combustion', 'Standard Enthalpy of Formation 的 CO₂(g) 方程式及盖斯定律图 5.24'),
      formationSource.carbonDioxide,
    ],
    condition: carbonReference,
    interpretation: '按所写方程式，每生成 1 mol CO₂(g) 的标准反应焓中心值为 −393.51 kJ。',
    boundary: noMechanism,
    seed: 'v3-seed-a-02',
  },
  {
    id: 'graphite-co-formation',
    titleZh: '由标准态单质生成一氧化碳的热化学定义式',
    expression: '2 C(s) + O₂(g) → 2 CO(g)',
    sources: [
      enthalpyTextbook('graphite-co-formation', '盖斯定律图 5.24 · 第一步 C(s) + ½ O₂(g) → CO(g)，此处整体乘以 2'),
      formationSource.carbonMonoxide,
    ],
    condition: carbonReference,
    interpretation: '每生成 1 mol CO(g) 的标准生成焓中心值为 −110.53 kJ。按所写方程式计，反应焓中心值为 −221.06 kJ。',
    boundary: '这是标准生成焓的定义式，可用于盖斯定律相加。该写法不描述石墨转化的实际路径或产物分布。',
  },
  {
    id: 'co-complete-oxidation',
    titleZh: '一氧化碳完全氧化',
    expression: '2 CO(g) + O₂(g) → 2 CO₂(g)',
    sources: [
      enthalpyTextbook('co-oxidation', '表 5.2 carbon monoxide 行，以及盖斯定律图 5.24 第二步，此处整体乘以 2'),
      formationSource.carbonMonoxide,
      formationSource.carbonDioxide,
    ],
    condition: '298.15 K、标准压力 1 bar。CO、O₂ 和 CO₂ 均按所列气态记账。',
    interpretation: '用每摩尔 CO₂ 和 CO 的标准生成焓作差，得到每氧化 1 mol CO 的反应焓中心值 −282.98 kJ。按所写方程式计为 −565.96 kJ。',
    boundary: noMechanism + ' 差值为中心估计，未合并两项标准生成焓的不确定度。',
    seed: 'v3-seed-a-03',
  },
]

interface CombustionRow extends Omit<ThermalEntry, 'sources' | 'condition' | 'boundary'> {
  row: string
  condition?: string
  boundary?: string
}

const combustionRows: readonly CombustionRow[] = [
  {
    id: 'magnesium-combustion',
    titleZh: '镁氧化生成氧化镁',
    expression: '2 Mg(s) + O₂(g) → 2 MgO(s)',
    row: 'magnesium · 每 1 mol Mg 的方程式，此处整体乘以 2',
    condition: '只按单质镁和氧气反应生成固态 MgO 的净式讨论。',
    interpretation: '按 2∶1 的物质的量之比消耗镁和氧气，生成固态氧化镁。',
    boundary: '该净式不描述与含氮气氛或其他反应物接触时的副反应。',
    seed: 'v3-seed-a-05',
  },
  {
    id: 'sulfur-combustion',
    titleZh: '硫氧化生成二氧化硫',
    expression: 'S(s) + O₂(g) → SO₂(g)',
    row: 'sulfur · 固态 S、气态 O₂、气态 SO₂',
    condition: '硫的计量以 S 原子式表示，物态采用教材表列的固态硫。',
    interpretation: '由 1 mol 硫原子单位和 1 mol O₂ 形成 1 mol SO₂。',
    boundary: '计量式只给硫元素的衡算，不把 S(s) 解释为由独立硫原子组成的固体。',
    seed: 'v3-seed-c-09',
  },
  {
    id: 'methane-complete-combustion',
    titleZh: '甲烷完全燃烧',
    expression: 'CH₄(g) + 2 O₂(g) → CO₂(g) + 2 H₂O(l)',
    row: 'methane · 甲烷与氧气的气相反应物及液态水终态',
    interpretation: '按终态完全氧化记账，每 1 mol 甲烷给出 1 mol 二氧化碳和 2 mol 水。',
    seed: 'v3-seed-a-04',
  },
  {
    id: 'ethyne-complete-combustion',
    titleZh: '乙炔完全燃烧',
    expression: '2 C₂H₂(g) + 5 O₂(g) → 4 CO₂(g) + 2 H₂O(l)',
    row: 'acetylene · 每 1 mol 乙炔的方程式，此处整体乘以 2',
    interpretation: '可与乙烯、乙烷完全燃烧对照，比较同碳数时耗氧量与氢原子数的关系。',
  },
  {
    id: 'ethanol-complete-combustion',
    titleZh: '乙醇完全燃烧',
    expression: 'C₂H₅OH(l) + 3 O₂(g) → 2 CO₂(g) + 3 H₂O(l)',
    row: 'ethanol · 液态乙醇的方程式，以及表前明示 25 °C 与 1 atm 的乙醇示例',
    interpretation: '表前示例在 25 °C、1 atm 的文献口径报告每 1 mol 液态乙醇完全燃烧的焓变 −1366.8 kJ，产物水为液态。',
  },
  {
    id: 'methanol-complete-combustion',
    titleZh: '甲醇完全燃烧',
    expression: '2 CH₃OH(l) + 3 O₂(g) → 2 CO₂(g) + 4 H₂O(l)',
    row: 'methanol · 每 1 mol 液态甲醇的方程式，此处整体乘以 2',
    interpretation: '每 2 mol 甲醇给出 2 mol 二氧化碳和 4 mol 水，可用于比较含氧化合物的氧原子收支。',
  },
]

const calciteEntry: ThermalEntry = {
  id: 'calcite-thermal-decomposition',
  titleZh: '方解石热分解的固体与气体衡算',
  expression: 'CaCO₃(s) → CaO(s) + CO₂(g)',
  sources: [{
    id: 'kemp-2022-calcite-thermogravimetry',
    title: 'Kemp 等 · Detection and quantification of low levels of carbonate mineral species using thermogravimetric-mass spectrometry（2022）',
    url: 'https://doi.org/10.1016/j.apgeochem.2022.105465',
    locator: '表 1 Calcite 方解石分解式与图 2a 的方解石实测失重',
    kind: 'paper',
  }, {
    id: 'karunadasa-2019-calcite-decomposition',
    title: 'Karunadasa 等 · Thermal decomposition of calcium carbonate (calcite polymorph)（2019）',
    url: 'https://doi.org/10.1016/j.jpcs.2019.05.023',
    locator: '式 1 及其前文，固态 CaO 与气态 CO₂ 的相态说明',
    kind: 'paper',
  }],
  condition: '方解石固态净分解。物料衡算中氧化钙留在固体侧，二氧化碳计入气体侧。',
  interpretation: '固体留样的质量变化要与逸出气体合并核对，合计才用于检验物料守恒。',
  boundary: '样品组成、设备或气氛会影响实测失重的分段与温度。本记录用于理论计量，不提供实验操作条件。',
  seed: 'v3-seed-a-08',
}

const entries: readonly ThermalEntry[] = [
  ...carbonEntries,
  ...combustionRows.map(({ row, condition, boundary, ...entry }) => ({
    ...entry,
    sources: [enthalpyTextbook(entry.id, '表 5.2 Standard Molar Enthalpies of Combustion · ' + row)],
    condition: condition ?? '完全燃烧的热化学记账，产物水取冷却后的液态终态。',
    boundary: boundary ?? noMechanism,
  })),
  calciteEntry,
]

export const supersededThermalSeeds = new Set(entries.flatMap(({ seed }) => seed ? [seed] : []))

export const reviewedThermalChemistry: ReactionRecord[] = entries.map((entry) => {
  const equation = parseEquation(entry.expression)
  function identify(term: Pick<Term, 'formula' | 'phase' | 'coefficient'>): Term {
    const identity = species[term.formula]
    if (!identity) throw new Error('热化学物种未登记：' + term.formula)
    return { ...term, ...identity }
  }
  return {
    id: 'rx-reviewed-thermal-' + entry.id,
    revision: 1,
    titleZh: entry.titleZh,
    aliases: [entry.expression],
    reactants: equation.reactants.map(identify),
    products: equation.products.map(identify),
    reversible: equation.reversible,
    modelKind: 'stoichiometry',
    conditions: [entry.condition],
    topics: ['matter', 'reaction-basics', 'thermochemistry'],
    sources: entry.sources,
    phenomenon: entry.interpretation,
    limitations: [entry.boundary],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    scope: 'classroom_core',
  }
})
