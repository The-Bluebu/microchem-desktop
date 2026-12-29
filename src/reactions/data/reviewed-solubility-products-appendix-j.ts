import { parseEquation, type ReactionRecord, type Term } from '../core'

const sourceUrl = 'https://openstax.org/books/chemistry-2e/pages/j-solubility-products'
type NamedSpecies = readonly [id: string, nameZh: string, structureId?: string]

const species: Readonly<Record<string, NamedSpecies>> = {
  'Ag⁺': ['silver-ion', '银离子'],
  'Pb²⁺': ['lead-ii-ion', '铅(Ⅱ)离子'],
  'Hg₂²⁺': ['mercury-i-dimer', '二聚汞(Ⅰ)离子'],
  'Cu²⁺': ['cupric', '铜(Ⅱ)离子'],
  'Cd²⁺': ['cadmium-ii-ion', '镉(Ⅱ)离子'],
  'Bi³⁺': ['bismuth-iii-ion', '铋(Ⅲ)离子'],
  'BiO⁺': ['bismuthyl', '氧铋(Ⅲ)离子'],
  'Ba²⁺': ['barium-ion', '钡离子'],
  'Ni²⁺': ['nickel-ii-ion', '镍(Ⅱ)离子'],
  'Sn²⁺': ['tin-ii-ion', '锡(Ⅱ)离子'],
  'CN⁻': ['cyanide', '氰根'],
  'Cl⁻': ['chloride', '氯离子'],
  'I⁻': ['iodide', '碘离子'],
  'SO₄²⁻': ['sulfate', '硫酸根'],
  'CrO₄²⁻': ['chromate', '铬酸根'],
  'S²⁻': ['sulfide', '硫离子'],
  'OH⁻': ['hydroxide', '氢氧根'],
  'AgCN': ['silver-cyanide', '氰化银'],
  'Ag₂S': ['silver-sulfide', '硫化银'],
  'PbCrO₄': ['lead-ii-chromate', '铬酸铅(Ⅱ)'],
  'Hg₂Cl₂': ['mercury-i-chloride', '氯化亚汞'],
  'Hg₂I₂': ['mercury-i-iodide', '碘化亚汞'],
  'Hg₂SO₄': ['mercury-i-sulfate', '硫酸亚汞'],
  'CuS': ['copper-ii-sulfide', '硫化铜(Ⅱ)'],
  'CdS': ['cadmium-sulfide', '硫化镉'],
  'Bi₂S₃': ['bismuth-iii-sulfide', '硫化铋(Ⅲ)'],
  'BiOCl': ['bismuth-oxychloride', '氯氧化铋'],
  'BaCrO₄': ['barium-chromate', '铬酸钡'],
  'Ni(OH)₂': ['nickel-ii-hydroxide', '氢氧化镍(Ⅱ)'],
  'SnS': ['tin-ii-sulfide', '硫化亚锡(Ⅱ)'],
}

interface SourceRow {
  id: string
  title: string
  solid: string
  expression: string
  ksp: string
  explanation: string
  boundary: string
}

