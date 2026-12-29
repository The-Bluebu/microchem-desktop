import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

const appendix = 'https://openstax.org/books/chemistry-2e/pages/g-standard-thermodynamic-properties-for-selected-substances'
const convention: EvidenceRef = {
  id: 'openstax-chem2e-53-standard-formation-hess',
  title: 'OpenStax Chemistry 2e · 5.3 Enthalpy',
  url: 'https://openstax.org/books/chemistry-2e/pages/5-3-enthalpy',
  locator: 'Standard States、Standard Enthalpy of Formation、Hess’s Law · 标准态定义及按化学计量系数求焓变',
  kind: 'textbook',
}

type SourceTerm = readonly [speciesId: string, nameZh: string, sourceRow: string, formationKjPerMol: string]

const tableG1: Readonly<Record<string, SourceTerm>> = {
  'O₂(g)': ['oxygen', '氧气', 'O 2(_g_)', '0'],
  'Al(s)': ['aluminium-metal', '铝', 'Al(_s_)', '0'],
  'Al₂O₃(s)': ['aluminium-oxide', '氧化铝', 'Al 2 O 3(_s_)', '-1676'],
  'Na(s)': ['sodium-metal', '钠', 'Na(_s_)', '0'],
  'Na₂O(s)': ['sodium-oxide', '氧化钠', 'Na 2 O(_s_)', '-414.2'],
  'H₂(g)': ['hydrogen', '氢气', 'H 2(_g_)', '0'],
  'B(s)': ['boron-element', '硼', 'B(_s_)', '0'],
  'Ba(s)': ['barium-metal', '钡', 'Ba(_s_)', '0'],
  'Ca(s)': ['calcium-metal', '钙', 'Ca(_s_)', '0'],
  'C(s)': ['graphite', '石墨', 'C(_s_) (graphite)', '0'],
  'S₈(s)': ['rhombic-sulfur', '斜方硫（S₈）', 'S 8(_s_) (rhombic)', '0'],
  'Fe(s)': ['iron-metal', '铁', 'Fe(_s_)', '0'],
  'Cu(s)': ['copper-metal', '铜', 'Cu(_s_)', '0'],
  'Mn(s)': ['manganese-metal', '锰', 'Mn(_s_)', '0'],
  'Si(s)': ['silicon', '硅', 'Si(_s_)', '0'],
  'Sn(s)': ['tin-metal', '锡', 'Sn(_s_)', '0'],
  'B₂O₃(s)': ['boron-trioxide', '三氧化二硼', 'B 2 O 3(_s_)', '-1273.5'],
  'BaSO₄(s)': ['barium-sulfate', '硫酸钡', 'BaSO 4(_s_)', '-1473.2'],
  'CaSO₄(s)': ['calcium-sulfate', '无水硫酸钙', 'CaSO 4(s)', '-1434.5'],
  'CaSO₄·2H₂O(s)': ['gypsum', '二水合硫酸钙', 'CaSO 4·2H 2 O(_s_)', '-2022.63'],
  'CaCO₃(s)': ['calcium-carbonate', '方解石（碳酸钙）', 'CaCO 3(_s_) (calcite)', '-1220.0'],
  'Fe₂O₃(s)': ['iron-iii-oxide', '氧化铁(Ⅲ)', 'Fe 2 O 3(_s_)', '-824.2'],
  'Cu₂O(s)': ['copper-i-oxide', '氧化亚铜', 'Cu 2 O(_s_)', '-168.6'],
  'CuO(s)': ['copper-ii-oxide', '氧化铜(Ⅱ)', 'CuO(_s_)', '-157.3'],
  'MnO(s)': ['manganese-ii-oxide', '氧化锰(Ⅱ)', 'MnO(_s_)', '-385.2'],
  'Mn₂O₃(s)': ['manganese-iii-oxide', '氧化锰(Ⅲ)', 'Mn 2 O 3(_s_)', '-958.97'],
  'Mn₃O₄(s)': ['manganese-ii-iii-oxide', '四氧化三锰', 'Mn 3 O 4(_s_)', '-1378.83'],
  'SiC(s)': ['silicon-carbide-cubic', '立方 β-碳化硅', 'SiC(_s, beta cubic_)', '-73.22'],
  'SnO₂(s)': ['tin-iv-oxide', '二氧化锡', 'SnO 2(_s_)', '-577.6'],
  'SnO(s)': ['tin-ii-oxide', '氧化亚锡', 'SnO(_s_)', '-285.8'],
  'H₂O(l)': ['water', '液态水', 'H 2 O(_l_)', '-285.83'],
  'Cl₂(g)': ['chlorine', '氯气', 'Cl 2(_g_)', '0'],
  'Co(s)': ['cobalt-metal', '钴', 'Co(_s_)', '0'],
  'F₂(g)': ['fluorine', '氟气', 'F 2(_g_)', '0'],
  'K(s)': ['potassium-metal', '钾', 'K(_s_)', '0'],
  'Li(s)': ['lithium-metal', '锂', 'Li(_s_)', '0'],
  'Ti(s)': ['titanium-metal', '钛', 'Ti(_s_)', '0'],
  'W(s)': ['tungsten-metal', '钨', 'W(_s_)', '0'],
  'Zn(s)': ['zinc-metal', '锌', 'Zn(_s_)', '0'],
  'BaO(s)': ['barium-oxide', '氧化钡', 'BaO(_s_)', '-548.0'],
  'CaO(s)': ['calcium-oxide', '氧化钙', 'CaO(_s_)', '-634.9'],
  'Co₃O₄(s)': ['cobalt-ii-iii-oxide', '四氧化三钴', 'Co 3 O 4(_s_)', '-910.02'],
  'CoO(s)': ['cobalt-ii-oxide', '氧化钴(Ⅱ)', 'CoO(_s_)', '-237.9'],
  'Fe₃C(s)': ['cementite', '渗碳体（Fe₃C）', 'Fe 3 C(_s_)', '25.10'],
  'FeO(s)': ['iron-ii-oxide', '氧化亚铁', 'FeO(_s_)', '-272.0'],
  'Fe₃O₄(s)': ['magnetite', '四氧化三铁', 'Fe 3 O 4(_s_)', '-1118.4'],
  'H₃BO₃(s)': ['boric-acid', '硼酸', 'H 3 BO 3(_s_)', '-1094.33'],
  'KCl(s)': ['potassium-chloride', '氯化钾', 'KCl(_s_)', '-436.5'],
  'LiF(s)': ['lithium-fluoride', '氟化锂', 'LiF(_s_)', '-616.0'],
  'MnO₂(s)': ['manganese-dioxide', '二氧化锰', 'MnO 2(_s_)', '-520.03'],
  'TiO₂(s)': ['titanium-dioxide', '二氧化钛', 'TiO 2(_s_)', '-944.0'],
  'WO₃(s)': ['tungsten-trioxide', '三氧化钨', 'WO 3(_s_)', '-842.9'],
  'ZnCl₂(s)': ['zinc-chloride', '氯化锌', 'ZnCl 2(_s_)', '-415.1'],
  'ZnS(s)': ['zinc-sulfide', '硫化锌', 'ZnS(_s_)', '-206.0'],
  'ZnSO₄(s)': ['zinc-sulfate', '无水硫酸锌', 'ZnSO 4(_s_)', '-982.8'],
  'CaSO₃·H₂O(s)': ['calcium-sulfite-monohydrate', '一水合亚硫酸钙', 'CaSO 3·H 2 O(_s_)', '-1752.68'],
}

