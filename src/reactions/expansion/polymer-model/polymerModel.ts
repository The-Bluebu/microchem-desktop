import type { EvidenceRef } from '../../core'
import { parseFormula } from '../../core'

const organic = 'https://openstax.org/books/organic-chemistry/pages/'

export const vinylSources = [{
  id: 'os-org-8-10-vinyl', title: 'OpenStax Organic Chemistry §8.10', kind: 'textbook',
  url: organic + '8-10-radical-additions-to-alkenes-chain-growth-polymers',
  locator: '常见加聚物表、乙烯生成聚乙烯示意与取代基沿主链交替的结构图',
}, {
  id: 'reusch-polymer-ends', title: 'William Reusch · Organic Chemistry Virtual Textbook', kind: 'reference',
  url: 'https://organicchemistrydata.org/reusch/virtualtext/polymers.htm',
  locator: 'Macromolecules 中聚乙烯结构图下的端点说明',
}] satisfies EvidenceRef[]

const propeneSource: EvidenceRef = {
  id: 'os-org-31-2-pp', title: 'OpenStax Organic Chemistry §31.2', kind: 'textbook',
  url: organic + '31-2-stereochemistry-of-polymerization-ziegler-natta-catalysts',
  locator: '图 31.2 的聚丙烯立构对照',
}

export const vinylMonomers = {
  ethene: { name: '乙烯', formula: 'C2H4', structure: 'CH₂═CH₂', repeat: '–CH₂–CH₂–', pendant: '', product: '聚乙烯' },
  chloroethene: { name: '氯乙烯', formula: 'C2H3Cl', structure: 'CH₂═CHCl', repeat: '–CH₂–CHCl–', pendant: 'Cl', product: '聚氯乙烯' },
  propene: { name: '丙烯', formula: 'C3H6', structure: 'CH₂═CHCH₃', repeat: '–CH₂–CH(CH₃)–', pendant: 'CH₃', product: '聚丙烯' },
  styrene: { name: '苯乙烯', formula: 'C8H8', structure: 'CH₂═CHC₆H₅', repeat: '–CH₂–CH(C₆H₅)–', pendant: 'C₆H₅', product: '聚苯乙烯' },
} as const
export type VinylMonomer = keyof typeof vinylMonomers
export const vinylOptions = Object.keys(vinylMonomers) as VinylMonomer[]
export const vinylEvidence = (monomer: VinylMonomer) => monomer === 'propene' ? [...vinylSources, propeneSource] : vinylSources

const glycol = { id: 'glycol', name: '乙二醇', formula: 'C2H6O2', group: 'O–CH₂–CH₂–O' } as const
const terephthalic = { id: 'terephthalic', name: '对苯二甲酸', formula: 'C8H6O4', group: 'C(=O)–p-C₆H₄–C(=O)' } as const
const glycine = { id: 'glycine', name: '甘氨酸', formula: 'C2H5NO2', group: 'NH–CH₂–C(=O)' } as const
type CondensationMonomer = typeof glycol | typeof terephthalic | typeof glycine

export const condensationCases = {
  pet: {
    label: 'PET 聚酯',
    equation: 'HOCH₂CH₂OH + HOOC–p-C₆H₄–COOH',
    repeat: '–O–CH₂–CH₂–O–C(=O)–p-C₆H₄–C(=O)–',
    repeatFormula: 'C10H8O4', link: '酯键',
    source: {
      id: 'os-org-31-4-pet', title: 'OpenStax Organic Chemistry §31.4', kind: 'textbook',
      url: organic + '31-4-step-growth-polymers', locator: 'Problem 31-8 指定乙二醇和对苯二甲酸为 PET 的结构来源',
    },
  },
  peptide: {
    label: '甘氨酸低聚肽',
    equation: 'H₂N–CH₂–COOH',
    repeat: '–NH–CH₂–C(=O)–',
    repeatFormula: 'C2H3NO', link: '肽键',
    source: {
      id: 'os-org-26-4-peptides', title: 'OpenStax Organic Chemistry §26.4', kind: 'textbook',
      url: organic + '26-4-peptides-and-proteins', locator: '肽键、氨基端和羧基端的结构规则。用该规则构建同一甘氨酸的虚拟低聚肽',
    },
  },
} as const satisfies Record<string, { label: string; equation: string; repeat: string; repeatFormula: string; link: string; source: EvidenceRef }>
export type CondensationCase = keyof typeof condensationCases
export const condensationOptions = Object.keys(condensationCases) as CondensationCase[]

export const polymerLimits = {
  vinyl: { min: 2, max: 7, initial: 4 },
  condensation: { min: 2, max: 5, initial: 3 },
} as const

type Element = 'C' | 'H' | 'Cl' | 'N' | 'O'
type Atoms = Record<Element, number>
const elements = ['C', 'H', 'Cl', 'N', 'O'] as const
function atoms(parts: Array<{ formula: string; count: number }>): Atoms {
  const counts: Atoms = { C: 0, H: 0, Cl: 0, N: 0, O: 0 }
  for (const { formula, count } of parts) {
    const parsed = parseFormula(formula)
    for (const element of elements) counts[element] += count * (parsed.atoms[element] ?? 0)
  }
  return counts
}

