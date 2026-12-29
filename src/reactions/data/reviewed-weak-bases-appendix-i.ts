import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

const sourceUrl = 'https://openstax.org/books/chemistry-2e/pages/i-ionization-constants-of-weak-bases'

type NamedSpecies = readonly [id: string, nameZh: string]

const species: Readonly<Record<string, NamedSpecies>> = {
  'NH₃': ['ammonia', '氨'],
  'NH₄⁺': ['ammonium', '铵根'],
  '(CH₃)₂NH': ['dimethylamine', '二甲胺'],
  '(CH₃)₂NH₂⁺': ['dimethylammonium', '二甲胺鎓离子'],
  'CH₃NH₂': ['methylamine', '甲胺'],
  'CH₃NH₃⁺': ['methylammonium', '甲胺鎓离子'],
  'C₆H₅NH₂': ['aniline', '苯胺'],
  'C₆H₅NH₃⁺': ['anilinium', '苯胺鎓离子'],
  '(CH₃)₃N': ['trimethylamine', '三甲胺'],
  '(CH₃)₃NH⁺': ['trimethylammonium', '三甲胺鎓离子'],
  'H₂O': ['water', '水'],
  'OH⁻': ['hydroxide', '氢氧根'],
}

interface Row {
  id: string
  titleZh: string
  expression: string
  base: string
  kb: string
  locator: string
  note: string
}

const rows: readonly Row[] = [
  {
    id: 'dimethylamine', titleZh: '二甲胺的电离', expression: '(CH₃)₂NH(aq) + H₂O(l) ⇌ (CH₃)₂NH₂⁺(aq) + OH⁻(aq)',
    base: 'dimethylamine', kb: '5.9×10⁻⁴',
    locator: 'Appendix I · dimethylamine · Kb = 5.9 × 10⁻⁴（25 °C）',
    note: '两个甲基的给电子效应使二甲胺的碱性明显强于氨。',
  },
  {
    id: 'methylamine', titleZh: '甲胺的电离', expression: 'CH₃NH₂(aq) + H₂O(l) ⇌ CH₃NH₃⁺(aq) + OH⁻(aq)',
    base: 'methylamine', kb: '4.4×10⁻⁴',
    locator: 'Appendix I · methylamine · Kb = 4.4 × 10⁻⁴（25 °C）',
    note: '甲胺与二甲胺同量级，说明脂肪胺的碱性受烷基数目影响但不是单调线性。',
  },
  {
    id: 'aniline', titleZh: '苯胺的电离', expression: 'C₆H₅NH₂(aq) + H₂O(l) ⇌ C₆H₅NH₃⁺(aq) + OH⁻(aq)',
    base: 'aniline', kb: '4.3×10⁻¹⁰',
    locator: 'Appendix I · phenylamine (aniline) · Kb = 4.3 × 10⁻¹⁰（25 °C）',
    note: '氮上孤对电子与苯环共轭，苯胺的 Kb 比甲胺低约六个数量级。',
  },
]

function toTerm(term: { formula: string; coefficient: number; phase?: Term['phase'] }): Term {
  const [speciesId, nameZh] = species[term.formula] ?? ['appendix-i-' + term.formula, term.formula]
  return { speciesId, formula: term.formula, coefficient: term.coefficient, phase: term.phase, nameZh }
}

export const reviewedWeakBasesAppendixI: ReactionRecord[] = rows.map((row) => {
  const parsed = parseEquation(row.expression)
  const source: EvidenceRef = {
    id: 'openstax-chem2e-appendix-i-' + row.id,
    title: 'OpenStax Chemistry 2e · Appendix I',
    url: sourceUrl,
    locator: row.locator,
    kind: 'data',
  }
  return {
    id: 'rx-reviewed-weak-base-' + row.id,
    revision: 1,
    titleZh: row.titleZh,
    reactants: parsed.reactants.map(toTerm),
    products: parsed.products.map(toTerm),
    conditions: ['25 °C 稀水溶液，活度按浓度近似；表列 Kb = ' + row.kb + '。'],
    reversible: true,
    modelKind: 'equilibrium',
    scope: 'classroom_core',
    topics: ['aqueous-equilibrium', 'ion-reactions'],
    phenomenon: '弱碱从水中夺取质子生成共轭酸和氢氧根，溶液呈碱性但电离不完全。',
    limitations: [
      row.note,
      'Kb 只描述 25 °C 的碱式电离，不含活度系数、温度修正与后续络合或水解。',
    ],
    sources: [source],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})