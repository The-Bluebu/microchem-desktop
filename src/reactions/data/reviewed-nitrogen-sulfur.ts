import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

const openStax = 'https://openstax.org/books/chemistry-2e/pages/'
const nitrogen = '18-7-occurrence-preparation-and-properties-of-nitrogen'
const oxygen = '18-9-occurrence-preparation-and-compounds-of-oxygen'
const hydrogen = '18-5-occurrence-preparation-and-compounds-of-hydrogen'
const catalysis = '12-7-catalysis'
const acidTable = 'h-ionization-constants-of-weak-acids'

type NamedSpecies = readonly [id: string, nameZh: string, structureId?: string]
const species: Readonly<Record<string, NamedSpecies>> = {
  Li: ['lithium-metal', '锂'], 'Li₃N': ['lithium-nitride', '氮化锂'],
  'N₂': ['nitrogen', '氮气', 'mol-ijgrmhoshxdmsa-uhfffaoysa-n'], 'O₂': ['oxygen', '氧气', 'mol-mymofizgzyhomd-uhfffaoysa-n'],
  'O₃': ['ozone', '臭氧'], 'NH₃': ['ammonia', '氨', 'nh3'],
  NO: ['nitric-oxide', '一氧化氮'], 'NO₂': ['nitrogen-dioxide', '二氧化氮'],
  'N₂O₃': ['dinitrogen-trioxide', '三氧化二氮'], 'N₂O₅': ['dinitrogen-pentoxide', '五氧化二氮'],
  'HNO₂': ['nitrous-acid', '亚硝酸'], 'HNO₃': ['nitric-acid', '硝酸'], 'NO₃⁻': ['nitrate', '硝酸根'],
  'H₂O': ['water', '水', 'h2o'], 'H₃O⁺': ['hydronium', '水合氢离子'],
  Cu: ['copper-metal', '铜'], 'Cu²⁺': ['cupric', '铜(Ⅱ)离子'],
  'SO₂': ['sulfur-dioxide', '二氧化硫'], 'SO₃': ['sulfur-trioxide', '三氧化硫'], 'H₂SO₄': ['sulfuric-acid', '硫酸'],
  'HSO₃⁻': ['hydrogen-sulfite', '亚硫酸氢根'], 'SO₃²⁻': ['sulfite', '亚硫酸根'],
  'H₂S': ['hydrogen-sulfide', '硫化氢'], 'HS⁻': ['hydrogen-sulfide-ion', '硫氢根'], 'S²⁻': ['sulfide', '硫离子'],
  'NaHSO₃': ['sodium-bisulfite', '亚硫酸氢钠'], 'Na₂SO₃': ['sodium-sulfite', '亚硫酸钠'],
}

interface Entry {
  id: string
  title: string
  equation: string
  page: string
  locator: string
  conditions: string
  phenomenon: string
  limit: string
  topics: readonly string[]
  seed?: string
  advanced?: boolean
}

