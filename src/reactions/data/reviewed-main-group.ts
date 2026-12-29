import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

const sources = {
  metals: ['18.2', '18-2-occurrence-and-preparation-of-the-representative-metals'],
  metalloids: ['18.3', '18-3-structure-and-general-properties-of-the-metalloids'],
  carbonates: ['18.6', '18-6-occurrence-preparation-and-properties-of-carbonates'],
  phosphorus: ['18.8', '18-8-occurrence-preparation-and-properties-of-phosphorus'],
  oxygen: ['18.9', '18-9-occurrence-preparation-and-compounds-of-oxygen'],
} as const

type NamedSpecies = readonly [id: string, nameZh: string, structureId?: string]
const species: Readonly<Record<string, NamedSpecies>> = {
  Na: ['sodium-metal', '钠'], 'Na₂O': ['sodium-oxide', '氧化钠'], 'Na₂O₂': ['sodium-peroxide', '过氧化钠'],
  'Na₂CO₃': ['sodium-carbonate', '碳酸钠'], 'Na₃(CO₃)(HCO₃)·2H₂O': ['trona', '天然碱（三钠碳酸氢碳酸盐二水合物）'],
  K: ['potassium-metal', '钾'], 'K₂O₂': ['potassium-peroxide', '过氧化钾'], 'KO₂': ['potassium-superoxide', '超氧化钾'],
  'Li₂O': ['lithium-oxide', '氧化锂'], LiOH: ['lithium-hydroxide', '氢氧化锂'],
  Ca: ['calcium-metal', '钙'], 'Ca²⁺': ['calcium-ion', '钙离子'], CaO: ['calcium-oxide', '氧化钙'],
  'Ca(OH)₂': ['calcium-hydroxide', '氢氧化钙'], 'CaCO₃': ['calcium-carbonate', '碳酸钙'],
  'Mg(OH)₂': ['magnesium-hydroxide', '氢氧化镁'], 'Mg²⁺': ['magnesium-ion', '镁离子'],
  'MgCl₂': ['magnesium-chloride', '氯化镁'], Mg: ['magnesium-metal', '镁'], 'Cl₂': ['chlorine', '氯气'],
  'AlO(OH)': ['boehmite', '羟基氧化铝'], '[Al(OH)₄]⁻': ['tetrahydroxoaluminate', '四羟基合铝酸根'],
  'Al(OH)₃': ['aluminium-hydroxide', '氢氧化铝'], 'Al₂O₃': ['aluminium-oxide', '氧化铝'],
  Si: ['silicon', '硅'], 'SiO₂': ['silicon-dioxide', '二氧化硅'],
  'B₂O₃': ['boron-trioxide', '三氧化二硼'], 'B(OH)₃': ['boric-acid', '硼酸'], '[B(OH)₄]⁻': ['tetrahydroxyborate', '四羟基合硼酸根'],
  'P₄O₆': ['tetraphosphorus-hexaoxide', '三氧化二磷（P₄O₆）'], 'P₄O₁₀': ['tetraphosphorus-decaoxide', '五氧化二磷（P₄O₁₀）'],
  'H₃PO₃': ['phosphorous-acid', '亚磷酸'], 'H₃PO₄': ['phosphoric-acid', '磷酸'],
  ZnO: ['zinc-oxide', '氧化锌'], Zn: ['zinc-metal', '锌'], C: ['carbon', '碳'], CO: ['carbon-monoxide', '一氧化碳'],
  'O₂': ['oxygen', '氧气', 'mol-mymofizgzyhomd-uhfffaoysa-n'], 'H₂': ['hydrogen', '氢气'],
  'CO₂': ['carbon-dioxide', '二氧化碳', 'co2'], 'H₂O': ['water', '水', 'h2o'],
  'H₃O⁺': ['hydronium', '水合氢离子'], 'OH⁻': ['hydroxide', '氢氧根'], 'HCO₃⁻': ['hydrogen-carbonate', '碳酸氢根'],
  'HC₄H₄O₆⁻': ['hydrogen-tartrate', '酒石酸氢根'], 'C₄H₄O₆²⁻': ['tartrate', '酒石酸根'],
}

