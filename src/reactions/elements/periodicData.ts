import { parseFormula, type ReactionRecord, type Term } from '../core'
import { playableScenes } from '../data/playable-scenes'
import { referenceReactions } from '../data/library'

export type ElementFamily = 'alkali' | 'alkaline-earth' | 'middle' | 'halogen' | 'group-18' | 'main' | 'lanthanides' | 'actinides'

export interface PeriodicElement {
  number: number
  symbol: string
  name: string
  english: string
  period: number
  group: number | undefined
  family: ElementFamily
  column: number
  row: number
}

export const periodicReference = 'https://iupac.org/what-we-do/periodic-table-of-elements/'
export const configurationReference = 'https://openstax.org/books/chemistry-2e/pages/6-4-electronic-structure-of-atoms-electron-configurations'
export const propertiesReference = 'https://openstax.org/books/chemistry-2e/pages/6-5-periodic-variations-in-element-properties'

const names = [
  'H:氢:Hydrogen He:氦:Helium',
  'Li:锂:Lithium Be:铍:Beryllium B:硼:Boron C:碳:Carbon N:氮:Nitrogen O:氧:Oxygen F:氟:Fluorine Ne:氖:Neon',
  'Na:钠:Sodium Mg:镁:Magnesium Al:铝:Aluminium Si:硅:Silicon P:磷:Phosphorus S:硫:Sulfur Cl:氯:Chlorine Ar:氩:Argon',
  'K:钾:Potassium Ca:钙:Calcium Sc:钪:Scandium Ti:钛:Titanium V:钒:Vanadium Cr:铬:Chromium Mn:锰:Manganese Fe:铁:Iron Co:钴:Cobalt Ni:镍:Nickel Cu:铜:Copper Zn:锌:Zinc Ga:镓:Gallium Ge:锗:Germanium As:砷:Arsenic Se:硒:Selenium Br:溴:Bromine Kr:氪:Krypton',
  'Rb:铷:Rubidium Sr:锶:Strontium Y:钇:Yttrium Zr:锆:Zirconium Nb:铌:Niobium Mo:钼:Molybdenum Tc:锝:Technetium Ru:钌:Ruthenium Rh:铑:Rhodium Pd:钯:Palladium Ag:银:Silver Cd:镉:Cadmium In:铟:Indium Sn:锡:Tin Sb:锑:Antimony Te:碲:Tellurium I:碘:Iodine Xe:氙:Xenon',
  'Cs:铯:Caesium Ba:钡:Barium La:镧:Lanthanum Ce:铈:Cerium Pr:镨:Praseodymium Nd:钕:Neodymium Pm:钷:Promethium Sm:钐:Samarium Eu:铕:Europium Gd:钆:Gadolinium Tb:铽:Terbium Dy:镝:Dysprosium Ho:钬:Holmium Er:铒:Erbium Tm:铥:Thulium Yb:镱:Ytterbium Lu:镥:Lutetium Hf:铪:Hafnium Ta:钽:Tantalum W:钨:Tungsten Re:铼:Rhenium Os:锇:Osmium Ir:铱:Iridium Pt:铂:Platinum Au:金:Gold Hg:汞:Mercury Tl:铊:Thallium Pb:铅:Lead Bi:铋:Bismuth Po:钋:Polonium At:砹:Astatine Rn:氡:Radon',
  'Fr:钫:Francium Ra:镭:Radium Ac:锕:Actinium Th:钍:Thorium Pa:镤:Protactinium U:铀:Uranium Np:镎:Neptunium Pu:钚:Plutonium Am:镅:Americium Cm:锔:Curium Bk:锫:Berkelium Cf:锎:Californium Es:锿:Einsteinium Fm:镄:Fermium Md:钔:Mendelevium No:锘:Nobelium Lr:铹:Lawrencium Rf:𬬻:Rutherfordium Db:𬭊:Dubnium Sg:𬭳:Seaborgium Bh:𬭛:Bohrium Hs:𬭶:Hassium Mt:鿏:Meitnerium Ds:𫟼:Darmstadtium Rg:𬬭:Roentgenium Cn:鿔:Copernicium Nh:鉨:Nihonium Fl:𫓧:Flerovium Mc:镆:Moscovium Lv:𫟷:Livermorium Ts:鿬:Tennessine Og:鿫:Oganesson',
]