const redox = ['elements', 'redox'] as const
const industry = ['elements', 'redox', 'industrial-process'] as const
const acidBase = ['elements', 'ion-reactions', 'aqueous-equilibrium'] as const
const copperTopics = ['elements', 'redox', 'ion-reactions'] as const
const entries: readonly Entry[] = [
  { id: 'lithium-nitride', title: '锂与氮气形成氮化锂', equation: '6 Li(s) + N₂(g) → 2 Li₃N(s)',
    page: nitrogen, locator: 'Nitrogen Fixation 框之前的氮气性质段 · Li₃N 明确产物',
    conditions: '氮气接触新鲜金属锂的教科书情境。',
    phenomenon: '氮进入固体离子化合物，按计量得到氮化锂。',
    limit: '表示指定产物的净计量，空气中的氧和水会引入其他反应。', topics: redox },
  { id: 'thermal-nitric-oxide', title: '高温氮气与氧气形成一氧化氮', equation: 'N₂(g) + O₂(g) ⇌ 2 NO(g)',
    page: nitrogen, locator: 'Fig. 18.33 后的 NO 段 · 气体受热和闪电情境',
    conditions: '高温气相中的氮与氧，低温下动力学和组成均会改变。',
    phenomenon: '氮和氧发生净反应生成气态 NO，空气以外来源不纳入。',
    limit: '理想化的单一净反应。真实高温气相有多个基元步骤，也有后续 NO 氧化。', topics: industry, seed: 'v3-seed-c-20' },
  { id: 'oxidation-of-nitric-oxide', title: '一氧化氮被氧气氧化', equation: '2 NO(g) + O₂(g) → 2 NO₂(g)',
    page: nitrogen, locator: 'Fig. 18.36 前用于商业制 NO₂ 的 NO 与空气氧化说明',
    conditions: '气相中 NO 和氧同时存在，按生成 NO₂ 的支路计。',
    phenomenon: '氮的形式氧化数由 +2 到 +4。',
    limit: '不包含生成后的 NO₂ 二聚、光过程或传质。', topics: industry, seed: 'v3-seed-c-21' },
  { id: 'ostwald-ammonia-first-oxidation', title: '氨选择性氧化的净计量', equation: '4 NH₃(g) + 5 O₂(g) → 4 NO(g) + 6 H₂O(g)',
    page: oxygen, locator: 'Nonmetal Oxyacids and Their Salts · Ostwald process 的第一式',
    conditions: '工业化学中的气态氨选择性催化氧化，限定生成 NO 的支路。',
    phenomenon: '氮由氨中的 −3 氧化态转至 NO 中的 +2。',
    limit: '只讲该支路的原子守恒，不能由总式求选择性或实际产量。', topics: industry, seed: 'v3-seed-c-24' },
  { id: 'cold-no2-water-disproportionation', title: '二氧化氮与冷水形成两种含氮酸', equation: '2 NO₂(g) + H₂O(l) → HNO₂(aq) + HNO₃(aq)',
    page: nitrogen, locator: 'Fig. 18.38 后含氮氧化物水合段 · cold water 的 HNO₂／HNO₃ 支路',
    conditions: '按教材中冷水分支，记录两类酸的形式组成。',
    phenomenon: '氮从 +4 分配到 +3 和 +5。',
    limit: '用酸的分子形式做计量，未求实际酸解离、亚硝酸分解或传质。', topics: acidBase },
  { id: 'no2-water-formation-of-nitric-oxide', title: '二氧化氮与水的硝酸和一氧化氮支路', equation: '3 NO₂(g) + H₂O(l) → 2 HNO₃(aq) + NO(g)',
    page: oxygen, locator: 'Nonmetal Oxyacids and Their Salts · Ostwald process 中 NO₂ 与液态水生成 NO 的式子',
    conditions: '采用教材与含氮氧化物章节相符的较暖水相分支。',
    phenomenon: '一部分氮还原为 +2 的 NO，其余进入 +5 的酸。',
    limit: '总式不区分溶液中硝酸的离子分布，也不包含 NO 回流与后续氧化。', topics: industry, seed: 'v3-seed-c-23' },
  { id: 'copper-nitric-oxide-ionic', title: '铜与硝酸根的 NO 净离子支路',
    equation: '3 Cu(s) + 8 H₃O⁺(aq) + 2 NO₃⁻(aq) → 3 Cu²⁺(aq) + 2 NO(g) + 12 H₂O(l)',
    page: nitrogen, locator: 'Fig. 18.33 后的 NO 段 · Cu 与稀硝酸以 NO 为主要还原产物',
    conditions: '教材的稀硝酸情境，以 NO 为主要还原产物。',
    phenomenon: '铜失电子进入水相，硝酸根的氮形式氧化数由 +5 变为 +2。',
    limit: '只用净计量比较还原方向，无法由总式判断实际气体组成。', topics: copperTopics, seed: 'v3-seed-c-28' },
  { id: 'copper-nitrogen-dioxide-ionic', title: '铜与硝酸根的 NO₂ 净离子支路',
    equation: 'Cu(s) + 4 H₃O⁺(aq) + 2 NO₃⁻(aq) → Cu²⁺(aq) + 2 NO₂(g) + 6 H₂O(l)',
    page: nitrogen, locator: 'Fig. 18.36 · Cu(NO₃)₂ 水相与 NO₂ 的指定产物',
    conditions: '教材的含浓硝酸的形式支路，按 NO₂ 产物记账。',
    phenomenon: '铜失电子进入水相，硝酸根的氮形式氧化数由 +5 变为 +4。',
    limit: '总式并不等同于实际气体组成，NO₂ 后续二聚需要独立平衡。', topics: copperTopics, seed: 'v3-seed-c-29' },
  { id: 'dinitrogen-trioxide-association', title: '两种氮氧化物形成三氧化二氮', equation: 'NO(g) + NO₂(g) ⇌ N₂O₃(l)',
    page: nitrogen, locator: 'Fig. 18.35 前 · NO 和 NO₂ 的低温液相 N₂O₃ 与受热解离',
    conditions: '考虑低温凝聚液相和气相交换。',
    phenomenon: '两种气态氮氧化物形成带蓝色的液态 N₂O₃。',
    limit: '仅为所示液／气两相分配，液相稳定区与其他氮氧化物不能由方程式推出。', topics: ['elements', 'equilibrium'], advanced: true },
  { id: 'dinitrogen-trioxide-hydration', title: '三氧化二氮水合的亚硝酸总式', equation: 'N₂O₃(l) + H₂O(l) → 2 HNO₂(aq)',
    page: nitrogen, locator: 'Fig. 18.38 后的含氮酸酐段 · N₂O₃ 与水生成 HNO₂',
    conditions: 'N₂O₃ 的凝聚液相与水相反应的形式计量。',
    phenomenon: '氮的形式氧化数保持 +3，水合产生亚硝酸形式组成。',
    limit: '不包括亚硝酸的解离或继续转化，也不推定未指定的气相过程。', topics: acidBase, advanced: true },
  { id: 'dinitrogen-pentoxide-hydration', title: '五氧化二氮水合的硝酸总式', equation: 'N₂O₅(s) + H₂O(l) → 2 HNO₃(aq)',
    page: nitrogen, locator: 'Fig. 18.38 及下一段 · 固体 N₂O₅ 水合生成 HNO₃',
    conditions: '按可辨识的白色固相 N₂O₅ 与液态水记账。',
    phenomenon: '氮的形式氧化数保持 +5，水合产生硝酸形式组成。',
    limit: '不含竞争的氧化物转化和硝酸的离子分布。', topics: acidBase, advanced: true },
  { id: 'no-ozone-atmosphere', title: '大气反应中的一氧化氮与臭氧', equation: 'NO(g) + O₃(g) → NO₂(g) + O₂(g)',
    page: catalysis, locator: 'Homogeneous Catalysis · NO 催化臭氧耗损的三步示意中的第一个净步骤',
    conditions: '气相中 NO 与臭氧的单步计量。',
    phenomenon: 'NO 被氧化为 NO₂，同时形成 O₂。',
    limit: '这只是教材循环的一步，不能表示整条循环或空气中的实际臭氧浓度。', topics: ['elements', 'redox', 'kinetics'], advanced: true },
  { id: 'sulfur-dioxide-oxygen-equilibrium', title: '二氧化硫与三氧化硫的气相平衡', equation: '2 SO₂(g) + O₂(g) ⇌ 2 SO₃(g)',
    page: oxygen, locator: 'Fig. 18.47 之后、Fig. 18.48 之前 · SO₂ 与 O₂ 的气相放热氧化式及催化说明',
    conditions: '教材硫氧化物工业模型，气相含 SO₂、O₂ 和 SO₃。',
    phenomenon: '硫由 +4 到 +6，生成 SO₃ 的方向放热。',
    limit: '催化可改变化学平衡的达到速度。由净式不能得到真实装置的平衡常数、产量或速率。', topics: ['elements', 'equilibrium', 'industrial-process'], seed: 'v3-seed-c-10' },
  { id: 'sulfur-trioxide-hydration', title: '三氧化硫水合的形式总式', equation: 'SO₃(g) + H₂O(l) → H₂SO₄(aq)',
    page: oxygen, locator: 'Fig. 18.54 前的 Sulfuric acid 段 · 三氧化硫转成硫酸及逆向组成',
    conditions: '把水合作总计量，硫酸记为水相的形式组成。',
    phenomenon: '硫仍为 +6，改变的是水合与成酸形式。',
    limit: '不能把归总式当作工业吸收的实际步骤，实际物态与部分解离受介质影响。', topics: ['elements', 'industrial-process', 'ion-reactions'], seed: 'v3-seed-c-11' },
  { id: 'aqueous-sulfur-dioxide-apparent-acidity', title: '溶解二氧化硫的表观第一步电离',
    equation: 'SO₂(aq) + 2 H₂O(l) ⇌ H₃O⁺(aq) + HSO₃⁻(aq)',
    page: oxygen, locator: 'Sulfurous Acid 段 · SO₂ 水溶液、不可分离的无水亚硫酸及一级产物 HSO₃⁻',
    conditions: '将溶解态 SO₂ 和第一步酸碱分配合写，不另设一个纯 H₂SO₃ 物相。',
    phenomenon: '水相形成水合氢离子与亚硫酸氢根。',
    limit: '这是以 SO₂(aq) 记账的表观平衡，未把气液传递与其他硫(Ⅳ)形态计入。', topics: acidBase, seed: 'v3-seed-c-12' },
  { id: 'hydrogen-sulfite-ionization', title: '亚硫酸氢根的酸电离平衡', equation: 'HSO₃⁻(aq) + H₂O(l) ⇌ H₃O⁺(aq) + SO₃²⁻(aq)',
    page: acidTable, locator: 'Table H1 · sulfurous 项下的 HSO₃⁻ 行',
    conditions: '亚硫酸水溶液的第二级酸碱分配。',
    phenomenon: '亚硫酸氢根进一步转为亚硫酸根。',
    limit: '空气氧化会引入硫酸根，此式只表示硫(Ⅳ)内部的一步质子转移。', topics: acidBase, seed: 'v3-seed-c-13' },
  { id: 'hydrogen-sulfide-dissociation', title: '水相硫化氢的第一级电离', equation: 'H₂S(aq) + H₂O(l) ⇌ H₃O⁺(aq) + HS⁻(aq)',
    page: hydrogen, locator: 'Hydrogen sulfide 段 · 第一阶段 H₂S 生成 HS⁻ 的说明',
    conditions: '硫化氢的水相共轭平衡，仅表示第一级。',
    phenomenon: '部分溶解态 H₂S 转到带一负电荷的 HS⁻。',
    limit: '不描述气液分配、硫化物沉淀或水相氧化。', topics: acidBase, advanced: true },
  { id: 'hydrosulfide-ionization', title: '硫氢根的酸电离平衡', equation: 'HS⁻(aq) + H₂O(l) ⇌ H₃O⁺(aq) + S²⁻(aq)',
    page: acidTable, locator: 'Table H1 · hydrogen sulfide 项下的 HS⁻ 行',
    conditions: '硫化氢水相第二级电离，只核对指定化学物种。',
    phenomenon: '硫氢根和硫离子之间转移一个质子。',
    limit: '分析总硫不能直接当作游离 S²⁻，真实形态还取决于酸度、络合和氧化状态。', topics: acidBase, advanced: true },
  { id: 'sodium-bisulfite-net-decomposition', title: '亚硫酸氢钠固相转化的总式', equation: '2 NaHSO₃(s) → Na₂SO₃(s) + SO₂(g) + H₂O(l)',
    page: oxygen, locator: 'Sulfurous Acid 段末 · 两份 NaHSO₃ 转化及教材标注的 H₂O(l)',
    conditions: '按来源列出的固体净转化及冷凝水记账。',
    phenomenon: '部分硫留在亚硫酸钠固相，部分进入二氧化硫形式。',
    limit: '水以冷凝后的液相做守恒检查，不代表反应界面的蒸气状态或完整路径。', topics: ['elements', 'matter'], advanced: true },
]