interface Entry {
  id: string
  title: string
  equation: string
  source: keyof typeof sources
  locator: string
  condition: string
  phenomenon: string
  boundary: string
  topics: readonly string[]
  advanced?: boolean
  kind?: ReactionRecord['modelKind']
  variant?: { seed: string; expression: string; kind: 'net-ionic' | 'molecular' }
}

const inorganicRedox = ['elements', 'redox'] as const
const industrial = ['elements', 'industrial-process'] as const
const aqueous = ['elements', 'ion-reactions', 'aqueous-equilibrium'] as const
const entries: readonly Entry[] = [
  { id: 'sodium-peroxide-formation', title: '钠氧化形成过氧化钠的支路', equation: '2 Na(s) + O₂(g) → Na₂O₂(s)',
    source: 'oxygen', locator: 'Peroxides and Superoxides · 该小节第一式为 Na₂O₂',
    condition: '按教材中分开记录氧化产物、指定固相为过氧化钠的情境。',
    phenomenon: '产物含过氧根，氧的形式氧化数为 −1。', boundary: '净式只追踪选定固相，不能用来预测空气中氧化物和氮化物的混合比例。',
    topics: inorganicRedox, variant: { seed: 'v3-seed-b-02', expression: '2 Na + O₂ → Na₂O₂', kind: 'molecular' } },
  { id: 'potassium-peroxide-formation', title: '钾生成过氧化钾的分支', equation: '2 K(s) + O₂(g) → K₂O₂(s)',
    source: 'oxygen', locator: 'Peroxides and Superoxides · carefully controlled amount 后的 K₂O₂ 式',
    condition: '教材选定的固体为过氧化钾。', phenomenon: '一份分子氧对应两份钾，氧的平均形式氧化数为 −1。',
    boundary: '教科书对照净式。实际固相不能仅凭原子配比鉴定。', topics: inorganicRedox, advanced: true },
  { id: 'potassium-superoxide-formation', title: '钾生成超氧化钾的分支', equation: 'K(s) + O₂(g) → KO₂(s)',
    source: 'oxygen', locator: 'Peroxides and Superoxides · excess of oxygen 后的 KO₂ 式',
    condition: '教材的氧相对过量概念，指定固相为超氧化钾。', phenomenon: '超氧根的两个氧合计 −1，平均形式氧化数为 −½。',
    boundary: '超氧根的总电荷为整数，平均氧化数不表示游离的半电荷氧。', topics: inorganicRedox, advanced: true },
  { id: 'lithium-oxide-hydration', title: '氧化锂与水形成碱性水相', equation: 'Li₂O(s) + H₂O(l) → 2 LiOH(aq)',
    source: 'oxygen', locator: 'Hydroxides · soluble oxides 与水得氢氧化物的 Li₂O 式',
    condition: '碱金属氧化物与水的酸碱转化，用 LiOH 表示形式组成。', phenomenon: '氧化锂每式量相当于形成两份氢氧化锂。',
    boundary: '用化学式记账。水相中主要是 Li⁺ 和 OH⁻，未给出活度或水解热。', topics: aqueous },
  { id: 'calcium-oxide-solid-hydration', title: '氧化钙水合形成固体氢氧化钙', equation: 'CaO(s) + H₂O(l) → Ca(OH)₂(s)',
    source: 'oxygen', locator: 'Oxides · 石灰石分解式之后，标明 Ca(OH)₂(s) 的水合式',
    condition: '按石灰水合的化学计量，产物作为固相氢氧化钙记录。', phenomenon: '每份 CaO 的钙保留在固体产物中。',
    boundary: '当存在过量水时，另有一定量产物进入水相。本式未给出溶解量。',
    topics: industrial, variant: { seed: 'v3-seed-a-07', expression: 'CaO + H₂O → Ca(OH)₂', kind: 'molecular' } },
  { id: 'calcium-water-oxidation', title: '钙与水的金属氧化支路', equation: 'Ca(s) + 2 H₂O(l) → Ca(OH)₂(aq) + H₂(g)',
    source: 'oxygen', locator: 'Hydroxides · 两条金属与水的示例中的 Ca 式',
    condition: '教材中的金属钙和水，氢氧化钙按可溶的那部分以形式组成表示。', phenomenon: '金属钙由 0 价转为 +2，水经还原形成气态氢。',
    boundary: '未求氢氧化钙的溶解上限、固体残量、实际速率或气体传质。', topics: inorganicRedox },
  { id: 'sodium-oxide-carbon-dioxide', title: '氧化钠与二氧化碳形成碳酸钠', equation: 'Na₂O(s) + CO₂(g) → Na₂CO₃(s)',
    source: 'carbonates', locator: '开头关于碳酸盐形成的两条示例，第一式为 Na₂O 与 CO₂',
    condition: '按固态碱性氧化物与气态酸性氧化物的净式。', phenomenon: '碳由 CO₂ 转到固体中的碳酸根，碳的形式氧化数不变。',
    boundary: '只记固气两相净变化，水参与时须用其他水相平衡。', topics: aqueous },
  { id: 'trona-to-sodium-carbonate', title: '天然碱转化为无水碳酸钠', equation: '2 Na₃(CO₃)(HCO₃)·2H₂O(s) → 3 Na₂CO₃(s) + 5 H₂O(l) + CO₂(g)',
    source: 'carbonates', locator: '介绍矿物 trona 的段落及后面的净式',
    condition: '教材工业净衡算，水按冷凝后液相记录。', phenomenon: '两份二水合天然碱形成三份无水碳酸钠，并分出水和 CO₂。',
    boundary: '液态水表示末端冷凝记账。受热固料中的物相、矿物杂质和转化率须另行核对。', topics: industrial, advanced: true },
  { id: 'hydrogen-tartrate-bicarbonate', title: '酒石酸氢根与碳酸氢根的发泡计量',
    equation: 'HC₄H₄O₆⁻(aq) + HCO₃⁻(aq) → C₄H₄O₆²⁻(aq) + CO₂(g) + H₂O(l)',
    source: 'carbonates', locator: '结尾 baking powder 段及酒石酸氢根的离子方程式',
    condition: '配方含可溶的酒石酸氢盐与碳酸氢盐，形成水相后发生反应。', phenomenon: '质子转移后，碳酸体系中的一部分碳可作为 CO₂ 逸出。',
    boundary: '净式只追踪气体来源，不预测气泡尺寸、面糊体积或反应速率。', topics: aqueous },
  { id: 'hydroxide-carbon-dioxide-bicarbonate', title: '二氧化碳与氢氧根形成碳酸氢根', equation: 'CO₂(aq) + OH⁻(aq) → HCO₃⁻(aq)',
    source: 'carbonates', locator: '有关碱金属碳酸氢盐形成的段落 · OH⁻ 与 CO₂ 的净离子式',
    condition: '水相中溶解 CO₂ 与 OH⁻ 接触，所选终点产物为碳酸氢根。', phenomenon: '一份溶解 CO₂ 对应消耗一份 OH⁻。',
    boundary: 'OH⁻ 相对充足时碳酸根所占比例可提高。本式不直接给出 pH 或最终物种分布。',
    topics: aqueous, variant: { seed: 'v3-seed-b-10', expression: 'NaOH(aq) + CO₂(aq) → NaHCO₃(aq)', kind: 'molecular' } },
  { id: 'calcium-carbonate-carbon-dioxide-water', title: '含二氧化碳的水使碳酸钙溶解',
    equation: 'CaCO₃(s) + CO₂(aq) + H₂O(l) ⇌ Ca²⁺(aq) + 2 HCO₃⁻(aq)',
    source: 'carbonates', locator: '讨论 limestone 洞穴与陷穴的段落及碳酸钙和溶解 CO₂ 反应式',
    condition: '含溶解 CO₂ 的水相与碳酸钙固相交换碳酸族组分。', phenomenon: '每份固相碳酸钙转出一份水相钙，并与溶解 CO₂ 合计形成两份碳酸氢根。',
    boundary: '水相的碳酸氢钙为形式组成。气体与外界交换以及沉淀重新形成的范围由条件决定。',
    topics: aqueous, variant: { seed: 'v3-seed-b-12', expression: 'CaCO₃(s) + CO₂(aq) + H₂O(l) ⇌ Ca(HCO₃)₂(aq)', kind: 'molecular' } },
  { id: 'magnesium-hydroxide-acid-neutralization', title: '氢氧化镁在酸性水相中的中和',
    equation: 'Mg(OH)₂(s) + 2 H₃O⁺(aq) → Mg²⁺(aq) + 4 H₂O(l)',
    source: 'metals', locator: 'Electrolysis · The Preparation of Magnesium，Mg(OH)₂ 与盐酸的总式去除 Cl⁻ 旁观项后转写为 H₃O⁺',
    condition: '含固相氢氧化镁的酸性水相，按局部中和并溶解的方向记账。', phenomenon: '每份氢氧化镁可中和两份水合氢离子，镁转入水相。',
    boundary: '未给出过量固体时的平衡 pH、悬浮颗粒或速率。', topics: aqueous },
  { id: 'boehmite-basic-aluminate', title: '羟基氧化铝转为四羟基合铝酸根', equation: 'AlO(OH)(s) + OH⁻(aq) + H₂O(l) → [Al(OH)₄]⁻(aq)',
    source: 'metals', locator: 'Electrolysis · The Preparation of Aluminum，铝土矿形式组分 AlO(OH) 的碱溶式，去除 Na⁺ 旁观项',
    condition: '铝土矿净化概念模型，用 AlO(OH) 表示固体的含铝组分。', phenomenon: '铝以 +3 价从独立固相转到四羟基合铝酸根。',
    boundary: '铝土矿并非纯 AlO(OH)。晶型、含水组分和杂质行为未由此净式决定。', topics: industrial, advanced: true },
  { id: 'aluminium-hydroxide-dehydration', title: '氢氧化铝净脱水形成氧化铝', equation: '2 Al(OH)₃(s) → Al₂O₃(s) + 3 H₂O(g)',
    source: 'metals', locator: 'Electrolysis · The Preparation of Aluminum，Hall–Héroult 图 18.11 前的氢氧化铝加热成氧化铝段',
    condition: '含铝固相加热的净计量，逸出水记为气态。', phenomenon: '铝保留于固相，氢按总账进入水。',
    boundary: '热处理可经中间水合物和不同氧化铝晶型，总式未声明单步过程。', topics: industrial },
  { id: 'magnesium-molten-chloride-net', title: '熔融氯化镁电解的净计量', equation: 'MgCl₂(l) → Mg(l) + Cl₂(g)',
    source: 'metals', locator: 'Electrolysis · The Preparation of Magnesium，熔融 MgCl₂ 的总式',
    condition: '教材的熔盐电解概念，镁在对应阶段记作液态。', phenomenon: '阴极的 Mg²⁺ 发生还原，氯离子在阳极被氧化。',
    boundary: '熔盐电解与水溶液电解分开。此式仅用于虚拟电子与物料配平。', topics: ['elements', 'electrochemistry', 'industrial-process'],
    kind: 'electrochemical', advanced: true },
  { id: 'silicon-surface-oxidation', title: '硅表面形成二氧化硅钝化层', equation: 'Si(s) + O₂(g) → SiO₂(s)',
    source: 'metalloids', locator: 'Occurrence, Preparation, and Compounds of Boron and Silicon · silicon passivation 段的 SiO₂ 薄膜说明',
    condition: '在有氧气的环境里用 SiO₂ 表示氧化层主要成分。', phenomenon: '硅的形式氧化数由 0 转为 +4，生成薄层可限制进一步氧化。',
    boundary: '这是表面氧化的净结果。薄膜的确切厚度、亚氧化物及实际生长速率另行取证。',
    topics: inorganicRedox, variant: { seed: 'v3-seed-c-31', expression: 'Si + O₂ → SiO₂', kind: 'molecular' } },
  { id: 'boron-trioxide-hydration', title: '三氧化二硼水合形成硼酸', equation: 'B₂O₃(s) + 3 H₂O(l) → 2 B(OH)₃(aq)',
    source: 'metalloids', locator: 'Boron and Silicon Oxides and Derivatives · 图 18.15 前，boric oxide 与水形成 B(OH)₃ 段',
    condition: '按三氧化二硼水合后进入稀水相的净式。', phenomenon: '硼保持 +3 价，硼氧连接转写为 B(OH)₃。',
    boundary: '未细分聚硼酸盐、络合物或固液分配。', topics: aqueous },
  { id: 'boric-acid-hydroxide-adduct', title: '硼酸接受氢氧根形成四羟基合硼酸根', equation: 'B(OH)₃(aq) + OH⁻(aq) ⇌ [B(OH)₄]⁻(aq)',
    source: 'metalloids', locator: 'Boron and Silicon Oxides and Derivatives · 图 18.16 前，硼酸接受 OH⁻ 的 Lewis 酸解释',
    condition: '稀水溶液中比较两种单核硼形态。', phenomenon: '硼接受 OH⁻ 提供的电子对，三配位转为四配位。',
    boundary: '本式限于一项单核配位平衡。聚合硼酸盐须另行建模。', topics: aqueous },
  { id: 'phosphorus-iii-oxide-hydration', title: '三氧化二磷水合形成亚磷酸', equation: 'P₄O₆(s) + 6 H₂O(l) → 4 H₃PO₃(aq)',
    source: 'phosphorus', locator: 'Phosphorus Oxygen Compounds · 图 18.40 前的 P₄O₆ 溶于水得亚磷酸',
    condition: '按照教材的低价磷氧化物水合概念。', phenomenon: '磷在给定氧化物及亚磷酸中均为 +3，净变化不涉及氧化。',
    boundary: '亚磷酸分子组成与逐级电离分开记账。模型未给出过程速率。', topics: aqueous, advanced: true },
  { id: 'phosphorus-v-oxide-hydration', title: '五氧化二磷水合形成磷酸', equation: 'P₄O₁₀(s) + 6 H₂O(l) → 4 H₃PO₄(aq)',
    source: 'phosphorus', locator: 'Phosphorus Oxygen Compounds · 图 18.40 后 P₄O₁₀ 与水的总式',
    condition: '采用水充分的教材总式，产物写成正磷酸的形式分子。', phenomenon: '磷保持 +5 价，净转化形成正磷酸。',
    boundary: '未描述水不足时的多聚磷酸及水相逐级解离。', topics: aqueous },
  { id: 'zinc-oxide-carbon-reduction', title: '碳还原氧化锌的净计量', equation: 'ZnO(s) + C(s) → Zn(g) + CO(g)',
    source: 'metals', locator: 'Chemical Reduction · The Preparation of Zinc，氧化锌和碳生成 Zn(g) 与 CO(g) 的式子',
    condition: '教材高温还原阶段，锌在该阶段记作气态。', phenomenon: '锌由 +2 还原为 0，碳转入形式氧化数为 +2 的 CO。',
    boundary: '还原过程、锌冷凝和烟气处理是不同阶段，总式仅用于配平。', topics: industrial, advanced: true },
]