function difference(before: Atoms, after: Atoms): Atoms {
  return { C: after.C - before.C, H: after.H - before.H, Cl: after.Cl - before.Cl, N: after.N - before.N, O: after.O - before.O }
}

const subscripts = '₀₁₂₃₄₅₆₇₈₉'
export function countedFormula(composition: Atoms) {
  return elements.filter((element) => composition[element] > 0).map((element) => {
    const count = composition[element]
    return element + (count === 1 ? '' : String(count).replace(/\d/g, (digit) => subscripts[Number(digit)]!))
  }).join('')
}

export function completedUnits(progress: number, steps: number) {
  // The small tolerance keeps exact step jumps robust to binary floating-point division.
  return Math.min(steps, Math.max(0, Math.floor(progress * steps + 1e-9)))
}

export function vinylState(monomer: VinylMonomer, total: number, progress: number) {
  const { formula } = vinylMonomers[monomer]
  const units = completedUnits(progress, total)
  const unjoined = total - units
  const fragment = atoms([{ formula, count: units }])
  const initial = atoms([{ formula, count: total }])
  const final = atoms([{ formula, count: unjoined }, { formula: countedFormula(fragment) || formula, count: units === 0 ? 0 : 1 }])
  return {
    units, unjoined, links: Math.max(0, units - 1), doubleBondsConsumed: units,
    formula: countedFormula(fragment) || '—',
    hypotheticalHydrogenCapped: units === 0 ? '—' : countedFormula({ ...fragment, H: fragment.H + 2 }),
    atomResidual: difference(initial, final),
  }
}

export function condensationState(kind: CondensationCase, count: number, progress: number) {
  const stepLimit = (kind === 'pet' ? 2 * count : count) - 1
  const links = completedUnits(progress, stepLimit)
  const units = links + 1
  const chain: CondensationMonomer[] = Array.from({ length: units }, (_, index) =>
    kind === 'peptide' ? glycine : index % 2 === 0 ? glycol : terephthalic)
  const catalog = kind === 'pet' ? [glycol, terephthalic] : [glycine]
  const stock = catalog.map((item) => ({ ...item, unjoined: count - chain.filter(({ id }) => id === item.id).length }))
  const initial = atoms(catalog.map(({ formula }) => ({ formula, count })))
  const condensate = { formula: 'H2O', count: links }
  const chainAtoms = atoms([...chain.map(({ formula }) => ({ formula, count: 1 })), { ...condensate, count: -links }])
  const chainFormula = countedFormula(chainAtoms)
  const final = atoms([{ formula: chainFormula, count: 1 }, condensate,
    ...stock.map(({ formula, unjoined }) => ({ formula, count: unjoined }))])
  return {
    chain, stock, links, stepLimit, water: links, formula: chainFormula,
    leftEnd: kind === 'pet' ? '–OH' : '–NH₂',
    rightEnd: chain.at(-1)?.id === 'glycol' ? '–OH' : '–COOH',
    atomResidual: difference(initial, final),
  }
}

export interface PolymerInput {
  vinyl: VinylMonomer
  condensate: CondensationCase
  vinylCount: number
  condensationCount: number
}

export const defaultPolymerInput: PolymerInput = { vinyl: 'ethene', condensate: 'pet',
  vinylCount: polymerLimits.vinyl.initial, condensationCount: polymerLimits.condensation.initial }

export function polymerCsv(input: PolymerInput) {
  const left = vinylMonomers[input.vinyl]
  const right = condensationCases[input.condensate]
  const rows: Array<Array<number | string>> = [
    ['模型', '线性加聚骨架与有限缩合链', '离散步骤，横坐标为示意进度'],
    ['加聚', left.name, left.repeat, ...vinylEvidence(input.vinyl).map(({ url }) => url ?? '')],
    ['缩聚', right.label, right.repeat, right.source.url],
    ['家族', '已并入结构单元', '新连接', '副产H₂O', '游离单体', '骨架或整链化学式', 'C余差', 'H余差', 'Cl余差', 'N余差', 'O余差'],
  ]
  for (let step = 0; step <= input.vinylCount; step++) {
    const state = vinylState(input.vinyl, input.vinylCount, step / input.vinylCount)
    rows.push(['加聚', state.units, state.links, 0, state.unjoined, state.formula, ...elements.map((element) => state.atomResidual[element])])
  }
  const { stepLimit } = condensationState(input.condensate, input.condensationCount, 0)
  for (let step = 0; step <= stepLimit; step++) {
    const state = condensationState(input.condensate, input.condensationCount, step / stepLimit)
    rows.push(['缩聚', state.chain.length, state.links, state.water,
      state.stock.map(({ name, unjoined }) => name + ' ' + unjoined).join(' / '), state.formula,
      ...elements.map((element) => state.atomResidual[element])])
  }
  return '\uFEFF' + rows.map((row) => row.map((cell) => {
    const text = String(cell)
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
  }).join(',')).join('\r\n') + '\r\n'
}
