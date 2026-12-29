import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

const openStax = 'https://openstax.org/books/chemistry-2e/pages/'

function chapter(section: string, slug: string, anchor: string, locator: string): EvidenceRef {
  return {
    id: 'openstax-chem2e-' + section + '-' + anchor,
    title: 'OpenStax Chemistry 2e §' + section,
    url: openStax + section.replace('.', '-') + '-' + slug + '#' + anchor,
    locator,
    kind: 'textbook',
  }
}

type Species = Pick<Term, 'speciesId' | 'nameZh' | 'structureId' | 'displayFormula'>

const species: Readonly<Record<string, Species>> = {
  'NH₄⁺': { speciesId: 'ammonium', nameZh: '铵根' },
  'OH⁻': { speciesId: 'hydroxide', nameZh: '氢氧根' },
  'NH₃': { speciesId: 'ammonia', nameZh: '氨', structureId: 'nh3' },
  'H₂O': { speciesId: 'water', nameZh: '水', structureId: 'h2o' },
  'C₂H₄O₂': { speciesId: 'acetic-acid', nameZh: '乙酸', displayFormula: 'CH₃COOH', structureId: 'mol-qtbsbxvteameqo-uhfffaoysa-n' },
  'C₂H₃O₂⁻': { speciesId: 'acetate', nameZh: '乙酸根', displayFormula: 'CH₃COO⁻' },
  'CO₃²⁻': { speciesId: 'carbonate', nameZh: '碳酸根' },
  'H⁺': { speciesId: 'proton', nameZh: '氢离子' },
  'HCO₃⁻': { speciesId: 'bicarbonate', nameZh: '碳酸氢根' },
  NaCl: { speciesId: 'sodium-chloride', nameZh: '氯化钠' },
  'Na⁺': { speciesId: 'sodium-ion', nameZh: '钠离子' },
  'Cl⁻': { speciesId: 'chloride', nameZh: '氯离子' },
  Na: { speciesId: 'sodium-metal', nameZh: '钠' },
  NaOH: { speciesId: 'sodium-hydroxide', nameZh: '氢氧化钠' },
  'H₂': { speciesId: 'hydrogen', nameZh: '氢气' },
  'CO₂': { speciesId: 'carbon-dioxide', nameZh: '二氧化碳', structureId: 'co2' },
  'Na₂CO₃': { speciesId: 'sodium-carbonate', nameZh: '碳酸钠' },
  Zn: { speciesId: 'zinc-metal', nameZh: '锌' },
  'Zn²⁺': { speciesId: 'zinc-ion', nameZh: '锌离子' },
  Fe: { speciesId: 'iron-metal', nameZh: '铁' },
  'O₂': { speciesId: 'oxygen', nameZh: '氧气', structureId: 'mol-mymofizgzyhomd-uhfffaoysa-n' },
  'Fe₃O₄': { speciesId: 'magnetite', nameZh: '四氧化三铁' },
  Cu: { speciesId: 'copper-metal', nameZh: '铜' },
  CuO: { speciesId: 'copper-ii-oxide', nameZh: '氧化铜(Ⅱ)' },
  CaO: { speciesId: 'calcium-oxide', nameZh: '氧化钙' },
  'SiO₂': { speciesId: 'silicon-dioxide', nameZh: '二氧化硅' },
  'CaSiO₃': { speciesId: 'calcium-silicate', nameZh: '硅酸钙' },
  AgCl: { speciesId: 'silver-chloride', nameZh: '氯化银' },
  '[Ag(NH₃)₂]⁺': { speciesId: 'diamminesilver-i', nameZh: '二氨合银(Ⅰ)离子' },
  C: { speciesId: 'carbon', nameZh: '碳' },
  CO: { speciesId: 'carbon-monoxide', nameZh: '一氧化碳' },
  'C₆H₁₂O₆': { speciesId: 'glucose', nameZh: '葡萄糖' },
  'C₂H₆O': { speciesId: 'ethanol', nameZh: '乙醇', displayFormula: 'CH₃CH₂OH', structureId: 'mol-lfqscwfljhtthz-uhfffaoysa-n' },
}

interface Row {
  candidateId: string
  id: string
  title: string
  expression: string
  sources: readonly EvidenceRef[]
  condition: string
  boundary: string
  topics: readonly string[]
  scope?: ReactionRecord['scope']
}

const transitionOxides = chapter('19.1', 'occurrence-preparation-and-properties-of-transition-metals-and-their-compounds',
  'fs-idm266677536', 'Oxides 小节列出金属在空气中加热所得的 Fe₃O₄ 与 CuO。由明确的原料和产物配平净式。')

