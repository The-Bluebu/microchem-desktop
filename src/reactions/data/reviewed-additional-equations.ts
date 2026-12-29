import { parseEquation, type EvidenceRef, type ReactionRecord } from '../core'

const terms: Record<string, readonly [string, string]> = {
  'NH₄⁺': ['ammonium', '铵根'], 'SO₄²⁻': ['sulfate', '硫酸根'], 'HCO₃⁻': ['bicarbonate', '碳酸氢根'],
  'HPO₄²⁻': ['hydrogen-phosphate', '磷酸氢根'], 'H₂PO₄⁻': ['dihydrogen-phosphate', '磷酸二氢根'],
  'HSO₄⁻': ['hydrogen-sulfate', '硫酸氢根'], 'Cl⁻': ['chloride', '氯离子'], 'NO₃⁻': ['nitrate', '硝酸根'],
  'Na⁺': ['sodium-ion', '钠离子'], 'K⁺': ['potassium-ion', '钾离子'], 'Li⁺': ['lithium-ion', '锂离子'],
  'Ca²⁺': ['calcium-ion', '钙离子'], 'Ba²⁺': ['barium-ion', '钡离子'], 'Sr²⁺': ['strontium-ion', '锶离子'], 'Fe³⁺': ['ferric', '三价铁离子'],
  'Mn²⁺': ['manganese-ii-ion', '锰(Ⅱ)离子'], 'Al³⁺': ['aluminium-ion', '铝离子'], 'Cu²⁺': ['cupric', '铜(Ⅱ)离子'],
  'H₂O': ['water', '水'], 'H⁺': ['proton', '氢离子'],
  'NH₄SO₄⁻': ['aqueous-ammonium-sulfate-anion', '硫酸根合铵离子对'],
  'NaHCO₃': ['aqueous-sodium-bicarbonate-pair', '碳酸氢根合钠离子对'],
  'SrOH⁺': ['aqueous-strontium-hydroxido-cation', '羟合锶离子'],
  'NaHPO₄⁻': ['aqueous-sodium-hydrogen-phosphate-anion', '磷酸氢根合钠离子'],
  'KHPO₄⁻': ['aqueous-potassium-hydrogen-phosphate-anion', '磷酸氢根合钾离子'],
  'CaOH⁺': ['aqueous-calcium-hydroxido-cation', '羟合钙离子'],
  'BaOH⁺': ['aqueous-barium-hydroxido-cation', '羟合钡离子'],
  'BaHCO₃⁺': ['aqueous-barium-bicarbonate-cation', '碳酸氢根合钡离子'],
  'LiSO₄⁻': ['aqueous-lithium-sulfate-anion', '硫酸根合锂离子'],
  'FeCl₂⁺': ['aqueous-iron-iii-dichloride-cation', '二氯合铁(Ⅲ)离子'],
  'FeHSO₄²⁺': ['aqueous-iron-iii-hydrogen-sulfate-cation', '硫酸氢根合铁(Ⅲ)离子'],
  'Fe(SO₄)₂⁻': ['aqueous-iron-iii-disulfate-anion', '双硫酸根合铁(Ⅲ)离子'],
  'FeH₂PO₄²⁺': ['aqueous-iron-iii-dihydrogen-phosphate-cation', '磷酸二氢根合铁(Ⅲ)离子'],
  'MnCl₂': ['aqueous-manganese-ii-dichloride-pair', '二氯合锰(Ⅱ)中性物种'],
  'MnHCO₃⁺': ['aqueous-manganese-ii-bicarbonate-cation', '碳酸氢根合锰(Ⅱ)离子'],
  'MnSO₄': ['aqueous-manganese-ii-sulfate-pair', '硫酸根合锰(Ⅱ)离子对'],
  'Mn(NO₃)₂': ['aqueous-manganese-ii-dinitrate-pair', '双硝酸根合锰(Ⅱ)中性物种'],
  'AlHSO₄²⁺': ['aqueous-aluminium-hydrogen-sulfate-cation', '硫酸氢根合铝(Ⅲ)离子'],
  'CuOH⁺': ['aqueous-copper-ii-hydroxido-cation', '羟合铜(Ⅱ)离子'],
  'CuSO₄': ['aqueous-copper-ii-sulfate-pair', '硫酸根合铜(Ⅱ)离子对'],
}