const rows: readonly SourceRow[] = [
  {
    id: 'silver-cyanide-dissolution', title: '氰化银的溶解平衡',
    solid: 'AgCN', expression: 'AgCN(s) ⇌ Ag⁺(aq) + CN⁻(aq)', ksp: '1.2×10⁻¹⁶',
    explanation: '一份氰化银溶解给出一份银离子和一份氰根，离子积为 c(Ag⁺)·c(CN⁻)。',
    boundary: '氰根在酸性溶液中会质子化为 HCN，实际溶解度随 pH 改变；本行只给出 25 °C 的纯固相 Ksp。',
  },
  {
    id: 'silver-sulfide-dissolution', title: '硫化银的溶解平衡',
    solid: 'Ag₂S', expression: 'Ag₂S(s) ⇌ 2 Ag⁺(aq) + S²⁻(aq)', ksp: '1.6×10⁻⁴⁹',
    explanation: '一份硫化银溶解给出两份银离子和一份硫离子，离子积为 c(Ag⁺)²·c(S²⁻)。',
    boundary: '表列 Ksp 以 S²⁻ 为基准；实际硫化物溶液中 S²⁻ 会与 HS⁻、H₂S 平衡，因此该值不能直接当作总硫溶解度。',
  },
  {
    id: 'lead-chromate-dissolution', title: '铬酸铅(Ⅱ)的溶解平衡',
    solid: 'PbCrO₄', expression: 'PbCrO₄(s) ⇌ Pb²⁺(aq) + CrO₄²⁻(aq)', ksp: '2×10⁻¹⁶',
    explanation: '一份铬酸铅溶解给出一份铅(Ⅱ)和一份铬酸根，是黄色沉淀的定量基础。',
    boundary: '铬酸根会随 pH 转为重铬酸根，实际沉淀条件还需考虑酸碱平衡；本行只描述纯固相与两种离子。',
  },
  {
    id: 'mercury-i-chloride-dissolution', title: '氯化亚汞（甘汞）的溶解平衡',
    solid: 'Hg₂Cl₂', expression: 'Hg₂Cl₂(s) ⇌ Hg₂²⁺(aq) + 2 Cl⁻(aq)', ksp: '1.1×10⁻¹⁸',
    explanation: '亚汞以二聚离子 Hg₂²⁺ 存在，溶解式为一份固相给出一个二聚离子和两个氯离子。',
    boundary: '本行按 Hg₂²⁺ 整体记账，不拆分两个汞(Ⅰ)；汞(Ⅱ)与汞(Ⅰ)的相互转化另计。',
  },
  {
    id: 'mercury-i-iodide-dissolution', title: '碘化亚汞的溶解平衡',
    solid: 'Hg₂I₂', expression: 'Hg₂I₂(s) ⇌ Hg₂²⁺(aq) + 2 I⁻(aq)', ksp: '4.5×10⁻²⁹',
    explanation: '与氯化亚汞同构，一份固相给出一个 Hg₂²⁺ 和两个碘离子。',
    boundary: '碘离子过量时可能生成可溶性汞碘配合物，本行不含配位平衡。',
  },
  {
    id: 'mercury-i-sulfate-dissolution', title: '硫酸亚汞的溶解平衡',
    solid: 'Hg₂SO₄', expression: 'Hg₂SO₄(s) ⇌ Hg₂²⁺(aq) + SO₄²⁻(aq)', ksp: '7.4×10⁻⁷',
    explanation: '一份硫酸亚汞溶解给出一个二聚汞(Ⅰ)离子和一份硫酸根，溶解度明显高于卤化亚汞。',
    boundary: '硫酸根的质子化与离子对会影响高浓度条件，本行只取 25 °C 表列 Ksp。',
  },
  {
    id: 'copper-ii-sulfide-dissolution', title: '硫化铜(Ⅱ)的溶解平衡',
    solid: 'CuS', expression: 'CuS(s) ⇌ Cu²⁺(aq) + S²⁻(aq)', ksp: '8.5×10⁻⁴⁵',
    explanation: '一份硫化铜溶解给出一份铜(Ⅱ)和一份硫离子，极小的 Ksp 是硫化铜难溶的定量表述。',
    boundary: '表列值按 S²⁻ 基准；实际溶液中硫形态受 pH 控制，且铜可能形成氯或氨配合物。',
  },
  {
    id: 'cadmium-sulfide-dissolution', title: '硫化镉的溶解平衡',
    solid: 'CdS', expression: 'CdS(s) ⇌ Cd²⁺(aq) + S²⁻(aq)', ksp: '1.0×10⁻²⁸',
    explanation: '一份硫化镉溶解给出一份镉(Ⅱ)和一份硫离子，是镉与铜、锌硫化物分组沉淀的定量依据。',
    boundary: '本行只描述纯固相与自由离子。实际分组沉淀还取决于酸度、总硫和共存配体，硫化物 Ksp 的数值本身也依测定基准而变化。',
  },
  {
    id: 'bismuth-iii-sulfide-dissolution', title: '硫化铋(Ⅲ)的溶解平衡',
    solid: 'Bi₂S₃', expression: 'Bi₂S₃(s) ⇌ 2 Bi³⁺(aq) + 3 S²⁻(aq)', ksp: '1×10⁻⁹⁷',
    explanation: '一份硫化铋溶解给出两份铋(Ⅲ)和三份硫离子，离子积为 c(Bi³⁺)²·c(S²⁻)³。',
    boundary: '表列 Ksp 极小，实际溶解度受铋水解与硫形态控制；不能用单一 Ksp 推断真实分析分离条件。',
  },
  {
    id: 'bismuth-oxychloride-dissolution', title: '氯氧化铋的溶解平衡',
    solid: 'BiOCl', expression: 'BiOCl(s) ⇌ BiO⁺(aq) + Cl⁻(aq)', ksp: '1.8×10⁻³¹',
    explanation: '铋(Ⅲ)在氯离子存在下常以氯氧化铋形式沉淀，本行按 BiO⁺ 与 Cl⁻ 的离子积表示。',
    boundary: 'BiO⁺ 是形式记账物种，实际铋在水溶液中会水解为多种羟合物；本行不给出物种分布。',
  },
  {
    id: 'barium-chromate-dissolution', title: '铬酸钡的溶解平衡',
    solid: 'BaCrO₄', expression: 'BaCrO₄(s) ⇌ Ba²⁺(aq) + CrO₄²⁻(aq)', ksp: '8.5×10⁻¹¹',
    explanation: '一份铬酸钡溶解给出一份钡离子和一份铬酸根，可用于比较铬酸钡与铬酸铅的沉淀顺序。',
    boundary: '铬酸根的酸碱平衡会影响有效浓度；本行只给纯固相在 25 °C 的 Ksp。',
  },
  {
    id: 'nickel-ii-hydroxide-dissolution', title: '氢氧化镍(Ⅱ)的溶解平衡',
    solid: 'Ni(OH)₂', expression: 'Ni(OH)₂(s) ⇌ Ni²⁺(aq) + 2 OH⁻(aq)', ksp: '1.6×10⁻¹⁶',
    explanation: '一份氢氧化镍溶解给出一份镍(Ⅱ)和两份氢氧根，离子积为 c(Ni²⁺)·c(OH⁻)²。',
    boundary: '镍(Ⅱ)在强碱中可能生成羟合阴离子，本行只描述纯固相与自由离子。',
  },
  {
    id: 'tin-ii-sulfide-dissolution', title: '硫化亚锡(Ⅱ)的溶解平衡',
    solid: 'SnS', expression: 'SnS(s) ⇌ Sn²⁺(aq) + S²⁻(aq)', ksp: '1×10⁻²⁶',
    explanation: '一份硫化亚锡溶解给出一份锡(Ⅱ)和一份硫离子，属于硫化亚锡难溶的定量表述。',
    boundary: '锡(Ⅱ)易被氧化为锡(Ⅳ)，且硫形态受 pH 控制；本行只描述指定固相与两种离子。',
  },
]

function identify(term: Omit<Term, 'speciesId'>): Term {
  const known = species[term.formula]
  if (!known || !term.phase) {
    throw new Error('OpenStax 附录 J 记录缺少物种或相态信息 ' + term.formula)
  }
  const [speciesId, nameZh, structureId] = known
  return { ...term, speciesId, nameZh, ...(structureId ? { structureId } : {}) }
}

export const reviewedSolubilityProductsAppendixJ: ReactionRecord[] = rows.map((row) => {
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
    topics: ['precipitation', 'ion-reactions', 'aqueous-equilibrium'],
    phenomenon: row.explanation,
    conditions: ['25 °C、纯固相活度为 1 的活度基准，表列 Ksp = ' + row.ksp + '。'],
    limitations: [row.boundary],
    sources: [{
      id: 'openstax-chemistry-2e-appendix-j-' + row.id,
      title: 'OpenStax Chemistry 2e · Appendix J',
      url: sourceUrl,
      kind: 'data',
      locator: 'Appendix J · Solubility Products · ' + row.solid + ' · Ksp = ' + row.ksp,
    }],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})