export interface ThermochemicalEntry {
  id: string
  title: string
  equation: string
  kind: 'formation' | 'hess'
  limitation: string
}

function thermalDatum({ formula, phase }: Pick<Term, 'formula' | 'phase'>): SourceTerm {
  const entry = tableG1[formula + '(' + phase + ')']
  if (!entry) throw new Error('未找到表 G1 的热化学物种。')
  return entry
}

export function tableFormationEnthalpy(term: Pick<Term, 'formula' | 'phase'>) {
  return Number(thermalDatum(term)[3])
}

export function tableReactionEnthalpy(reaction: Pick<ReactionRecord, 'reactants' | 'products'>) {
  const sum = (side: readonly Term[]) => side.reduce((total, term) => total + term.coefficient * tableFormationEnthalpy(term), 0)
  return sum(reaction.products) - sum(reaction.reactants)
}

function identify(term: Omit<Term, 'speciesId'>): Term {
  const [speciesId, nameZh] = thermalDatum(term)
  return { ...term, speciesId, nameZh }
}

function typography(value: string) {
  return value.replace(/^-/, '−')
}

function sourceRows(terms: readonly Term[]) {
  return [...new Set(terms.map((term) => {
    const [, , label, value] = thermalDatum(term)
    return label.replaceAll('_', '').replaceAll(' ', '')
      .replace('(graphite)', '（石墨）').replace('(rhombic)', '（斜方硫）')
      .replace('(calcite)', '（方解石）').replace('(s,betacubic)', '(s)（立方 β 相）') + ' ' + typography(value)
  }))]
}

const referenceCondition = '参考温度 298.15 K。教材采用 IUPAC 的 1 bar 标准态约定，数值照录表 G1，未对原始测值逐条换算压力。'

export function createStandardEnthalpyRecord(entry: ThermochemicalEntry): ReactionRecord {
  const parsed = parseEquation(entry.equation)
  const reactants = parsed.reactants.map(identify)
  const products = parsed.products.map(identify)
  const terms = [...reactants, ...products]
  const values = terms.map((term) => thermalDatum(term)[3]).filter((value) => value !== '0')
  const digits = Math.min(...values.map((value) => value.split('.')[1]?.length ?? 0))
  const enthalpy = typography(tableReactionEnthalpy({ reactants, products }).toFixed(digits))
  const result = '按所写方程式每 1 mol 反应的标准反应焓约为 ' + enthalpy + ' kJ/mol。'
  const [product] = products
  if (entry.kind === 'formation' && (!product || products.length !== 1 || reactants.some((term) => thermalDatum(term)[3] !== '0'))) {
    throw new Error('标准生成焓定义式须以标准态元素生成一种指定产物。')
  }
  const phenomenon = entry.kind === 'formation' && product
    ? '每 1 mol 产物的表列标准生成焓为 ' + typography(thermalDatum(product)[3]) + ' kJ/mol。' + result
    : '用表列各物种标准生成焓按化学计量系数加权，取产物合计减去反应物合计。' + result
  return {
    id: 'rx-reviewed-thermochemical-' + entry.id,
    titleZh: entry.title,
    revision: 1,
    aliases: [entry.equation],
    reactants,
    products,
    modelKind: 'stoichiometry',
    topics: ['matter', 'reaction-basics', 'thermochemistry'],
    conditions: [referenceCondition],
    sources: [
      { id: 'openstax-chem2e-table-g1-' + entry.id, title: 'OpenStax Chemistry 2e · 附录 G', url: appendix,
        locator: '表 G1 · ΔH°f（kJ/mol）列 · ' + sourceRows(terms).join('；'), kind: 'textbook' },
      convention,
    ],
    phenomenon,
    limitations: [entry.limitation, (entry.kind === 'formation' ? '生成式由标准生成焓定义导出。' : '净式焓变由盖斯定律推导。')
      + ' 本条记录只用于状态焓与净计量，可行路径、实际反应条件和速率没有建模。'],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    scope: 'advanced_reference',
  }
}
