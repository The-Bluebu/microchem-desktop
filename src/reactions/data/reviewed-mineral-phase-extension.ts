import { parseEquation, type ReactionRecord, type Term } from '../core'

const database = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'
type NamedSpecies = readonly [id: string, nameZh: string, structureId?: string]

const species: Readonly<Record<string, NamedSpecies>> = {
  'H⁺': ['proton', '氢离子'],
  'H₂O': ['water', '水', 'h2o'],
  'HS⁻': ['hydrogen-sulfide-ion', '硫氢根'],
  'SO₄²⁻': ['sulfate', '硫酸根'],
  'CO₃²⁻': ['carbonate', '碳酸根'],
  'H₄SiO₄': ['orthosilicic-acid', '正硅酸'],
  'Fe²⁺': ['ferrous', '亚铁离子'],
  'Fe³⁺': ['ferric', '三价铁离子'],
  'K⁺': ['potassium-ion', '钾离子'],
  'Zn²⁺': ['zinc-ion', '锌离子'],
  'Cd²⁺': ['cadmium-ii-ion', '镉(Ⅱ)离子'],
  'FeS': ['mackinawite', '四方硫铁矿'],
  'FeSO₄·7H₂O': ['melanterite', '水绿矾'],
  'KFe₃(SO₄)₂(OH)₆': ['potassium-jarosite', '黄钾铁矾'],
  'ZnS': ['zinc-sulfide-sphalerite', '闪锌矿'],
  'Zn₂SiO₄': ['willemite', '硅锌矿'],
  'Cd(OH)₂': ['cadmium-ii-hydroxide', '氢氧化镉'],
  'CdCO₃': ['otavite', '菱镉矿'],
  'CdSiO₃': ['cadmium-metasilicate', '硅酸镉'],
  'CdSO₄': ['cadmium-sulfate', '硫酸镉'],
}

interface MineralRow {
  id: string
  title: string
  phaseName: string
  raw: string
  expression: string
  logK: string
  balance: string
  boundary: string
}

