import { parseEquation, type EvidenceRef, type ReactionRecord } from '../core'

type Species = readonly [id: string, nameZh: string]

const species: Record<string, Species> = {
  'Ag⁺': ['silver-ion', '银离子'],
  'Al³⁺': ['aluminium-ion', '铝离子'],
  'Ca²⁺': ['calcium-ion', '钙离子'],
  'Co²⁺': ['cobalt-ii-ion', '钴(Ⅱ)离子'],
  'Cr³⁺': ['chromium-iii-ion', '铬(Ⅲ)离子'],
  'Cu⁺': ['cuprous', '铜(Ⅰ)离子'],
  'Fe²⁺': ['ferrous', '亚铁离子'],
  'Fe³⁺': ['ferric', '三价铁离子'],
  'H⁺': ['proton', '氢离子'],
  'K⁺': ['potassium-ion', '钾离子'],
  'Mg²⁺': ['magnesium-ion', '镁离子'],
  'Na⁺': ['sodium-ion', '钠离子'],
  'Sn²⁺': ['tin-ii-ion', '锡(Ⅱ)离子'],
  'Sr²⁺': ['strontium-ion', '锶离子'],
  'NH₄⁺': ['ammonium', '铵根'],
  'I⁻': ['iodide', '碘离子'],
  'OH⁻': ['hydroxide', '氢氧根'],
  'SCN⁻': ['thiocyanate', '硫氰酸根'],
  'CO₃²⁻': ['carbonate', '碳酸根'],
  'CrO₄²⁻': ['chromate', '铬酸根'],
  'HC₄H₄O₆⁻': ['hydrogen-tartrate', '酒石酸氢根'],
  'H₂PO₄⁻': ['dihydrogen-phosphate', '磷酸二氢根'],
  'HPO₄²⁻': ['hydrogen-phosphate', '磷酸氢根'],
  'PO₄³⁻': ['phosphate', '磷酸根'],
  'SO₄²⁻': ['sulfate', '硫酸根'],
  'Ag₂CO₃': ['silver-carbonate', '碳酸银'],
  'Ag₂CrO₄': ['silver-chromate', '铬酸银'],
  'Ag₃PO₄': ['silver-phosphate', '磷酸银'],
  AgSCN: ['silver-thiocyanate', '硫氰酸银'],
  'CoCO₃': ['cobalt-ii-carbonate', '碳酸钴(Ⅱ)'],
  'Cr(OH)₃': ['chromium-iii-hydroxide', '氢氧化铬(Ⅲ)'],
  CuI: ['copper-i-iodide', '碘化亚铜'],
  CuSCN: ['copper-i-thiocyanate', '硫氰酸亚铜'],
  'KHC₄H₄O₆': ['potassium-hydrogen-tartrate', '酒石酸氢钾'],
  'MgNH₄PO₄': ['magnesium-ammonium-phosphate', '磷酸铵镁'],
  'Sn(OH)₂': ['tin-ii-hydroxide', '氢氧化锡(Ⅱ)'],
  'SrCrO₄': ['strontium-chromate', '铬酸锶'],
  'Al(SO₄)₂⁻': ['aqueous-aluminium-disulfate-anion', '双硫酸根合铝(Ⅲ)离子'],
  'CaHCO₃⁺': ['aqueous-calcium-bicarbonate-cation', '碳酸氢根合钙离子'],
  'FeH₂PO₄⁺': ['aqueous-iron-ii-dihydrogen-phosphate-cation', '磷酸二氢根合亚铁离子'],
  'FeHPO₄⁺': ['aqueous-iron-iii-hydrogen-phosphate-cation', '磷酸氢根合铁(Ⅲ)离子'],
  'KSO₄⁻': ['aqueous-potassium-sulfate-anion', '硫酸根合钾离子'],
  'MgH₂PO₄⁺': ['aqueous-magnesium-dihydrogen-phosphate-cation', '磷酸二氢根合镁离子'],
  'MgHCO₃⁺': ['aqueous-magnesium-bicarbonate-cation', '碳酸氢根合镁离子'],
  'NaCO₃⁻': ['aqueous-sodium-carbonate-anion', '碳酸根合钠离子'],
}