function nameTerm(term: ReturnType<typeof parseEquation>['reactants'][number]): Term {
  const identity = species[term.formula]
  if (!identity) throw new Error('氮硫专题物种未登记：' + term.formula)
  const [speciesId, nameZh, structureId] = identity
  return { ...term, speciesId, nameZh, structureId }
}

export const reviewedNitrogenSulfur: ReactionRecord[] = entries.map((entry) => {
  const parsed = parseEquation(entry.equation)
  const source: EvidenceRef = {
    id: 'openstax-chem2e-' + entry.id, title: 'OpenStax Chemistry 2e',
    url: openStax + entry.page, locator: entry.locator, kind: 'textbook',
  }
  return {
    id: 'rx-reviewed-' + entry.id, revision: 1, titleZh: entry.title, aliases: [entry.equation],
    reactants: parsed.reactants.map(nameTerm), products: parsed.products.map(nameTerm), reversible: parsed.reversible,
    conditions: [entry.conditions], phenomenon: entry.phenomenon, limitations: [entry.limit], sources: [source], topics: entry.topics,
    modelKind: parsed.reversible ? 'equilibrium' : 'stoichiometry',
    scope: entry.advanced ? 'advanced_reference' : 'classroom_core', reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})

export const supersededNitrogenSulfurSeeds = new Set(entries.flatMap(({ seed }) => seed ? [seed] : []))
