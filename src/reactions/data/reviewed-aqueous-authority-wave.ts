import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

const attachment = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'
type SourceRow = readonly [section: 'SOLUTION_SPECIES' | 'PHASES', equation: string]
type Species = readonly [id: string, nameZh: string, structureId?: string]

const species: Readonly<Record<string, Species>> = {
  'Fe²⁺': ['ferrous', '亚铁离子'],
  'Fe³⁺': ['ferric', '三价铁离子'],
  'HCO₃⁻': ['bicarbonate', '碳酸氢根'],
  'HSO₄⁻': ['hydrogen-sulfate', '硫酸氢根'],
  'SO₄²⁻': ['sulfate', '硫酸根'],
  'H⁺': ['proton', '氢离子'],
  'H₂O': ['water', '水', 'h2o'],
  'FeHCO₃⁺': ['aqueous-iron-ii-bicarbonate-cation', '碳酸氢根合铁(Ⅱ)离子'],
  'FeHSO₄⁺': ['aqueous-iron-ii-hydrogen-sulfate-cation', '硫酸氢根合铁(Ⅱ)离子'],
  'Fe₂(OH)₂⁴⁺': ['aqueous-dinuclear-iron-iii-hydroxido-cation', '二核羟基铁(Ⅲ)离子'],
  'Pb²⁺': ['lead-ii-ion', '铅(Ⅱ)离子'],
  'NO₃⁻': ['nitrate', '硝酸根'],
  'PbNO₃⁺': ['aqueous-lead-ii-nitrate-cation', '硝酸根合铅(Ⅱ)离子'],
  'Zn²⁺': ['zinc-ion', '锌离子'],
  'Cl⁻': ['chloride', '氯离子'],
  'ZnCl₂': ['aqueous-zinc-dichloride-pair', '二氯合锌(Ⅱ)水相物种'],
  'H₄SiO₄': ['orthosilicic-acid', '正硅酸'],
  'H₃SiO₄⁻': ['orthosilicate-monodeprotonated', '正硅酸一级解离产物'],
  'H₂SiO₄²⁻': ['orthosilicate-dideprotonated', '正硅酸二级解离产物'],
  'HF': ['hydrogen-fluoride', '氟化氢'],
  'F⁻': ['fluoride', '氟离子'],
  'HF₂⁻': ['aqueous-hydrogen-difluoride-anion', 'HF₂⁻ 水相离子'],
  '[SiF₆]²⁻': ['hexafluorosilicate', '六氟合硅酸根'],
  'Mg₃Si₂O₅(OH)₄': ['chrysotile', '温石棉'],
  'Mg²⁺': ['magnesium-ion', '镁离子'],
  'FeS₂': ['pyrite', '黄铁矿'],
  'HS⁻': ['hydrogen-sulfide-ion', '硫氢根'],
  'MnOOH': ['manganese-oxyhydroxide', '水锰矿（羟基氧化锰）'],
  'Mn₃O₄': ['manganese-ii-iii-oxide', '黑锰矿（四氧化三锰）'],
  'Mn²⁺': ['manganese-ii-ion', '锰(Ⅱ)离子'],
  'e⁻': ['electron', '电子'],
}

interface ReactionRow {
  id: string
  title: string
  expression: string
  sources: ReadonlyArray<SourceRow>
  kind: 'ion-pair' | 'hydrolysis' | 'acid-base' | 'mineral' | 'half-reaction'
  explanation: string
  boundary: string
  derivation?: string
}