interface ReferenceRow {
  id: string
  title: string
  equation: string
  sourceRow: string
  value: string
  boundary: string
}

const solids: readonly ReferenceRow[] = [
  { id: 'silver-carbonate-activity-equilibrium', title: '碳酸银固相溶解平衡',
    equation: 'Ag₂CO₃(s) ⇌ 2 Ag⁺(aq) + CO₃²⁻(aq)', sourceRow: 'silver · Ag₂CO₃', value: '8.1 × 10⁻¹²',
    boundary: '离子积使用游离碳酸根。酸碱分布、碳酸银以外的固相及银络合需分别计入。' },
  { id: 'silver-chromate-activity-equilibrium', title: '铬酸银固相溶解平衡',
    equation: 'Ag₂CrO₄(s) ⇌ 2 Ag⁺(aq) + CrO₄²⁻(aq)', sourceRow: 'silver · Ag₂CrO₄', value: '9.0 × 10⁻¹²',
    boundary: '铬酸根的质子化、二聚及银卤化物的竞争沉淀都改变自由离子的活度。' },
  { id: 'silver-phosphate-activity-equilibrium', title: '磷酸银固相溶解平衡',
    equation: 'Ag₃PO₄(s) ⇌ 3 Ag⁺(aq) + PO₄³⁻(aq)', sourceRow: 'silver · Ag₃PO₄', value: '1.8 × 10⁻¹⁸',
    boundary: '溶度积以自由 PO₄³⁻ 为对象。酸性条件下各质子化态的比例需要独立平衡。' },
  { id: 'silver-thiocyanate-activity-equilibrium', title: '硫氰酸银固相溶解平衡',
    equation: 'AgSCN(s) ⇌ Ag⁺(aq) + SCN⁻(aq)', sourceRow: 'silver · AgSCN', value: '1.0 × 10⁻¹²',
    boundary: '用自由 SCN⁻ 计量。与铁(Ⅲ)显色的络合平衡及干扰物种需另计。' },
  { id: 'copper-i-iodide-activity-equilibrium', title: '碘化亚铜固相溶解平衡',
    equation: 'CuI(s) ⇌ Cu⁺(aq) + I⁻(aq)', sourceRow: 'copper · CuI', value: '1.27 × 10⁻¹²',
    boundary: '仅描述铜(Ⅰ)固相与自由离子；铜(Ⅱ)和碘离子的氧化还原、碘络合均需独立反应。' },
  { id: 'copper-i-thiocyanate-activity-equilibrium', title: '硫氰酸亚铜固相溶解平衡',
    equation: 'CuSCN(s) ⇌ Cu⁺(aq) + SCN⁻(aq)', sourceRow: 'copper · CuSCN', value: '1.6 × 10⁻¹¹',
    boundary: '铜在该平衡中为 +1 价。共存时的铜氧化还原及络合需独立核对。' },
  { id: 'chromium-iii-hydroxide-activity-equilibrium', title: '氢氧化铬(Ⅲ)固相溶解平衡',
    equation: 'Cr(OH)₃(s) ⇌ Cr³⁺(aq) + 3 OH⁻(aq)', sourceRow: 'chromium · Cr(OH)₃', value: '6.7 × 10⁻³¹',
    boundary: '固相按表列名义组成。强碱中的羟基络合、固相水合状态和氧化还原另计。' },
  { id: 'magnesium-ammonium-phosphate-activity-equilibrium', title: '磷酸铵镁名义固相的溶解平衡',
    equation: 'MgNH₄PO₄(s) ⇌ Mg²⁺(aq) + NH₄⁺(aq) + PO₄³⁻(aq)', sourceRow: 'magnesium · MgNH₄PO₄', value: '3 × 10⁻¹³',
    boundary: '沿用原表的名义化学式。实际水合晶相需鉴定，铵根和磷酸根的酸碱分布单独计算。' },
  { id: 'cobalt-ii-carbonate-activity-equilibrium', title: '碳酸钴(Ⅱ)固相溶解平衡',
    equation: 'CoCO₃(s) ⇌ Co²⁺(aq) + CO₃²⁻(aq)', sourceRow: 'cobalt · CoCO₃', value: '1.4 × 10⁻¹³',
    boundary: '水相 CO₂ 交换和酸碱平衡会改变自由碳酸根。其他钴固相和配合物另计。' },
  { id: 'strontium-chromate-activity-equilibrium', title: '铬酸锶固相溶解平衡',
    equation: 'SrCrO₄(s) ⇌ Sr²⁺(aq) + CrO₄²⁻(aq)', sourceRow: 'strontium · SrCrO₄', value: '3.6 × 10⁻⁵',
    boundary: '按游离 CrO₄²⁻ 计量，酸碱与铬酸根二聚在别的平衡中处理。' },
  { id: 'tin-ii-hydroxide-activity-equilibrium', title: '氢氧化锡(Ⅱ)固相溶解平衡',
    equation: 'Sn(OH)₂(s) ⇌ Sn²⁺(aq) + 2 OH⁻(aq)', sourceRow: 'tin · Sn(OH)₂', value: '3 × 10⁻²⁷',
    boundary: '名义沉淀组成和氧化态沿用原表。羟基络合、氧化和真实水合固相需独立证据。' },
  { id: 'potassium-hydrogen-tartrate-activity-equilibrium', title: '酒石酸氢钾固相溶解平衡',
    equation: 'KHC₄H₄O₆(s) ⇌ K⁺(aq) + HC₄H₄O₆⁻(aq)', sourceRow: 'potassium · KHC₄H₄O₆', value: '3 × 10⁻⁴',
    boundary: '酒石酸氢根仍可质子化或解离。表列水相数据不能直接套用于混合溶剂。' },
]