const rows: readonly MineralRow[] = [
  {
    id: 'mackinawite-acid-dissolution', title: '四方硫铁矿的水相溶解平衡', phaseName: 'Mackinawite',
    raw: 'FeS + H+ = Fe+2 + HS-', expression: 'FeS(s) + H⁺(aq) ⇌ Fe²⁺(aq) + HS⁻(aq)', logK: '−4.648',
    balance: '铁(Ⅱ)和硫氢根分别进入水相账目。该净式无电子转移。',
    boundary: 'FeS(ppt) 与指定四方硫铁矿有相同净式但不同表值。本条只采用 Mackinawite 行。',
  },
  {
    id: 'melanterite-dissolution', title: '水绿矾的固液平衡', phaseName: 'Melanterite',
    raw: 'FeSO4:7H2O = 7 H2O + Fe+2 + SO4-2',
    expression: 'FeSO₄·7H₂O(s) ⇌ 7 H₂O(l) + Fe²⁺(aq) + SO₄²⁻(aq)', logK: '−2.209',
    balance: '固相的七份结晶水进入液相，游离亚铁和硫酸根各计一份。',
    boundary: '平衡以水绿矾纯固相为起点。水相 FeSO₄ 离子对的形成及二价铁氧化另有平衡。',
  },
  {
    id: 'potassium-jarosite-acid-dissolution', title: '黄钾铁矾的水相溶解平衡', phaseName: 'Jarosite-K',
    raw: 'KFe3(SO4)2(OH)6 + 6 H+ = 3 Fe+3 + 6 H2O + K+ + 2 SO4-2',
    expression: 'KFe₃(SO₄)₂(OH)₆(s) + 6 H⁺(aq) ⇌ 3 Fe³⁺(aq) + 6 H₂O(l) + K⁺(aq) + 2 SO₄²⁻(aq)', logK: '−9.210',
    balance: '同一矿物式量关联三份三价铁、两份硫酸根和一份钾离子，铁的形式价态保持三价。',
    boundary: '只限数据库的钾端元。固溶组成、铁(Ⅲ)水解和次生固相需分别判断。',
  },
  {
    id: 'sphalerite-aqueous-dissolution', title: '闪锌矿的水相溶解平衡', phaseName: 'Sphalerite',
    raw: 'ZnS + H+ = Zn+2 + HS-', expression: 'ZnS(s) + H⁺(aq) ⇌ Zn²⁺(aq) + HS⁻(aq)', logK: '−11.618',
    balance: '一个指定硫化物式量对应游离锌及硫氢根，净式以数据库的质子基准书写。',
    boundary: '只使用闪锌矿端元。纤锌矿、锌配体和水相硫物种的全分布另计。',
  },
  {
    id: 'willemite-acid-dissolution', title: '硅锌矿的水相溶解平衡', phaseName: 'Willemite',
    raw: 'Zn2SiO4 + 4H+ = 2Zn+2 + H4SiO4',
    expression: 'Zn₂SiO₄(s) + 4 H⁺(aq) ⇌ 2 Zn²⁺(aq) + H₄SiO₄(aq)', logK: '15.33',
    balance: '每式量硅锌矿对应两份水相锌和一份正硅酸，可用来独立核对锌、硅及电荷。',
    boundary: '这是指定矿物与单体正硅酸的平衡记账。其他含硅固相及硅酸形态各按独立证据处理。',
  },
  {
    id: 'cadmium-ii-hydroxide-acid-dissolution', title: '氢氧化镉的水相溶解平衡', phaseName: 'Cd(OH)2',
    raw: 'Cd(OH)2 + 2 H+ = Cd+2 + 2 H2O',
    expression: 'Cd(OH)₂(s) + 2 H⁺(aq) ⇌ Cd²⁺(aq) + 2 H₂O(l)', logK: '13.650',
    balance: '固相中两个羟基在酸基准中记作两份水。该平衡可用于比较固相组成与自由离子。',
    boundary: '只描述原表所列固相。自由镉(Ⅱ)与各水解或配位物种必须分开核算。',
  },
  {
    id: 'otavite-dissolution', title: '菱镉矿的固液平衡', phaseName: 'Otavite',
    raw: 'CdCO3 = Cd+2 + CO3-2', expression: 'CdCO₃(s) ⇌ Cd²⁺(aq) + CO₃²⁻(aq)', logK: '−12.1',
    balance: '在此平衡形式下，镉与碳酸根各计一份，可比较同一水相模型中的不同潜在固相。',
    boundary: '碳酸根只是无机碳的一种水相形态。实际无机碳分布与共存固相需单独求解。',
  },
  {
    id: 'cadmium-metasilicate-acid-dissolution', title: '表列硅酸镉的水相溶解平衡', phaseName: 'CdSiO3',
    raw: 'CdSiO3 + H2O + 2H+ = Cd+2 + H4SiO4',
    expression: 'CdSiO₃(s) + H₂O(l) + 2 H⁺(aq) ⇌ Cd²⁺(aq) + H₄SiO₄(aq)', logK: '9.06',
    balance: '起点为表列 CdSiO₃，生成一份正硅酸，对比硅锌矿可辨认不同金属与硅的式量比。',
    boundary: '来源未指定天然矿物结构。本条按数据库的标称纯固相解释，水相其他硅形态独立处理。',
  },
  {
    id: 'cadmium-sulfate-solid-dissolution', title: '表列无水硫酸镉的固液平衡', phaseName: 'CdSO4',
    raw: 'CdSO4 = Cd+2 + SO4-2', expression: 'CdSO₄(s) ⇌ Cd²⁺(aq) + SO₄²⁻(aq)', logK: '−0.1',
    balance: '平衡起点为无水固相，水相硫酸根和自由镉(Ⅱ)各计一份。',
    boundary: '表值用于所列固相与活度基准，不能直接作为高离子强度下的质量浓度溶解度。',
  },
]

function identify(term: Omit<Term, 'speciesId'>): Term {
  const known = species[term.formula]
  if (!known) throw new Error('未登记 USGS 矿物平衡的物种：' + term.formula)
  const [speciesId, nameZh, structureId] = known
  return { ...term, speciesId, nameZh, structureId }
}

export const reviewedMineralPhaseExtension: ReactionRecord[] = rows.map((row) => {
  const { reactants, products } = parseEquation(row.expression)
  return {
    id: 'rx-reviewed-' + row.id,
    revision: 1,
    titleZh: row.title,
    aliases: [row.phaseName],
    reactants: reactants.map(identify),
    products: products.map(identify),
    reversible: true,
    modelKind: 'equilibrium',
    scope: 'advanced_reference',
    topics: ['aqueous-equilibrium', 'ion-reactions', 'precipitation'],
    conditions: ['25 °C，按 USGS 数据库所列反应方向与活度约定。log₁₀ K = ' + row.logK + '。'],
    phenomenon: row.balance,
    limitations: [row.boundary, '净平衡式用于课堂守恒与相态分析。'],
    sources: [{
      id: 'usgs-phreeqc-v1-phase-' + row.id,
      title: 'USGS PHREEQC · Attachment B',
      url: database,
      locator: 'phreeqc.dat · PHASES · ' + row.phaseName + ' · ' + row.raw + ' · log₁₀ K = ' + row.logK,
      kind: 'reference',
    }],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})