type EvidenceRow = readonly [id: string, title: string, equation: string, sourceEquation: string, logK: string, context: string]
export const additionalAqueousRows: readonly EvidenceRow[] = [
  ['ammonium-sulfate-aqueous-pairing', '水相铵与硫酸根缔合',
    'NH₄⁺(aq) + SO₄²⁻(aq) ⇌ NH₄SO₄⁻(aq)', 'NH4+ + SO4-2 = NH4SO4-', '1.11', '按自由铵根和硫酸根计量，铵的解离及硫酸根的质子化另算。'],
  ['sodium-bicarbonate-aqueous-pairing', '水相钠与碳酸氢根缔合',
    'Na⁺(aq) + HCO₃⁻(aq) ⇌ NaHCO₃(aq)', 'Na+ + HCO3- = NaHCO3', '−0.25', '按数据库中性水相物种，不套用固体碳酸氢钠的溶度。'],
  ['strontium-first-hydrolysis', '锶离子的第一级水解',
    'Sr²⁺(aq) + H₂O(l) ⇌ SrOH⁺(aq) + H⁺(aq)', 'Sr+2 + H2O = SrOH+ + H+', '−13.290', '按一元水相羟合物种记录，硫酸锶等固相和总溶解度分别核对。'],
  ['sodium-hydrogen-phosphate-aqueous-pairing', '钠与磷酸氢根的水相离子对',
    'Na⁺(aq) + HPO₄²⁻(aq) ⇌ NaHPO₄⁻(aq)', 'Na+ + HPO4-2 = NaHPO4-', '0.29', '采用一份游离磷酸氢根，磷酸其他质子化态另算。'],
  ['potassium-hydrogen-phosphate-aqueous-pairing', '钾与磷酸氢根的水相离子对',
    'K⁺(aq) + HPO₄²⁻(aq) ⇌ KHPO₄⁻(aq)', 'K+ + HPO4-2 = KHPO4-', '0.29', '只针对钾离子和所列水相配体，不从表值外推总磷分布。'],
  ['calcium-first-hydrolysis', '钙离子的第一级水解',
    'Ca²⁺(aq) + H₂O(l) ⇌ CaOH⁺(aq) + H⁺(aq)', 'Ca+2 + H2O = CaOH+ + H+', '−12.780', '所列方向为放出氢离子，氢氧化钙固相与其他配合态另计。'],
  ['barium-first-hydrolysis', '钡离子的第一级水解',
    'Ba²⁺(aq) + H₂O(l) ⇌ BaOH⁺(aq) + H⁺(aq)', 'Ba+2 + H2O = BaOH+ + H+', '−13.470', '按这一元水相羟合物种计，不从单条平衡推断钡固相存在。'],
  ['barium-bicarbonate-pairing', '钡与碳酸氢根的水相离子对',
    'Ba²⁺(aq) + HCO₃⁻(aq) ⇌ BaHCO₃⁺(aq)', 'Ba+2 + HCO3- = BaHCO3+', '0.982', '常数基于碳酸氢根离子；碳酸钡固体及碳酸族其他形态另算。'],
  ['lithium-sulfate-aqueous-pairing', '锂与硫酸根的水相离子对',
    'Li⁺(aq) + SO₄²⁻(aq) ⇌ LiSO₄⁻(aq)', 'Li+ + SO4-2 = LiSO4-', '0.640', '保留一比一水相缔合，溶剂和活度模型改变时需复核对应数据。'],
  ['iron-iii-dichloride-aqueous-pairing', '二氯合铁(Ⅲ)的总生成平衡',
    'Fe³⁺(aq) + 2 Cl⁻(aq) ⇌ FeCl₂⁺(aq)', 'Fe+3 + 2 Cl- = FeCl2+', '2.13', '总生成常数包含两份自由氯离子，与一氯配位的常数不同。'],
  ['iron-iii-hydrogen-sulfate-aqueous-pairing', '三价铁与硫酸氢根缔合',
    'Fe³⁺(aq) + HSO₄⁻(aq) ⇌ FeHSO₄²⁺(aq)', 'Fe+3 + HSO4- = FeHSO4+2', '2.48', '采用所列硫酸氢根物种，铁价保持三价，硫酸根络合另算。'],
  ['iron-iii-disulfate-aqueous-pairing', '双硫酸根合铁(Ⅲ)的总生成平衡',
    'Fe³⁺(aq) + 2 SO₄²⁻(aq) ⇌ Fe(SO₄)₂⁻(aq)', 'Fe+3 + 2 SO4-2 = Fe(SO4)2-', '5.38', '采用两配体总形成常数，需独立处理铁的水解及一配体物种。'],
  ['iron-iii-dihydrogen-phosphate-aqueous-pairing', '三价铁与磷酸二氢根缔合',
    'Fe³⁺(aq) + H₂PO₄⁻(aq) ⇌ FeH₂PO₄²⁺(aq)', 'Fe+3 + H2PO4- = FeH2PO4+2', '5.43', '常数仅用于自由磷酸二氢根，铁价及配体的质子化态均有约定。'],
  ['manganese-ii-dichloride-aqueous-pairing', '二氯合锰(Ⅱ)的水相总生成平衡',
    'Mn²⁺(aq) + 2 Cl⁻(aq) ⇌ MnCl₂(aq)', 'Mn+2 + 2 Cl- = MnCl2', '0.250', '中性溶解态采用二配体总式。其他氯合物种与固相需另算。'],
  ['manganese-ii-bicarbonate-aqueous-pairing', '二价锰与碳酸氢根的缔合',
    'Mn²⁺(aq) + HCO₃⁻(aq) ⇌ MnHCO₃⁺(aq)', 'Mn+2 + HCO3- = MnHCO3+', '1.95', '保持锰的二价。碳酸根的酸碱分布及锰的固相或氧化过程另计。'],
  ['manganese-ii-sulfate-aqueous-pairing', '二价锰与硫酸根的水相离子对',
    'Mn²⁺(aq) + SO₄²⁻(aq) ⇌ MnSO₄(aq)', 'Mn+2 + SO4-2 = MnSO4', '2.250', '针对中性水相物种。实际固体、配体竞争及活度条件另算。'],
  ['manganese-ii-dinitrate-aqueous-pairing', '双硝酸根合锰(Ⅱ)的水相平衡',
    'Mn²⁺(aq) + 2 NO₃⁻(aq) ⇌ Mn(NO₃)₂(aq)', 'Mn+2 + 2 NO3- = Mn(NO3)2', '0.600', '按原表的中性水相物种建模。介质中的其他配位和平衡需独立考虑。'],
  ['aluminium-hydrogen-sulfate-aqueous-pairing', '铝与硫酸氢根的水相缔合',
    'Al³⁺(aq) + HSO₄⁻(aq) ⇌ AlHSO₄²⁺(aq)', 'Al+3 + HSO4- = AlHSO4+2', '0.46', '所列配体为硫酸氢根，硫酸根配位常数与铝水解另计。'],
  ['copper-ii-first-hydrolysis', '铜(Ⅱ)离子的第一级水解',
    'Cu²⁺(aq) + H₂O(l) ⇌ CuOH⁺(aq) + H⁺(aq)', 'Cu+2 + H2O = CuOH+ + H+', '−8.000', '只列第一阶水解，未计高阶羟基络合和可能的氢氧化物固相。'],
  ['copper-ii-sulfate-aqueous-pairing', '铜(Ⅱ)与硫酸根的水相离子对',
    'Cu²⁺(aq) + SO₄²⁻(aq) ⇌ CuSO₄(aq)', 'Cu+2 + SO4-2 = CuSO4', '2.310', '采用数据库中的中性水相物种，与硫酸铜固体或总分析浓度分列。'],
]