const associations: readonly ReferenceRow[] = [
  { id: 'calcium-bicarbonate-coupled-association', title: '钙离子与碳酸族的耦合缔合平衡',
    equation: 'Ca²⁺(aq) + CO₃²⁻(aq) + H⁺(aq) ⇌ CaHCO₃⁺(aq)', sourceRow: 'Ca+2 + CO3-2 + H+ = CaHCO3+', value: '11.435',
    boundary: '常数属于以碳酸根和氢离子为基准的总反应。改写为以碳酸氢根为反应物时需转换常数。' },
  { id: 'magnesium-bicarbonate-coupled-association', title: '镁离子与碳酸族的耦合缔合平衡',
    equation: 'Mg²⁺(aq) + H⁺(aq) + CO₃²⁻(aq) ⇌ MgHCO₃⁺(aq)', sourceRow: 'Mg+2 + H+ + CO3-2 = MgHCO3+', value: '11.399',
    boundary: '模型常数对应碳酸根与氢离子同时进入的总式。实际水相还需考虑其他镁物种和固体。' },
  { id: 'potassium-sulfate-aqueous-association', title: '水相钾离子与硫酸根的缔合平衡',
    equation: 'K⁺(aq) + SO₄²⁻(aq) ⇌ KSO₄⁻(aq)', sourceRow: 'K+ + SO4-2 = KSO4-', value: '0.850',
    boundary: 'KSO₄⁻ 是水相阴离子对。硫酸氢根分布、活动度系数与可共存固相需分别处理。' },
  { id: 'sodium-carbonate-aqueous-association', title: '水相钠离子与碳酸根的缔合平衡',
    equation: 'Na⁺(aq) + CO₃²⁻(aq) ⇌ NaCO₃⁻(aq)', sourceRow: 'Na+ + CO3-2 = NaCO3-', value: '1.270',
    boundary: '产物为水相一比一的带负电离子对。酸碱条件改变自由碳酸根的比例。' },
  { id: 'iron-ii-dihydrogen-phosphate-aqueous-association', title: '亚铁离子与磷酸二氢根的缔合平衡',
    equation: 'Fe²⁺(aq) + H₂PO₄⁻(aq) ⇌ FeH₂PO₄⁺(aq)', sourceRow: 'Fe+2 + H2PO4- = FeH2PO4+', value: '2.7',
    boundary: '采用所示配体质子化态和铁的 +2 氧化态。需另算氧化、其他水相络合和含磷固相。' },
  { id: 'iron-iii-hydrogen-phosphate-aqueous-association', title: '三价铁离子与磷酸氢根的缔合平衡',
    equation: 'Fe³⁺(aq) + HPO₄²⁻(aq) ⇌ FeHPO₄⁺(aq)', sourceRow: 'Fe+3 + HPO4-2 = FeHPO4+', value: '5.43',
    boundary: '该式中的铁保持 +3 价。铁水解、磷酸根其他质子化态和磷酸铁固体需独立考虑。' },
  { id: 'aluminium-disulfate-aqueous-association', title: '水相双硫酸根合铝(Ⅲ)的形成平衡',
    equation: 'Al³⁺(aq) + 2 SO₄²⁻(aq) ⇌ Al(SO₄)₂⁻(aq)', sourceRow: 'Al+3 + 2SO4-2 = Al(SO4)2-', value: '5.0',
    boundary: '所示常数是从自由铝离子和两个自由硫酸根出发的总缔合常数。' },
  { id: 'magnesium-dihydrogen-phosphate-aqueous-association', title: '镁离子与磷酸二氢根的缔合平衡',
    equation: 'Mg²⁺(aq) + H₂PO₄⁻(aq) ⇌ MgH₂PO₄⁺(aq)', sourceRow: 'Mg+2 + H2PO4- = MgH2PO4+', value: '1.513',
    boundary: '常数对应自由 H₂PO₄⁻。随 pH 变化的磷酸形态与水相及固相镁物种另计。' },
]