export const familyNames: Readonly<Record<ElementFamily, string>> = {
  alkali: '第 1 族（氢单列）', 'alkaline-earth': '第 2 族',
  middle: '第 3–12 族', halogen: '第 17 族', 'group-18': '第 18 族',
  main: '氢及第 13–16 族', lanthanides: '镧系', actinides: '锕系',
}

function familyByGroup(group: number, symbol: string): ElementFamily {
  if (symbol === 'H') return 'main'
  if (group === 1) return 'alkali'
  if (group === 2) return 'alkaline-earth'
  if (group <= 12) return 'middle'
  if (group === 17) return 'halogen'
  if (group === 18) return 'group-18'
  return 'main'
}

// The IUPAC short layout detaches the complete lanthanoid and actinoid series.
function groupAt(period: number, offset: number) {
  if (period === 1) return offset === 0 ? 1 : 18
  if (period <= 3) return offset < 2 ? offset + 1 : offset + 11
  if (period >= 6 && offset > 16) return offset - 13
  return offset + 1
}

let number = 0
export const periodicElements: readonly PeriodicElement[] = names.flatMap((periodNames, index) => {
  const period = index + 1
  return periodNames.split(' ').map((entry, offset) => {
    const [symbol, name, english] = entry.split(':') as [string, string, string]
    const detached = period >= 6 && offset >= 2 && offset <= 16
    const group = detached ? undefined : groupAt(period, offset)
    const family = group === undefined ? (period === 6 ? 'lanthanides' : 'actinides') : familyByGroup(group, symbol)
    number += 1
    return { number, symbol, name, english, period, group, family, column: group ?? offset + 1, row: detached ? period + 2 : period }
  })
})

export const elementBySymbol = new Map(periodicElements.map((element) => [element.symbol, element]))
const alternateNames: Readonly<Record<string, readonly string[]>> = {
  Al: ['Aluminum'], Si: ['矽'], S: ['Sulphur'], Cs: ['Cesium'],
  Rf: ['鑪'], Db: ['𨧀'], Sg: ['𨭎'], Bh: ['𨨏'], Hs: ['𨭆'], Mt: ['䥑'], Ds: ['鐽'], Rg: ['錀'],
  Cn: ['鎶'], Nh: ['鿭'], Fl: ['鈇', '𬬱'], Mc: ['鏌'], Lv: ['鉝'],
}

export function matchElements(input: string) {
  const query = input.trim().normalize('NFKC').toLowerCase()
  if (!query) return []
  const exact = periodicElements.find((element) => element.symbol.toLowerCase() === query || String(element.number) === query)
  if (exact) return [exact]
  return periodicElements.filter((element) => [element.name, element.english, ...(alternateNames[element.symbol] ?? [])]
    .some((name) => name.toLowerCase().includes(query)))
}

const orbitalReference: Readonly<Record<string, string>> = {
  H: '1s1', He: '1s2',
  Li: '[He] 2s1', Be: '[He] 2s2', B: '[He] 2s2 2p1', C: '[He] 2s2 2p2',
  N: '[He] 2s2 2p3', O: '[He] 2s2 2p4', F: '[He] 2s2 2p5', Ne: '[He] 2s2 2p6',
  Na: '[Ne] 3s1', Mg: '[Ne] 3s2', Al: '[Ne] 3s2 3p1', Si: '[Ne] 3s2 3p2',
  P: '[Ne] 3s2 3p3', S: '[Ne] 3s2 3p4', Cl: '[Ne] 3s2 3p5', Ar: '[Ne] 3s2 3p6',
  K: '[Ar] 4s1', Ca: '[Ar] 4s2', Sc: '[Ar] 3d1 4s2', Ti: '[Ar] 3d2 4s2', V: '[Ar] 3d3 4s2',
  Cr: '[Ar] 3d5 4s1', Mn: '[Ar] 3d5 4s2', Fe: '[Ar] 3d6 4s2', Co: '[Ar] 3d7 4s2',
  Ni: '[Ar] 3d8 4s2', Cu: '[Ar] 3d10 4s1', Zn: '[Ar] 3d10 4s2',
  Ga: '[Ar] 3d10 4s2 4p1', Ge: '[Ar] 3d10 4s2 4p2', As: '[Ar] 3d10 4s2 4p3',
  Se: '[Ar] 3d10 4s2 4p4', Br: '[Ar] 3d10 4s2 4p5', Kr: '[Ar] 3d10 4s2 4p6',
  Rb: '[Kr] 5s1', Sr: '[Kr] 5s2', Ag: '[Kr] 4d10 5s1', Cd: '[Kr] 4d10 5s2',
  Sn: '[Kr] 4d10 5s2 5p2', I: '[Kr] 4d10 5s2 5p5', Xe: '[Kr] 4d10 5s2 5p6',
  Cs: '[Xe] 6s1', Ba: '[Xe] 6s2', W: '[Xe] 4f14 5d4 6s2',
  Pt: '[Xe] 4f14 5d9 6s1', Au: '[Xe] 4f14 5d10 6s1', Hg: '[Xe] 4f14 5d10 6s2',
  Pb: '[Xe] 4f14 5d10 6s2 6p2', Bi: '[Xe] 4f14 5d10 6s2 6p3',
}