export const supersededMainGroupSeeds = new Set(entries.flatMap(({ variant }) => variant ? [variant.seed] : []))

export const reviewedMainGroup: ReactionRecord[] = entries.map((entry) => {
  const { reactants, products, reversible } = parseEquation(entry.equation)
  const identify = (term: typeof reactants[number]): Term => {
    const identity = species[term.formula]
    if (!identity) throw new Error('主族反应物种未登记：' + term.formula)
    const [speciesId, nameZh, structureId] = identity
    return { ...term, speciesId, nameZh, structureId }
  }
  const [section, page] = sources[entry.source]
  const evidence: EvidenceRef = { id: 'os-main-group-' + entry.id, title: 'OpenStax Chemistry 2e §' + section,
    url: 'https://openstax.org/books/chemistry-2e/pages/' + page, locator: entry.locator, kind: 'textbook' }
  return {
    id: 'rx-reviewed-' + entry.id, titleZh: entry.title, revision: 1,
    reactants: reactants.map(identify), products: products.map(identify), reversible,
    aliases: [entry.equation, ...(entry.variant ? [entry.variant.expression] : [])],
    equationVariants: entry.variant ? [{ id: entry.variant.seed, expression: entry.variant.expression, kind: entry.variant.kind }] : [],
    modelKind: entry.kind ?? (reversible ? 'equilibrium' : 'stoichiometry'),
    conditions: [entry.condition], phenomenon: entry.phenomenon, limitations: [entry.boundary],
    topics: entry.topics, sources: [evidence], scope: entry.advanced ? 'advanced_reference' : 'classroom_core',
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})