const sourceList = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'
const convention: EvidenceRef = {
  id: 'usgs-aqueous-additional-log-k', title: 'USGS PHREEQC Version 3 · SOLUTION_SPECIES',
  url: 'https://water.usgs.gov/water-resources/software/PHREEQC/documentation/phreeqc3-html/phreeqc3-50.htm#50593793_96148',
  locator: 'log_k 定义及 25 °C 参考温度', kind: 'reference',
}

export const reviewedAdditionalEquations: ReactionRecord[] = additionalAqueousRows.map(([id, titleZh, equation, sourceEquation, logK, context]) => {
  const parsed = parseEquation(equation)
  const identify = (term: (typeof parsed.reactants)[number]) => {
    const species = terms[term.formula]
    if (!species) throw new Error('水相反应物种未登记：' + term.formula)
    const [speciesId, nameZh] = species
    return { ...term, speciesId, nameZh }
  }
  return {
    id: 'rx-reviewed-' + id, revision: 1, titleZh, reactants: parsed.reactants.map(identify), products: parsed.products.map(identify),
    reversible: parsed.reversible, modelKind: 'equilibrium', scope: 'advanced_reference', topics: ['aqueous-equilibrium', 'ion-reactions'],
    conditions: ['25 °C。原数据库所列方向的 log₁₀ K = ' + logK + '，按活度定义。'],
    phenomenon: context,
    limitations: ['每条记录描述一个指定水相平衡。总体分布需要可用的物料、电荷及并存平衡。'],
    sources: [{ id: 'usgs-aqueous-' + id, kind: 'data', title: 'USGS PHREEQC · Attachment B', url: sourceList,
      locator: 'phreeqc.dat · SOLUTION_SPECIES · ' + sourceEquation }, convention],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})