interface Subshell {
  level: number
  kind: string
  electrons: number
}

function subshells(symbol: string): Subshell[] {
  const configuration = orbitalReference[symbol]
  if (!configuration) return []
  const core = configuration.match(/^\[([A-Z][a-z]?)\]/)?.[1]
  return [
    ...(core ? subshells(core) : []),
    ...[...configuration.matchAll(/([1-7])([spdf])(\d+)/g)].map((match) => ({
      level: Number(match[1]), kind: match[2]!, electrons: Number(match[3]),
    })),
  ]
}

export function electronicStructure(symbol: string) {
  const configuration = orbitalReference[symbol]
  if (!configuration) return undefined
  const orbitals = subshells(symbol)
  const shells: number[] = []
  for (const { level, electrons } of orbitals) shells[level - 1] = (shells[level - 1] ?? 0) + electrons
  return { configuration, orbitals, shells }
}

export const oxidationExamples: Readonly<Record<string, ReadonlyArray<{ number: number; compound: string }>>> = {
  H: [{ number: 1, compound: 'H₂O' }, { number: -1, compound: 'NaH' }],
  Li: [{ number: 1, compound: 'LiF' }], Be: [{ number: 2, compound: 'BeO' }],
  B: [{ number: 3, compound: 'B₂O₃' }],
  C: [{ number: -4, compound: 'CH₄' }, { number: 2, compound: 'CO' }, { number: 4, compound: 'CO₂' }],
  N: [{ number: -3, compound: 'NH₃' }, { number: 3, compound: 'NO₂⁻' }, { number: 4, compound: 'NO₂' }, { number: 5, compound: 'NO₃⁻' }],
  O: [{ number: -2, compound: 'H₂O' }, { number: -1, compound: 'H₂O₂' }, { number: 2, compound: 'OF₂' }],
  F: [{ number: -1, compound: 'NaF' }],
  Na: [{ number: 1, compound: 'NaCl' }], Mg: [{ number: 2, compound: 'MgO' }],
  Al: [{ number: 3, compound: 'Al₂O₃' }], Si: [{ number: 4, compound: 'SiO₂' }],
  P: [{ number: -3, compound: 'Ca₃P₂' }, { number: 3, compound: 'PCl₃' }, { number: 5, compound: 'PO₄³⁻' }],
  S: [{ number: -2, compound: 'H₂S' }, { number: 4, compound: 'SO₂' }, { number: 6, compound: 'SO₄²⁻' }],
  Cl: [{ number: -1, compound: 'NaCl' }, { number: 1, compound: 'ClO⁻' }, { number: 5, compound: 'ClO₃⁻' }, { number: 7, compound: 'ClO₄⁻' }],
  K: [{ number: 1, compound: 'KCl' }], Ca: [{ number: 2, compound: 'CaO' }],
  Sc: [{ number: 3, compound: 'Sc₂O₃' }], Ti: [{ number: 4, compound: 'TiO₂' }],
  V: [{ number: 5, compound: 'V₂O₅' }],
  Cr: [{ number: 3, compound: 'Cr₂O₃' }, { number: 6, compound: 'Cr₂O₇²⁻' }],
  Mn: [{ number: 2, compound: 'Mn²⁺' }, { number: 4, compound: 'MnO₂' }, { number: 7, compound: 'MnO₄⁻' }],
  Fe: [{ number: 2, compound: 'Fe²⁺' }, { number: 3, compound: 'Fe³⁺' }],
  Co: [{ number: 2, compound: 'Co²⁺' }], Ni: [{ number: 2, compound: 'Ni²⁺' }],
  Cu: [{ number: 1, compound: 'Cu₂O' }, { number: 2, compound: 'Cu²⁺' }],
  Zn: [{ number: 2, compound: 'ZnO' }],
  Br: [{ number: -1, compound: 'KBr' }, { number: 5, compound: 'BrO₃⁻' }],
  Ag: [{ number: 1, compound: 'AgCl' }], Cd: [{ number: 2, compound: 'CdS' }],
  Sn: [{ number: 2, compound: 'SnCl₂' }, { number: 4, compound: 'SnO₂' }],
  I: [{ number: -1, compound: 'KI' }, { number: 5, compound: 'IO₃⁻' }],
  Xe: [{ number: 2, compound: 'XeF₂' }, { number: 4, compound: 'XeF₄' }, { number: 6, compound: 'XeF₆' }],
  Ba: [{ number: 2, compound: 'BaSO₄' }], W: [{ number: 6, compound: 'WO₃' }],
  Hg: [{ number: 2, compound: 'HgO' }],
  Pb: [{ number: 2, compound: 'PbO' }, { number: 4, compound: 'PbO₂' }],
}