const rows: readonly ReactionRow[] = [
  {
    id: 'iron-ii-bicarbonate-aqueous-association', title: '碳酸氢根与亚铁离子的水相缔合',
    expression: 'Fe²⁺(aq) + HCO₃⁻(aq) ⇌ FeHCO₃⁺(aq)',
    sources: [['SOLUTION_SPECIES', 'Fe+2 + HCO3- = FeHCO3+']], kind: 'ion-pair',
    explanation: '产物保留碳酸氢根的氢，水相物种带一单位正电。',
    boundary: '亚铁氧化、碳酸根配位和菱铁矿固相需另计。',
  },
  {
    id: 'iron-ii-hydrogen-sulfate-aqueous-association', title: '硫酸氢根与亚铁离子的水相缔合',
    expression: 'Fe²⁺(aq) + HSO₄⁻(aq) ⇌ FeHSO₄⁺(aq)',
    sources: [['SOLUTION_SPECIES', 'Fe+2 + HSO4- = FeHSO4+']], kind: 'ion-pair',
    explanation: '该式使用硫酸氢根，产物中铁保持二价。',
    boundary: '硫酸氢根的解离和 FeSO₄ 水相离子对共同影响实际分布。',
  },
  {
    id: 'iron-iii-dinuclear-hydrolysis', title: '铁(Ⅲ)二核羟基物种的总水解平衡',
    expression: '2 Fe³⁺(aq) + 2 H₂O(l) ⇌ Fe₂(OH)₂⁴⁺(aq) + 2 H⁺(aq)',
    sources: [['SOLUTION_SPECIES', '2 Fe+3 + 2 H2O = Fe2(OH)2+4 + 2 H+']], kind: 'hydrolysis',
    explanation: '两份铁(Ⅲ)进入同一水相组分，同时向水相记入两份质子。',
    boundary: '数据库组成只确定净计量。构型、单核物种、其他聚合物及固相另计。',
  },
  {
    id: 'lead-ii-nitrate-aqueous-association', title: '铅(Ⅱ)离子与硝酸根的水相缔合',
    expression: 'Pb²⁺(aq) + NO₃⁻(aq) ⇌ PbNO₃⁺(aq)',
    sources: [['SOLUTION_SPECIES', 'Pb+2 + NO3- = PbNO3+']], kind: 'ion-pair',
    explanation: '一份硝酸根与游离铅(Ⅱ)形成带一单位正电的溶解物种。',
    boundary: '铅的水解、其他配体和固相需要独立平衡数据。',
  },
  {
    id: 'zinc-dichloride-aqueous-association', title: '锌离子与两个氯离子的总缔合平衡',
    expression: 'Zn²⁺(aq) + 2 Cl⁻(aq) ⇌ ZnCl₂(aq)',
    sources: [['SOLUTION_SPECIES', 'Zn+2 + 2 Cl- = ZnCl2']], kind: 'ion-pair',
    explanation: '一个锌离子与两个氯离子记为电中性的水相组分。',
    boundary: '其物态为水相，同式量的氯化锌固体或其他氯合物应按各自物态计量。',
  },
  {
    id: 'orthosilicic-acid-second-dissociation', title: '正硅酸一级解离物的再解离平衡',
    expression: 'H₃SiO₄⁻(aq) ⇌ H₂SiO₄²⁻(aq) + H⁺(aq)',
    sources: [['SOLUTION_SPECIES', 'H4SiO4 = H2SiO4-2 + 2 H+'], ['SOLUTION_SPECIES', 'H4SiO4 = H3SiO4- + H+']],
    kind: 'acid-base',
    explanation: '一级解离所得水相物种再失去一个质子，硅的形式价态保持不变。',
    derivation: '以正硅酸为起点的总解离式减去一级解离式，消去 H₄SiO₄ 与一份 H⁺。',
    boundary: '只有两个指定形态参与本步。其他形态和硅酸的多聚化需单列。',
  },
  {
    id: 'hydrogen-fluoride-second-fluoride-association', title: 'HF 与 F⁻ 形成水相 HF₂⁻ 的缔合平衡',
    expression: 'HF(aq) + F⁻(aq) ⇌ HF₂⁻(aq)',
    sources: [['SOLUTION_SPECIES', 'H+ + 2 F- = HF2-'], ['SOLUTION_SPECIES', 'H+ + F- = HF']],
    kind: 'ion-pair',
    explanation: '中性水相 HF 与一份游离 F⁻ 形成所列一价阴离子。',
    derivation: 'HF₂⁻ 的总生成式减去 HF 的总生成式，消去 H⁺ 与一份 F⁻。',
    boundary: '总氟分布还取决于 HF 解离、活度和竞争配体。',
  },
  {
    id: 'orthosilicic-acid-hexafluorosilicate-equilibrium', title: '正硅酸与六氟合硅酸根的水相平衡',
    expression: 'H₄SiO₄(aq) + 4 H⁺(aq) + 6 F⁻(aq) ⇌ [SiF₆]²⁻(aq) + 4 H₂O(l)',
    sources: [['SOLUTION_SPECIES', 'H4SiO4 + 4 H+ + 6 F- = SiF6-2 + 4 H2O']], kind: 'ion-pair',
    explanation: '正硅酸中的硅保持四价，水与氟配体改变两侧的组成。',
    boundary: '产物为溶解态六氟合硅酸根。硅质固体溶解和氟的其他水相形态分别取证。',
  },
  {
    id: 'chrysotile-acid-dissolution', title: '温石棉指定晶相的酸性溶解平衡',
    expression: 'Mg₃Si₂O₅(OH)₄(s) + 6 H⁺(aq) ⇌ H₂O(l) + 2 H₄SiO₄(aq) + 3 Mg²⁺(aq)',
    sources: [['PHASES', 'Chrysotile · Mg3Si2O5(OH)4 + 6 H+ = H2O + 2 H4SiO4 + 3 Mg+2']], kind: 'mineral',
    explanation: '指定硅酸盐固相中的镁和硅分别进入游离镁离子与正硅酸。',
    boundary: '只描述表列 Chrysotile 固相。其他蛇纹石多形、矿样组成或平衡建立时间需独立证据。',
  },
  {
    id: 'pyrite-aqueous-disulfide-reduction-half', title: '黄铁矿至亚铁与硫氢根的还原半式',
    expression: 'FeS₂(s) + 2 H⁺(aq) + 2 e⁻ ⇌ Fe²⁺(aq) + 2 HS⁻(aq)',
    sources: [['PHASES', 'Pyrite · FeS2 + 2 H+ + 2 e- = Fe+2 + 2 HS-']], kind: 'half-reaction',
    explanation: '按二硫化物形式计，此式两份硫各由 −1 到 −2，铁以二价守恒。',
    boundary: '电子必须与对应氧化半式配对才可得到全反应。硫氢根的酸碱平衡另计。',
  },
  {
    id: 'hausmannite-aqueous-manganese-reduction-half', title: '黑锰矿至水相锰(Ⅱ)的还原半式',
    expression: 'Mn₃O₄(s) + 8 H⁺(aq) + 2 e⁻ ⇌ 3 Mn²⁺(aq) + 4 H₂O(l)',
    sources: [['PHASES', 'Hausmannite · Mn3O4 + 8 H+ + 2 e- = 3 Mn+2 + 4 H2O']], kind: 'half-reaction',
    explanation: '指定 Mn₃O₄ 的三份锰都记入二价产物，合计消耗两份电子。',
    boundary: '游离 Mn²⁺ 是表列水相终态。其他锰氧化物与电极体系应使用对应的净式。',
  },
  {
    id: 'manganite-aqueous-manganese-reduction-half', title: '水锰矿至水相锰(Ⅱ)的还原半式',
    expression: 'MnOOH(s) + 3 H⁺(aq) + e⁻ ⇌ Mn²⁺(aq) + 2 H₂O(l)',
    sources: [['PHASES', 'Manganite · MnOOH + 3 H+ + e- = Mn+2 + 2 H2O']], kind: 'half-reaction',
    explanation: '一份 MnOOH 中的锰由三价转为二价，对应一份电子。',
    boundary: '该式从 Manganite 固相通往水相锰离子。以 MnOOH 作放电产物的半式涉及不同反应物和终态。',
  },
]

