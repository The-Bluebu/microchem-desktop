import { parseEquation, type EvidenceRef, type ReactionRecord } from '../core'

type SpeciesIdentity = { speciesId: string; nameZh: string; structureId?: string }
const species: Record<string, SpeciesIdentity> = {
  'Pb²⁺': { speciesId: 'lead-ii-ion', nameZh: '铅(Ⅱ)离子' },
  'I⁻': { speciesId: 'iodide', nameZh: '碘离子' },
  'PbI₂': { speciesId: 'lead-ii-iodide', nameZh: '碘化铅(Ⅱ)' },
  'CO₃²⁻': { speciesId: 'carbonate', nameZh: '碳酸根' },
  'PbCO₃': { speciesId: 'lead-ii-carbonate', nameZh: '碳酸铅(Ⅱ)' },
  CuBr: { speciesId: 'copper-i-bromide', nameZh: '溴化亚铜' },
  'Cu⁺': { speciesId: 'cuprous', nameZh: '铜(Ⅰ)离子' },
  'Br⁻': { speciesId: 'bromide', nameZh: '溴离子' },
  'Ca(OH)₂': { speciesId: 'calcium-hydroxide', nameZh: '氢氧化钙' },
  'Ca²⁺': { speciesId: 'calcium-ion', nameZh: '钙离子' },
  'OH⁻': { speciesId: 'hydroxide', nameZh: '氢氧根' },
  'Mn²⁺': { speciesId: 'manganese-ii-ion', nameZh: '锰(Ⅱ)离子' },
  'Mn(OH)₂': { speciesId: 'manganese-ii-hydroxide', nameZh: '氢氧化锰(Ⅱ)' },
  'HPO₄²⁻': { speciesId: 'hydrogen-phosphate', nameZh: '磷酸氢根' },
  'CaHPO₄': { speciesId: 'calcium-hydrogen-phosphate', nameZh: '磷酸氢钙' },
  'C₂O₄²⁻': { speciesId: 'oxalate', nameZh: '草酸根' },
  'H₂O': { speciesId: 'water', nameZh: '水', structureId: 'h2o' },
  'CaC₂O₄·H₂O': { speciesId: 'calcium-oxalate-monohydrate', nameZh: '一水合草酸钙' },
  'PO₄³⁻': { speciesId: 'phosphate', nameZh: '磷酸根' },
  'Ca₅(PO₄)₃OH': { speciesId: 'hydroxyapatite', nameZh: '羟基磷灰石' },
  'Fe³⁺': { speciesId: 'ferric', nameZh: '三价铁离子' },
  'FePO₄': { speciesId: 'iron-iii-phosphate', nameZh: '磷酸铁(Ⅲ)' },
  'HNO₂': { speciesId: 'nitrous-acid', nameZh: '亚硝酸' },
  'H₃O⁺': { speciesId: 'hydronium', nameZh: '水合氢离子' },
  'NO₂⁻': { speciesId: 'nitrite', nameZh: '亚硝酸根' },
  HCOOH: { speciesId: 'formic-acid', nameZh: '甲酸' },
  'HCOO⁻': { speciesId: 'formate', nameZh: '甲酸根' },
  '(CH₃)₃N': { speciesId: 'trimethylamine', nameZh: '三甲胺' },
  '(CH₃)₃NH⁺': { speciesId: 'trimethylammonium', nameZh: '三甲铵根' },
  'C₂H₄': { speciesId: 'ethene', nameZh: '乙烯', structureId: 'mol-vggsqfucumxweo-uhfffaoysa-n' },
  'C₂H₆': { speciesId: 'ethane', nameZh: '乙烷', structureId: 'mol-otmsdbzupauedd-uhfffaoysa-n' },
  'C₃H₈': { speciesId: 'propane', nameZh: '丙烷' },
  'C₈H₁₈': { speciesId: 'octane', nameZh: '正辛烷' },
  'O₂': { speciesId: 'oxygen', nameZh: '氧气', structureId: 'mol-mymofizgzyhomd-uhfffaoysa-n' },
  'CO₂': { speciesId: 'carbon-dioxide', nameZh: '二氧化碳', structureId: 'co2' },
  'ZnCO₃': { speciesId: 'zinc-carbonate', nameZh: '碳酸锌' },
  ZnO: { speciesId: 'zinc-oxide', nameZh: '氧化锌' },
  Si: { speciesId: 'silicon', nameZh: '硅' },
  'N₂': { speciesId: 'nitrogen', nameZh: '氮气', structureId: 'mol-ijgrmhoshxdmsa-uhfffaoysa-n' },
  'Si₃N₄': { speciesId: 'silicon-nitride', nameZh: '氮化硅' },
  Mg: { speciesId: 'magnesium-metal', nameZh: '镁' },
  'MnO₂': { speciesId: 'manganese-dioxide', nameZh: '二氧化锰' },
  'Mn₂O₃': { speciesId: 'manganese-iii-oxide', nameZh: '氧化锰(Ⅲ)' },
  'Mg(OH)₂': { speciesId: 'magnesium-hydroxide', nameZh: '氢氧化镁' },
}

