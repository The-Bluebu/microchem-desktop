import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'
import { createStandardEnthalpyRecord, type ThermochemicalEntry } from './standardEnthalpyReference'

const formationRows: readonly (ThermochemicalEntry & { candidateId: string })[] = [
  {
    candidateId: 'v3-seed-a-06',
    id: 'aluminium-oxide-from-elements',
    title: '氧化铝的标准态生成',
    equation: '4 Al(s) + 3 O₂(g) → 2 Al₂O₃(s)',
    kind: 'formation',
    limitation: '表 G1 仅标示固体 Al₂O₃。实际氧化膜的晶型、厚度及反应进度需要独立证据。',
  },
  {
    candidateId: 'v3-seed-b-01',
    id: 'sodium-oxide-from-elements',
    title: '氧化钠的标准态生成',
    equation: '4 Na(s) + O₂(g) → 2 Na₂O(s)',
    kind: 'formation',
    limitation: '限定表列 Na₂O(s) 终态。其他含氧钠化合物各有自身的状态性质，实际氧化产物需独立确认。',
  },
]

const phreeqc = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'
function phreeqcEquation(id: string, locator: string): EvidenceRef {
  return {
    id: 'usgs-phreeqc-v1-' + id, kind: 'data',
    title: 'USGS PHREEQC · Attachment B', url: phreeqc, locator: 'phreeqc.dat · ' + locator,
  }
}

const carbonateProtonation = phreeqcEquation('carbonate-carbon-dioxide',
  'SOLUTION_SPECIES · CO3-2 + 2 H+ = CO2 + H2O。CO2 属于溶解物种。')
const witheriteDissolution = phreeqcEquation('witherite-dissolution',
  'PHASES · Witherite · BaCO3 = Ba+2 + CO3-2。')

interface AqueousRow {
  candidateId: string
  id: string
  title: string
  equation: string
  sources: readonly EvidenceRef[]
  condition: string
  boundary: string
  topics: readonly string[]
  scope?: ReactionRecord['scope']
}

const aqueousRows: readonly AqueousRow[] = [
  {
    candidateId: 'v3-seed-d-13',
    id: 'proton-transfer-hydrogen-fluoride',
    title: '氟化氢的水相弱酸电离',
    equation: 'HF(aq) + H₂O(l) ⇌ H₃O⁺(aq) + F⁻(aq)',
    sources: [
      {
        id: 'openstax-h1-hydrofluoric', kind: 'textbook', title: 'OpenStax Chemistry 2e · Table H1',
        url: 'https://openstax.org/books/chemistry-2e/pages/h-ionization-constants-of-weak-acids',
        locator: '25 °C 酸电离常数表 · hydrofluoric 行。',
      },
      phreeqcEquation('hydrogen-fluoride-association',
        'SOLUTION_SPECIES · H+ + F- = HF。表列缔合方向；教材式显式写出水与水合氢离子。'),
    ],
    condition: 'OpenStax 表 H1 给出的 25 °C 电离常数 Kₐ = 6.4×10⁻⁴。',
    boundary: '式中只记一个质子转移步骤。数据库另列 HF₂⁻，完整水相分布需分别考虑其他物种及活度。',
    topics: ['aqueous-equilibrium', 'ion-reactions'],
  },
  {
    candidateId: 'v3-seed-a-15',
    id: 'carbonate-acid-dissolved-carbon-dioxide',
    title: '碳酸根酸化至溶解二氧化碳',
    equation: 'CO₃²⁻(aq) + 2 H⁺(aq) ⇌ CO₂(aq) + H₂O(l)',
    sources: [carbonateProtonation],
    condition: '按数据库列出水相总计量。H⁺ 是水相氢离子的简写，生成物为溶解 CO₂。',
    boundary: '碳酸氢根是可独立记录的相邻形态。气相 CO₂ 及气液传质由独立相平衡和边界决定。',
    topics: ['aqueous-equilibrium', 'ion-reactions'],
    scope: 'classroom_core',
  },
  {
    candidateId: 'v3-seed-a-32',
    id: 'witherite-acid-dissolved-carbon-dioxide',
    title: '毒重石酸溶至钡离子和溶解二氧化碳',
    equation: 'BaCO₃(s) + 2 H⁺(aq) ⇌ Ba²⁺(aq) + CO₂(aq) + H₂O(l)',
    sources: [witheriteDissolution, carbonateProtonation],
    condition: '将 Witherite 固相溶解式与水相碳酸根总酸化式相加，消去游离碳酸根，得到复合平衡净式。',
    boundary: '以数据库的毒重石固相为起点。钡配合态、固相耗尽、气液分配与溶解速率需另外判定。',
    topics: ['aqueous-equilibrium', 'ion-reactions'],
  },
  {
    candidateId: 'v3-seed-b-29',
    id: 'aqueous-oxygen-iron-ii-acid-balance',
    title: '酸性水相溶解氧与亚铁离子的净计量',
    equation: '4 Fe²⁺(aq) + O₂(aq) + 4 H⁺(aq) ⇌ 4 Fe³⁺(aq) + 2 H₂O(l)',
    sources: [
      phreeqcEquation('iron-ii-oxidation-half',
        'SOLUTION_SPECIES · Fe+2 = Fe+3 + e-。按四份亚铁离子计量。'),
      phreeqcEquation('aqueous-oxygen-water-half',
        'SOLUTION_SPECIES · 2 H2O = O2 + 4 H+ + 4 e-。反写为溶解氧还原，消去四份电子。'),
    ],
    condition: '按指定的溶解氧、游离亚铁离子和游离三价铁离子组合两个半反应。',
    boundary: '净式只描述所列水相物种的电子与元素账。铁离子水解、含铁固体生成、气液传质和速率需分别处理。',
    topics: ['redox', 'aqueous-equilibrium', 'ion-reactions'],
  },
]