function identify(term: Omit<Term, 'speciesId'>): Term {
  const match = species[term.formula]
  if (!match || (!term.phase && term.formula !== 'e⁻')) throw new Error('水相来源记录缺少物种信息 ' + term.formula)
  const [speciesId, nameZh, structureId] = match
  return { ...term, speciesId, nameZh, ...(structureId ? { structureId } : {}) }
}

function createRecord(row: ReactionRow): ReactionRecord {
  const parsed = parseEquation(row.expression)
  const half = row.kind === 'half-reaction'
  const scope = half || row.kind === 'mineral'
    ? 'USGS 表列矿物相及指定水相组分。'
    : 'USGS 表列水相物种，H⁺ 表示水相质子简式。'
  const sources = row.sources.map(([section, equation], index): EvidenceRef => ({
    id: 'usgs-v1-aqueous-wave-' + row.id + '-' + (index + 1),
    kind: 'data',
    title: 'USGS PHREEQC · Attachment B',
    url: attachment,
    locator: 'phreeqc.dat · ' + section + ' · ' + equation,
  }))
  return {
    id: 'rx-reviewed-' + row.id,
    titleZh: row.title,
    revision: 1,
    aliases: [row.expression],
    reactants: parsed.reactants.map(identify),
    products: parsed.products.map(identify),
    reversible: parsed.reversible,
    modelKind: half ? 'electrochemical' : 'equilibrium',
    scope: 'advanced_reference',
    topics: ['aqueous-equilibrium', 'ion-reactions', ...(half ? ['redox', 'electrochemistry'] : [])],
    phenomenon: row.explanation,
    conditions: row.derivation ? [scope, row.derivation] : [scope],
    limitations: [row.boundary, half ? '按表列方向核对元素、电荷和电子计量，实际优势物种需用对应条件判断。'
      : '平衡式限于所列物种与物态。'],
    sources,
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
}

export const reviewedAqueousAuthorityWave = rows.map(createRecord)