const urls = {
  '4.1': '4-1-writing-and-balancing-chemical-equations',
  '4.2': '4-2-classifying-chemical-reactions',
  '4.3': '4-3-reaction-stoichiometry',
  '4.4': '4-4-reaction-yields',
  '14.3': '14-3-relative-strengths-of-acids-and-bases',
  '15.1': '15-1-precipitation-and-dissolution',
}

function textbook(section: keyof typeof urls, locator: string, id: string): EvidenceRef {
  return {
    id: 'openstax-chem2e-' + id,
    title: 'OpenStax Chemistry 2e · ' + section,
    url: 'https://openstax.org/books/chemistry-2e/pages/' + urls[section],
    locator,
    kind: 'textbook',
  }
}

function jiangsu2026(number: number, page: number, imageId: string, detail: string): EvidenceRef {
  return {
    id: 'jiangsu-2026-chemical-' + number,
    title: '2026 年江苏普通高中学业水平选择性考试化学公开扫描副本',
    url: 'https://img.gaokaozhitongche.com/uploads/img/2026/0921/' + imageId + '.png',
    locator: '扫描第 ' + page + ' 页 · 第 ' + number + ' 题 · ' + detail,
    kind: 'exam',
  }
}

interface ReviewedEquation {
  id: string
  titleZh: string
  expression: string
  source: EvidenceRef
  modelKind: NonNullable<ReactionRecord['modelKind']>
  topics: readonly string[]
  condition: string
  phenomenon: string
  limitation: string
}

function reviewed({
  id, titleZh, expression, source, modelKind, topics, condition, phenomenon, limitation,
}: ReviewedEquation): ReactionRecord {
  const { reactants, products, reversible } = parseEquation(expression)
  const namedTerm = <T extends { formula: string }>(term: T) => {
    const identity = species[term.formula]
    if (!identity) throw new Error('审核反应缺少物种身份：' + term.formula)
    return { ...term, ...identity }
  }
  return {
    id: 'rx-reviewed-' + id,
    revision: 1,
    titleZh,
    aliases: [expression],
    reactants: reactants.map(namedTerm),
    products: products.map(namedTerm),
    reversible,
    modelKind,
    topics,
    conditions: [condition],
    phenomenon,
    limitations: [limitation],
    sources: [source],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    scope: source.kind === 'exam' ? 'jiangsu_context' : 'classroom_core',
  }
}

const precipitationTopics = ['ion-reactions', 'precipitation', 'aqueous-equilibrium']
const acidBaseTopics = ['ion-reactions', 'aqueous-equilibrium']
const combustionTopics = ['redox', 'matter', 'thermochemistry']
const completeCombustion = '完全燃烧的理想计量；产物按冷却后液态水表示。'
const combustionLimit = '只比较物质的量和限量反应物。高温时水的相态不同，模型不计算火焰、速率或放热量。'