const appendixJ = 'https://openstax.org/books/chemistry-2e/pages/j-solubility-products'
const phreeqc = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'
const convention: EvidenceRef = {
  id: 'usgs-phreeqc-condition-log-k-convention',
  title: 'USGS PHREEQC Version 3 · SOLUTION_SPECIES',
  url: 'https://water.usgs.gov/water-resources/software/PHREEQC/documentation/phreeqc3-html/phreeqc3-50.htm#50593793_96148',
  locator: 'SOLUTION_SPECIES · log_k 为 25 °C 时按所列方程方向的平衡常数对数',
  kind: 'reference',
}

function toRecord(row: ReferenceRow, solid: boolean): ReactionRecord {
  const { reactants, products, reversible } = parseEquation(row.equation)
  const identify = (term: (typeof reactants)[number]) => {
    const identity = species[term.formula]
    if (!identity) throw new Error('条件化学反应物种未登记：' + term.formula)
    const [speciesId, nameZh] = identity
    return { ...term, speciesId, nameZh }
  }
  const evidence: EvidenceRef = solid
    ? { id: 'openstax-j1-' + row.id, title: 'OpenStax Chemistry 2e · Appendix J', url: appendixJ, kind: 'textbook', locator: '表 J1 · ' + row.sourceRow }
    : { id: 'usgs-phreeqc-' + row.id, title: 'USGS PHREEQC Version 1 · Attachment B', url: phreeqc, kind: 'reference',
      locator: 'phreeqc.dat · SOLUTION_SPECIES · ' + row.sourceRow }
  return {
    id: 'rx-reviewed-' + row.id, revision: 1, titleZh: row.title,
    reactants: reactants.map(identify), products: products.map(identify), reversible,
    aliases: [row.equation], modelKind: 'equilibrium', scope: 'advanced_reference',
    topics: solid ? ['precipitation', 'ion-reactions', 'aqueous-equilibrium'] : ['ion-reactions', 'aqueous-equilibrium'],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    conditions: [solid
      ? '25 °C，指定纯固相活度取 1，Ksp = ' + row.value + '。'
      : '25 °C，按数据库所列反应方向定义 log₁₀ K = ' + row.value + '。'],
    phenomenon: solid
      ? '该固相与给定的自由水相离子达到溶解平衡。'
      : '所列溶解态离子参与缔合，生成物种仍在水相。',
    limitations: [row.boundary],
    sources: solid ? [evidence] : [evidence, convention],
  }
}

export const reviewedConditionChemistry = [
  ...solids.map((row) => toRecord(row, true)),
  ...associations.map((row) => toRecord(row, false)),
]