const rows: readonly Row[] = [
  {
    candidateId: 'v3-seed-a-11', id: 'ammonium-hydroxide-neutralization', title: '氢氧根夺取铵根的质子',
    expression: 'NH₄⁺(aq) + OH⁻(aq) ⇌ NH₃(aq) + H₂O(l)',
    sources: [chapter('13.2', 'equilibrium-constants', 'fs-idp38922960', 'Homogeneous Equilibria 第一组示例的第 4 式，反向写出氨的水相电离。')],
    condition: '水相铵根与氢氧根的酸碱平衡。生成物按溶解氨记账。', boundary: '仅示质子转移。氨的逸出和气液分配需要独立边界。',
    topics: ['ion-reactions', 'aqueous-equilibrium'],
  },
  {
    candidateId: 'v3-seed-a-12', id: 'acetic-acid-hydroxide-titration', title: '氢氧根中和乙酸',
    expression: 'C₂H₄O₂(aq) + OH⁻(aq) → C₂H₃O₂⁻(aq) + H₂O(l)',
    sources: [chapter('14.7', 'acid-base-titrations', 'fs-idp77362464', '弱酸与强碱滴定计算示例中的乙酸–氢氧根净式，相态按水相滴定情境补足。')],
    condition: '弱酸与强碱在水相中的滴定计量。', boundary: '乙酸根在计量点附近的水解及 pH 需要另外计算。',
    topics: ['ion-reactions', 'titration'],
  },
  {
    candidateId: 'v3-seed-a-13', id: 'carbonate-bicarbonate-protonation', title: '碳酸根质子化为碳酸氢根',
    expression: 'CO₃²⁻(aq) + H⁺(aq) ⇌ HCO₃⁻(aq)',
    sources: [chapter('14.5', 'polyprotic-acids', 'fs-idm146392784', '碳酸体系第二级电离式。反写并以水相 H⁺ 简写 H₃O⁺ 与溶剂水的净平衡。')],
    condition: '水相碳酸根与碳酸氢根的单质子转移。', boundary: '此式只含所示的相邻物种，继续酸化及 CO₂ 逸出需另计。',
    topics: ['ion-reactions', 'aqueous-equilibrium'],
  },
  {
    candidateId: 'v3-seed-a-34', id: 'halite-sodium-chloride-dissolution', title: '岩盐型氯化钠在水中解离',
    expression: 'NaCl(s) ⇌ Na⁺(aq) + Cl⁻(aq)',
    sources: [{
      id: 'usgs-phreeqc3-halite', title: 'USGS PHREEQC 3 · phreeqc.dat',
      url: 'https://github.com/usgs-coupled/phreeqc3/blob/5c2475cadd37ec1e1b7124a86bc33366597b9b6e/database/phreeqc.dat#L1200-L1202',
      locator: 'PHASES · Halite，数据库式 NaCl = Cl− + Na+。', kind: 'data',
    }],
    condition: '指定固相为岩盐型氯化钠。水相溶解或析晶方向取决于饱和状态。',
    boundary: '此式给出固相与水相的计量关系。浓盐水的活度、饱和量与速率需分别建模。',
    topics: ['matter', 'aqueous-equilibrium', 'crystal'],
  },
  {
    candidateId: 'v3-seed-b-03', id: 'sodium-water-net-balance', title: '金属钠与水的净计量',
    expression: '2 Na(s) + 2 H₂O(l) → 2 NaOH(aq) + H₂(g)',
    sources: [chapter('4.1', 'writing-and-balancing-chemical-equations', 'fs-idp55940384', '相态符号说明中的金属钠与水分子式。')],
    condition: '按原文所示相态列出净计量。', boundary: '课堂记录仅用于读式与守恒。实际放热、速率与反应安全需要独立评估。',
    topics: ['elements', 'redox', 'reaction-basics'],
  },
  {
    candidateId: 'v3-seed-b-09', id: 'carbon-dioxide-hydroxide-to-carbonate', title: '氢氧化钠与溶解二氧化碳生成碳酸钠',
    expression: 'CO₂(aq) + 2 NaOH(aq) → Na₂CO₃(aq) + H₂O(l)',
    sources: [chapter('4.1', 'writing-and-balancing-chemical-equations', 'fs-idp54247424', 'Molecular and Ionic Equations 示例中的配平分子式及后续净离子式。')],
    condition: '水相以生成碳酸钠的计量情形为例。', boundary: '二氧化碳继续加入或碱量变化时需另计碳酸氢根和气液分配。',
    topics: ['ion-reactions', 'aqueous-equilibrium'],
  },
  {
    candidateId: 'v3-seed-b-15', id: 'zinc-hydrochloric-acid-net', title: '锌与盐酸的净离子式',
    expression: 'Zn(s) + 2 H⁺(aq) → Zn²⁺(aq) + H₂(g)',
    sources: [chapter('4.2', 'classifying-chemical-reactions', 'fs-idp4619296', 'Single-displacement 小节的锌–盐酸分子式，按完整离子式消去氯离子。')],
    condition: '来源示例为盐酸水相。氯离子作为旁观离子。', boundary: '不能把同一净式套用于会改变还原产物的氧化性介质。',
    topics: ['elements', 'redox', 'ion-reactions'],
  },
  {
    candidateId: 'v3-seed-b-23', id: 'iron-oxidation-magnetite', title: '铁氧化至四氧化三铁的指定支路',
    expression: '3 Fe(s) + 2 O₂(g) → Fe₃O₄(s)', sources: [transitionOxides],
    condition: '空气氧化中指定四氧化三铁固相产物。', boundary: '实际氧化层可含多种铁氧化物，比例依温度及氧分压而变。',
    topics: ['elements', 'redox'],
  },
  {
    candidateId: 'v3-seed-b-35', id: 'copper-oxidation-copper-ii-oxide', title: '铜氧化至氧化铜(Ⅱ)的指定支路',
    expression: '2 Cu(s) + O₂(g) → 2 CuO(s)', sources: [transitionOxides],
    condition: '空气氧化中指定二价氧化铜固相产物。', boundary: '氧化亚铜及多层氧化膜可在其他情境出现，本净式只描述所选支路。',
    topics: ['elements', 'redox'],
  },
  {
    candidateId: 'v3-seed-c-33', id: 'calcium-oxide-silica-slag-balance', title: '氧化钙与二氧化硅形成硅酸钙炉渣的净计量',
    expression: 'CaO(s) + SiO₂(s) → CaSiO₃(l)',
    sources: [chapter('19.1', 'occurrence-preparation-and-properties-of-transition-metals-and-their-compounds',
      'fs-idm232228400', 'Metallurgy of Iron 小节以液相 CaSiO₃ 表示炉渣成分的净式。')],
    condition: '高炉炼铁课例按教材式保留液相炉渣标记。', boundary: '工业熔渣包含多种氧化物，净式不单独确定实际配比、熔点或黏度。',
    topics: ['elements', 'industrial-process'], scope: 'jiangsu_context',
  },
  {
    candidateId: 'v3-seed-d-23', id: 'silver-chloride-ammonia-coupled-dissolution', title: '氯化银溶解与氨配位的耦合平衡',
    expression: 'AgCl(s) + 2 NH₃(aq) ⇌ [Ag(NH₃)₂]⁺(aq) + Cl⁻(aq)',
    sources: [
      chapter('15.2', 'lewis-acids-and-bases', 'fs-idm70908128', 'Dissolution by Complex Ion Formation 示例中的氯化银固相溶解。'),
      chapter('15.2', 'lewis-acids-and-bases', 'fs-idm30882864', '同一示例中二氨合银平衡。两式相加时消去中间的游离 Ag⁺。'),
    ],
    condition: '水相中同时考虑 AgCl 固相溶解与氨配体结合。', boundary: '其他配合物及氨的质子化可影响范围。保持固相共存与无固相时的定量条件各自核验。',
    topics: ['precipitation', 'aqueous-equilibrium'],
  },
  {
    candidateId: 'v3-seed-d-30', id: 'carbon-dioxide-coke-carbon-monoxide', title: '高炉中二氧化碳与碳的气固净反应',
    expression: 'CO₂(g) + C(s) → 2 CO(g)',
    sources: [chapter('19.1', 'occurrence-preparation-and-properties-of-transition-metals-and-their-compounds',
      'fs-idm159728576', 'Metallurgy of Iron 小节中高炉内二氧化碳与焦炭的净式。')],
    condition: '展示来源所示的高温气固反应方向。', boundary: '源式用于工业情境读图。实际平衡组成、焦炭活性与气流分布需另计。',
    topics: ['equilibrium', 'industrial-process', 'redox'], scope: 'jiangsu_context',
  },
  {
    candidateId: 'v3-seed-f-36', id: 'glucose-ethanol-fermentation-balance', title: '葡萄糖发酵生成乙醇和二氧化碳的净计量',
    expression: 'C₆H₁₂O₆(aq) → 2 C₂H₆O(aq) + 2 CO₂(g)',
    sources: [chapter('20.2', 'alcohols-and-ethers', 'fs-idm70402400', 'Alcohols 小节的葡萄糖发酵方程图，图示酵母及两个产物的相态。')],
    condition: '酵母发酵水相中指定的净途径。', boundary: '只列净计量，细胞代谢路径、其他产物、转化速率和实际收率需分别核验。',
    topics: ['organic', 'organic-reactions', 'reaction-basics'],
  },
]

function identify(term: ReturnType<typeof parseEquation>['reactants'][number]): Term {
  const label = species[term.formula]
  if (!label || !term.phase) throw new Error('来源核验附录式缺少物种身份或相态 ' + term.formula)
  return { ...term, ...label }
}

export const reviewedVerifiedAnnexCandidates: ReactionRecord[] = rows.map((row) => {
  const parsed = parseEquation(row.expression)
  return {
    id: 'rx-reviewed-' + row.id,
    revision: 1,
    titleZh: row.title,
    reactants: parsed.reactants.map(identify),
    products: parsed.products.map(identify),
    reversible: parsed.reversible,
    modelKind: parsed.reversible ? 'equilibrium' : 'stoichiometry',
    scope: row.scope ?? 'classroom_core',
    topics: row.topics,
    conditions: [row.condition],
    limitations: [row.boundary],
    sources: row.sources,
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})

export const supersededVerifiedAnnexCandidateIds = new Set(rows.map(({ candidateId }) => candidateId))
export const verifiedAnnexCandidateLinks = new Map(rows.map(({ candidateId, id }) => [candidateId, 'rx-reviewed-' + id]))