export const reviewedSupplement: ReactionRecord[] = [
  reviewed({
    id: 'lead-iodide', titleZh: '碘化铅(Ⅱ)沉淀',
    expression: 'Pb²⁺(aq) + 2 I⁻(aq) → PbI₂(s)',
    source: textbook('4.2', 'Precipitation Reactions and Solubility Rules · 图 4.4 前的碘化铅净离子式', 'lead-iodide'),
    modelKind: 'stoichiometry', topics: precipitationTopics,
    condition: '水溶液中离子积高于碘化铅的溶度积。',
    phenomenon: '可见黄色固体，溶液中的铅离子和碘离子减少。',
    limitation: '虚拟计量模型，未计算残余浓度和络合。',
  }),
  reviewed({
    id: 'lead-carbonate', titleZh: '碳酸铅(Ⅱ)沉淀',
    expression: 'Pb²⁺(aq) + CO₃²⁻(aq) → PbCO₃(s)',
    source: textbook('4.2', '例 4.3(c) · 碳酸铵和硝酸铅混合对应的净离子式', 'lead-carbonate'),
    modelKind: 'stoichiometry', topics: precipitationTopics,
    condition: '水溶液中碳酸根存在且离子积超过碳酸铅的溶度积。',
    phenomenon: '出现碳酸铅固体，溶液中参与沉淀的两种离子减少。',
    limitation: '虚拟计量模型，未计算 pH 对碳酸根比例的影响。',
  }),
  reviewed({
    id: 'copper-bromide-solubility', titleZh: '溴化亚铜溶解平衡',
    expression: 'CuBr(s) ⇌ Cu⁺(aq) + Br⁻(aq)',
    source: textbook('15.1', '例 15.3 · 溴化亚铜溶解式和溶度积表达式', 'copper-bromide'),
    modelKind: 'equilibrium', topics: precipitationTopics,
    condition: '固体与水相接触的溶度积教学模型，忽略其他络合或氧化还原过程。',
    phenomenon: '少量固体溶解，饱和时固相与溶液可共存。',
    limitation: '水相铜(Ⅰ)的其他转化需另建模型，界面不从净式估算实际残留量。',
  }),
  reviewed({
    id: 'calcium-hydroxide-solubility', titleZh: '氢氧化钙溶解平衡',
    expression: 'Ca(OH)₂(s) ⇌ Ca²⁺(aq) + 2 OH⁻(aq)',
    source: textbook('15.1', '例 15.4 · 氢氧化钙溶解式及产物计量', 'calcium-hydroxide'),
    modelKind: 'equilibrium', topics: precipitationTopics,
    condition: '固相接触水相的理想平衡；以无其他反应物的溶液为基础模型。',
    phenomenon: '少量固体溶解，进入溶液的钙离子与氢氧根物质的量之比为 1∶2。',
    limitation: '空气中的二氧化碳会改变实际体系，本记录只表达溶解平衡。',
  }),
  reviewed({
    id: 'manganese-hydroxide', titleZh: '氢氧化锰(Ⅱ)沉淀',
    expression: 'Mn²⁺(aq) + 2 OH⁻(aq) ⇌ Mn(OH)₂(s)',
    source: textbook('15.1', '例 15.10 · 含锰水中 Mn(OH)₂ 的沉淀与溶解', 'manganese-hydroxide'),
    modelKind: 'equilibrium', topics: precipitationTopics,
    condition: '存在可用的氢氧根，且按产物固相的离子积超过其溶度积。',
    phenomenon: '有固体沉淀，并降低溶液中的锰(Ⅱ)离子含量。',
    limitation: '未计入空气氧化后形成的固相或颜色变化。',
  }),
  reviewed({
    id: 'calcium-hydrogen-phosphate', titleZh: '磷酸氢钙的沉淀判据',
    expression: 'Ca²⁺(aq) + HPO₄²⁻(aq) ⇌ CaHPO₄(s)',
    source: textbook('15.1', '例 15.7 后的 Check Your Learning · CaHPO₄ 的离子积判定', 'calcium-hydrogen-phosphate'),
    modelKind: 'equilibrium', topics: precipitationTopics,
    condition: '以题目设定的 CaHPO₄ 固相为对象；只有离子积超过溶度积时才析出。',
    phenomenon: '离子积低于溶度积时无沉淀；超过时可形成固体。',
    limitation: '教材练习给出未达到阈值的情形，不能把展示的平衡式读成该例一定沉淀。',
  }),
  reviewed({
    id: 'calcium-oxalate-monohydrate', titleZh: '一水合草酸钙沉淀',
    expression: 'Ca²⁺(aq) + C₂O₄²⁻(aq) + H₂O(l) ⇌ CaC₂O₄·H₂O(s)',
    source: textbook('15.1', '例 15.9 · 一水合草酸钙固相和沉淀起始条件', 'calcium-oxalate'),
    modelKind: 'equilibrium', topics: precipitationTopics,
    condition: '水相离子积超过一水合草酸钙的溶度积，稀溶液中近似把水的活度视为常数。',
    phenomenon: '钙离子、草酸根与结晶水形成所示固相。',
    limitation: '计量式显式写入固相所含的结晶水，只记录参与固相形成的水。',
  }),
  reviewed({
    id: 'hydroxyapatite', titleZh: '羟基磷灰石沉淀',
    expression: '5 Ca²⁺(aq) + 3 PO₄³⁻(aq) + OH⁻(aq) ⇌ Ca₅(PO₄)₃OH(s)',
    source: textbook('15.1', 'The Role of Precipitation in Wastewater Treatment · 图 15.6 后羟基磷灰石净式', 'hydroxyapatite'),
    modelKind: 'equilibrium', topics: [...precipitationTopics, 'industrial-process'],
    condition: '偏碱的含钙、磷酸盐水相；以所列羟基磷灰石作为可能出现的固相。',
    phenomenon: '一部分溶液磷进入固相，钙离子也共同消耗。',
    limitation: '净式用于说明除磷原理。实际水样可能出现其他磷酸钙固相。',
  }),
  reviewed({
    id: 'iron-phosphate', titleZh: '磷酸铁(Ⅲ)沉淀',
    expression: 'Fe³⁺(aq) + PO₄³⁻(aq) ⇌ FePO₄(s)',
    source: jiangsu2026(12, 4, '1789976711278089', '磷酸铁(Ⅲ)先析出并随 pH 增大发生固相转化的题干'),
    modelKind: 'equilibrium', topics: precipitationTopics,
    condition: '磷酸根与三价铁的离子积达到析出区间，且比较的固相为磷酸铁。',
    phenomenon: '在题示溶液条件下先出现磷酸铁沉淀。',
    limitation: '题面还涉及更高 pH 下氢氧化铁的形成。此单式不描述固相转换过程。',
  }),
  reviewed({
    id: 'nitrous-acid-ionization', titleZh: '亚硝酸在水中的电离',
    expression: 'HNO₂(aq) + H₂O(l) ⇌ H₃O⁺(aq) + NO₂⁻(aq)',
    source: textbook('14.3', '例 14.11 · 亚硝酸以水为受质子体的电离方程式', 'nitrous-acid'),
    modelKind: 'equilibrium', topics: acidBaseTopics,
    condition: '稀水溶液中的酸解离平衡，忽略亚硝酸其他转化。',
    phenomenon: '仅部分亚硝酸以亚硝酸根存在，体系出现水合氢离子。',
    limitation: '净式不计算实际电离度和 pH，仍需要初始浓度和酸解离常数等数据。',
  }),
  reviewed({
    id: 'formic-acid-ionization', titleZh: '甲酸在水中的电离',
    expression: 'HCOOH(aq) + H₂O(l) ⇌ H₃O⁺(aq) + HCOO⁻(aq)',
    source: textbook('14.3', '例 14.12 · 甲酸、水合氢离子和甲酸根的平衡关系', 'formic-acid'),
    modelKind: 'equilibrium', topics: acidBaseTopics,
    condition: '稀水溶液中的弱酸解离。',
    phenomenon: '甲酸分子、甲酸根和水合氢离子共存。',
    limitation: '忽略活度修正，具体电离度还随初始浓度和温度而变。',
  }),
  reviewed({
    id: 'trimethylamine-protonation', titleZh: '三甲胺在水中的质子转移',
    expression: '(CH₃)₃N(aq) + H₂O(l) ⇌ (CH₃)₃NH⁺(aq) + OH⁻(aq)',
    source: textbook('14.3', '例 14.13 · 三甲胺水溶液中的质子化方程式', 'trimethylamine'),
    modelKind: 'equilibrium', topics: acidBaseTopics,
    condition: '低浓度水相的弱碱平衡，水提供可转移的质子。',
    phenomenon: '部分三甲胺变为三甲铵离子，同时生成氢氧根。',
    limitation: '净式展示共轭酸碱对；产物比例需平衡参数和初始组成。',
  }),
  reviewed({
    id: 'ethene-combustion', titleZh: '乙烯完全燃烧',
    expression: 'C₂H₄(g) + 3 O₂(g) → 2 CO₂(g) + 2 H₂O(l)',
    source: textbook('4.2', '例 4.6(e) · 乙烯、氧气的燃烧式与氧化数分析', 'ethene-combustion'),
    modelKind: 'stoichiometry', topics: combustionTopics, condition: completeCombustion,
    phenomenon: '每 1 份物质的量的乙烯完全反应时，生成 2 份二氧化碳和 2 份水。',
    limitation: combustionLimit,
  }),
  reviewed({
    id: 'ethane-combustion', titleZh: '乙烷完全燃烧',
    expression: '2 C₂H₆(g) + 7 O₂(g) → 4 CO₂(g) + 6 H₂O(l)',
    source: textbook('4.1', '例 4.1 后的乙烷与氧气配平示例 · 分数系数转化为最简整数', 'ethane-combustion'),
    modelKind: 'stoichiometry', topics: combustionTopics, condition: completeCombustion,
    phenomenon: '每 2 份物质的量的乙烷完全反应时，消耗 7 份氧气。',
    limitation: combustionLimit,
  }),
  reviewed({
    id: 'propane-combustion', titleZh: '丙烷完全燃烧',
    expression: 'C₃H₈(g) + 5 O₂(g) → 3 CO₂(g) + 4 H₂O(l)',
    source: textbook('4.3', '例 4.9 · 用丙烷燃烧计量求二氧化碳分子数', 'propane-combustion'),
    modelKind: 'stoichiometry', topics: combustionTopics, condition: completeCombustion,
    phenomenon: '每 1 份物质的量的丙烷完全反应，生成 3 份二氧化碳。',
    limitation: combustionLimit,
  }),
  reviewed({
    id: 'octane-combustion', titleZh: '正辛烷完全燃烧',
    expression: '2 C₈H₁₈(l) + 25 O₂(g) → 16 CO₂(g) + 18 H₂O(l)',
    source: textbook('4.3', '例 4.11 · 由辛烷质量计算完全燃烧的耗氧量', 'octane-combustion'),
    modelKind: 'stoichiometry', topics: combustionTopics, condition: completeCombustion,
    phenomenon: '可按 2∶25 的物质的量之比计算正辛烷完全燃烧所需的氧气。',
    limitation: combustionLimit,
  }),
  reviewed({
    id: 'zinc-carbonate-decomposition', titleZh: '碳酸锌热分解',
    expression: 'ZnCO₃(s) → ZnO(s) + CO₂(g)',
    source: textbook('4.2', '例 4.6(a) · 碳酸锌分解的配平式与氧化数分析', 'zinc-carbonate'),
    modelKind: 'stoichiometry', topics: ['matter', 'elements', 'reaction-basics'],
    condition: '在能够发生热分解的条件下，理想化为无水碳酸锌净转化。',
    phenomenon: '对应的固相变为氧化锌并放出二氧化碳，锌元素的氧化数仍为 +2。',
    limitation: '未计算分解温度或速率。成分不同的碱式碳酸锌需要另写反应。',
  }),
  reviewed({
    id: 'silicon-nitride-formation', titleZh: '硅与氮气生成氮化硅',
    expression: '3 Si(s) + 2 N₂(g) → Si₃N₄(s)',
    source: textbook('4.4', '例 4.12 · 氮化硅生成的限量反应物算例', 'silicon-nitride'),
    modelKind: 'stoichiometry', topics: ['matter', 'elements', 'redox'],
    condition: '在能够发生硅氮化的条件下，按硅和氮气的配平式计算限量。',
    phenomenon: '按 3∶2 消耗硅与氮气并生成氮化硅陶瓷材料。',
    limitation: '模型只展示计量，不表达工艺控制、晶相分布、转化速率或实际产率。',
  }),
  reviewed({
    id: 'magnesium-manganese-battery', titleZh: '镁锰干电池的总反应',
    expression: 'Mg(s) + 2 MnO₂(s) + H₂O(l) → Mn₂O₃(s) + Mg(OH)₂(s)',
    source: jiangsu2026(8, 3, '1789976711565330', '电池结构图和题面所给总反应'),
    modelKind: 'stoichiometry', topics: ['electrochemistry', 'redox', 'matter'],
    condition: '按题面镁锰干电池放电时给定的总式进行计量。',
    phenomenon: '镁失去电子，锰材料中的锰平均氧化数下降。',
    limitation: '总式记录电量和物种的化学计量关系，未计算电压、离子迁移或中间体。',
  }),
]