export interface ElementReaction { reaction: ReactionRecord; playable: boolean }

function buildReactionIndex() {
  const bySymbol = new Map<string, ElementReaction[]>()
  const reviewed = [
    ...playableScenes.map(({ reaction }) => ({ reaction, playable: true })),
    ...referenceReactions.map((reaction) => ({ reaction, playable: false })),
  ]
  for (const item of reviewed) {
    if (item.reaction.reviewState?.evidence !== 'source-reviewed') continue
    const symbols = new Set<string>()
    const includeTerm = ({ formula }: Term) => {
      for (const key of Object.keys(parseFormula(formula).atoms)) symbols.add(key.replace(/^\d+/u, ''))
    }
    item.reaction.reactants.forEach(includeTerm)
    item.reaction.products.forEach(includeTerm)
    for (const symbol of symbols) {
      const existing = bySymbol.get(symbol)
      if (existing) existing.push(item)
      else bySymbol.set(symbol, [item])
    }
  }
  return bySymbol
}

const reactionsBySymbol = buildReactionIndex()
export function reactionsForElement(symbol: string): readonly ElementReaction[] {
  return reactionsBySymbol.get(symbol) ?? []
}

export const halogenRadii = [
  { symbol: 'F', radius: 64, atomicNumber: 9 },
  { symbol: 'Cl', radius: 99, atomicNumber: 17 },
  { symbol: 'Br', radius: 114, atomicNumber: 35 },
  { symbol: 'I', radius: 133, atomicNumber: 53 },
] as const

export function elementTrend(element: PeriodicElement) {
  if (element.symbol === 'H') return '氢与第 1 族同列，基态有 1 个电子。它的化学性质不能直接套用碱金属规律。'
  if (element.symbol === 'He') return '氦的第一电子层以 1s² 填满。第 18 族常见的最外层 8 电子规则在氦处是 2 电子。'
  if (element.symbol === 'Xe') return '氙位于第 18 族，也能形成氟化物。闭壳层有助于解释低反应性，仍需看具体反应条件。'
  if (element.symbol === 'Og' || element.symbol === 'Ts') return '超重元素的族位置可标出。由族内趋势外推的性质需要独立证据。'
  if (element.symbol === 'Cr' || element.symbol === 'Cu') return '该原子的基态排布是简化填充顺序的常见例外，观察 3d 与 4s 的电子数。'
  if (element.family === 'halogen') return '同族向下通常多出一个占据电子层。可对比氟、氯、溴、碘的共价半径。'
  if (element.family === 'middle') return '过渡区中相邻能级接近。参与成键的电子可来自外层和部分内层，氧化数由具体物质决定。'
  if (element.group === undefined) return '镧系与锕系按短式表分列。化学性质与价态要结合具体元素和化合物，表中不指定单一第 3 族归属。'
  return '同一周期通常从左到右共价半径变小，第一电离能增大。比较时使用相同半径定义，并留意氮／氧等电离能顺序的例外。'
}