const species: Readonly<Record<string, Pick<Term, 'speciesId' | 'nameZh' | 'structureId'>>> = {
  HF: { speciesId: 'hydrogen-fluoride', nameZh: '氟化氢' },
  'F⁻': { speciesId: 'fluoride', nameZh: '氟离子' },
  'H₃O⁺': { speciesId: 'hydronium', nameZh: '水合氢离子' },
  'H⁺': { speciesId: 'proton', nameZh: '氢离子' },
  'H₂O': { speciesId: 'water', nameZh: '水', structureId: 'h2o' },
  'CO₃²⁻': { speciesId: 'carbonate', nameZh: '碳酸根' },
  'CO₂': { speciesId: 'carbon-dioxide', nameZh: '溶解二氧化碳', structureId: 'co2' },
  'BaCO₃': { speciesId: 'barium-carbonate', nameZh: '毒重石（碳酸钡）' },
  'Ba²⁺': { speciesId: 'barium-ion', nameZh: '钡离子' },
  'Fe²⁺': { speciesId: 'ferrous', nameZh: '亚铁离子' },
  'Fe³⁺': { speciesId: 'ferric', nameZh: '三价铁离子' },
  'O₂': { speciesId: 'oxygen', nameZh: '溶解氧' },
}

function identify(term: ReturnType<typeof parseEquation>['reactants'][number]): Term {
  const label = species[term.formula]
  if (!label || !term.phase) throw new Error('来源核验附录式缺少物种身份或相态 ' + term.formula)
  return { ...term, ...label }
}

function aqueousRecord(row: AqueousRow): ReactionRecord {
  const equation = parseEquation(row.equation)
  return {
    id: 'rx-reviewed-' + row.id,
    revision: 1,
    titleZh: row.title,
    aliases: [row.equation],
    reactants: equation.reactants.map(identify),
    products: equation.products.map(identify),
    reversible: equation.reversible,
    modelKind: 'equilibrium',
    scope: row.scope ?? 'advanced_reference',
    topics: row.topics,
    conditions: [row.condition],
    limitations: [row.boundary],
    sources: row.sources,
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
}

const promotions = [
  ...formationRows.map((row) => ({ candidateId: row.candidateId, record: createStandardEnthalpyRecord(row) })),
  ...aqueousRows.map((row) => ({ candidateId: row.candidateId, record: aqueousRecord(row) })),
]

export const reviewedAnnexSourceFollowup = promotions.map(({ record }) => record)
export const annexSourceFollowupLinks = new Map(promotions.map(({ candidateId, record }) => [candidateId, record.id]))
export const supersededAnnexSourceFollowupCandidateIds = new Set(annexSourceFollowupLinks.keys())

export const annexSourceFollowupExistingReferenceLinks = {
  'v3-seed-d-27': 'rx-reviewed-co-methanol-jiangsu-2025',
  'v3-seed-d-28': 'rx-reviewed-co2-ethylene-jiangsu-2026',
} as const
