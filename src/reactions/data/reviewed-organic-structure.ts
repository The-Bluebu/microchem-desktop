import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

/** A local compound ID and a checked molecular graph for the source-reviewed structures. */
interface Identity {
  id: string
  name: string
  display: string
  smiles: string
  structureId?: string
}

function compound(id: string, name: string, display: string, smiles: string, structureId?: string): Identity {
  return { id, name, display, smiles, structureId }
}

const species: Record<string, Identity> = {
  'CH₄': compound('methane', '甲烷', 'CH₄', 'C', 'mol-vnwktokethgbqd-uhfffaoysa-n'),
  'Cl₂': compound('chlorine', '氯气', 'Cl–Cl', 'ClCl'),
  'CH₃Cl': compound('chloromethane', '氯甲烷', 'CH₃–Cl', 'CCl'),
  'HCl': compound('hydrogen-chloride', '氯化氢', 'H–Cl', 'Cl'),
  'Br₂': compound('bromine', '溴', 'Br–Br', 'BrBr'),
  'HBr': compound('hydrogen-bromide', '溴化氢', 'H–Br', 'Br'),
  'Br⁻': compound('bromide', '溴离子', 'Br⁻', '[Br-]'),
  'H₂O': compound('water', '水', 'H₂O', 'O', 'h2o'),
  'OH⁻': compound('hydroxide', '氢氧根', 'OH⁻', '[OH-]'),
  'C₂H₄': compound('ethene', '乙烯', 'CH₂=CH₂', 'C=C', 'mol-vggsqfucumxweo-uhfffaoysa-n'),
  'C₂H₄Br₂': compound('1-2-dibromoethane', '1,2-二溴乙烷', 'Br–CH₂–CH₂–Br', 'BrCCBr'),
  'C₂H₆O': compound('ethanol', '乙醇', 'CH₃CH₂OH', 'CCO', 'mol-lfqscwfljhtthz-uhfffaoysa-n'),
  'C₂H₅O⁻': compound('ethoxide', '乙氧基负离子', 'CH₃CH₂O⁻', 'CC[O-]'),
  'C₄H₉Br': compound('butan-2-yl-bromide-unspecified', '2-溴丁烷（构型未定）', 'CH₃CH(Br)CH₂CH₃', 'CC(Br)CC'),
  'C₄H₈': compound('but-2-ene-unspecified', '丁-2-烯（构型未定）', 'CH₃CH=CHCH₃', 'CC=CC'),
  'C₆H₆': compound('benzene', '苯', 'c1ccccc1', 'c1ccccc1', 'mol-uhovqnzjysornb-uhfffaoysa-n'),
  'C₆H₅Br': compound('bromobenzene', '溴苯', 'C₆H₅–Br', 'Brc1ccccc1'),
  'C₂H₄O₂': compound('acetic-acid', '乙酸', 'CH₃C(=O)OH', 'CC(=O)O', 'mol-qtbsbxvteameqo-uhfffaoysa-n'),
  'C₄H₈O₂': compound('ethyl-acetate', '乙酸乙酯', 'CH₃C(=O)OCH₂CH₃', 'CC(=O)OCC'),
  'C₅H₁₀O₂': compound('ethyl-propanoate', '丙酸乙酯', 'CH₃CH₂C(=O)OCH₂CH₃', 'CCC(=O)OCC'),
  'C₃H₅O₂⁻': compound('propionate', '丙酸根', 'CH₃CH₂COO⁻', 'CCC(=O)[O-]'),
  'C₂H₄O': compound('ethanal', '乙醛', 'CH₃CHO', 'CC=O', 'mol-ikhguxgnuitlkf-uhfffaoysa-n'),
  'C₄H₆O': compound('but-2-enal-unspecified', '丁-2-烯醛（构型未定）', 'CH₃CH=CHCHO', 'CC=CC=O'),
  'C₆H₁₀O₃': compound('ethyl-acetoacetate', '乙酰乙酸乙酯', 'CH₃C(=O)CH₂C(=O)OCH₂CH₃', 'CCOC(=O)CC(=O)C'),
  'C₇H₆O': compound('benzaldehyde', '苯甲醛', 'C₆H₅–CHO', 'O=Cc1ccccc1', 'mol-humnylrzrppjdn-uhfffaoysa-n'),
  'C₇H₅O₂⁻': compound('benzoate', '苯甲酸根', 'C₆H₅–COO⁻', 'O=C([O-])c1ccccc1'),
  'C₇H₈O': compound('benzyl-alcohol', '苯甲醇', 'C₆H₅–CH₂OH', 'OCc1ccccc1', 'mol-wvddgkgomkodpv-uhfffaoysa-n'),
  'C₂H₆O₂': compound('ethane-1-2-diol', '乙二醇', 'HOCH₂CH₂OH', 'OCCO'),
  'C₄H₆': compound('buta-1-3-diene', '1,3-丁二烯', 'CH₂=CH–CH=CH₂', 'C=CC=C'),
  'C₆H₁₀': compound('cyclohexene', '环己烯', 'C1=CCCCC1（六元环）', 'C1=CCCCC1'),
  'C₁₂H₂₂O₁₁': compound('sucrose', '蔗糖', 'α-D-Glcp-(1↔2)-β-D-Fruf',
    'OC[C@H]1O[C@@](CO)(O[C@H]2O[C@H](CO)[C@@H](O)[C@H](O)[C@H]2O)[C@@H](O)[C@@H]1O',
    'mol-czmrcdwagmrecn-ugdnzrgbsa-n'),
}

const chiralBromobutane = compound('s-butan-2-yl-bromide', '(S)-2-溴丁烷', '(S)-CH₃CH(Br)CH₂CH₃', 'C[C@H](Br)CC')
const chiralButanol = compound('r-butan-2-ol', '(R)-丁-2-醇', '(R)-CH₃CH(OH)CH₂CH₃', 'C[C@@H](O)CC')
const epoxide = compound('oxirane', '环氧乙烷', 'C1CO1（三元环）', 'C1CO1')
const glucose = compound('glucose', 'D-葡萄糖', 'D-葡萄糖（醛糖）', 'O=C[C@H](O)[C@@H](O)[C@H](O)[C@H](O)CO')
const fructose = compound('fructose', 'D-果糖', 'D-果糖（酮糖）', 'OCC(=O)[C@@H](O)[C@H](O)[C@H](O)CO')

export interface OrganicStructureTerm extends Term {
  /** A specific graph, or a documented representative when a species is a pool of anomers. */
  readonly smiles: string
}

interface OrganicStructureRecord extends ReactionRecord {
  reactants: readonly OrganicStructureTerm[]
  products: readonly OrganicStructureTerm[]
}

function organic(id: string, page: string, locator: string): EvidenceRef {
  return {
    id: 'openstax-organic-' + id, title: 'OpenStax Organic Chemistry',
    url: 'https://openstax.org/books/organic-chemistry/pages/' + page, locator, kind: 'textbook',
  }
}

interface Lesson {
  id: string
  title: string
  expression: string
  evidence: readonly EvidenceRef[]
  bonds: string
  conditions: string
  boundary: string
  advanced?: boolean
  seeds?: readonly string[]
  left?: Readonly<Partial<Record<number, Identity>>>
  right?: Readonly<Partial<Record<number, Identity>>>
  branch?: string
}

const lessons: readonly Lesson[] = [
  {
    id: 'methane-first-chlorination', title: '甲烷单氯代净式',
    expression: 'CH₄(g) + Cl₂(g) → CH₃Cl(g) + HCl(g)',
    evidence: [organic('methane-first-chlorination', '10-2-preparing-alkyl-halides-from-alkanes-radical-halogenation',
      '图 10.2，甲烷自由基氯代的 overall reaction')],
    bonds: '净替换一个 C–H 键为 C–Cl 键，氢和另一氯组成 H–Cl。',
    conditions: '自由基氯代的第一取代阶段，指定产物为氯甲烷。',
    boundary: '只列第一取代的净计量。继续取代和链反应各步需要另行表达。',
    seeds: ['v3-seed-f-01'],
  },
  {
    id: 'ethene-dibromination', title: '乙烯加成生成 1,2-二溴乙烷',
    expression: 'C₂H₄ + Br₂ → C₂H₄Br₂',
    evidence: [organic('ethylene-bromination', '10-8-oxidation-and-reduction-in-organic-chemistry',
      '乙烯与 Br₂ 生成 1,2-dibromoethane 的结构反应图')],
    bonds: 'C=C 的键级净降为单键，两个相邻碳各形成一个 C–Br 键。',
    conditions: '取教材中生成邻二溴化物的加成条件。',
    boundary: '保留 1,2-连接关系。在水参与竞争加成的体系可能出现溴醇，不能直接沿用此净式。',
    seeds: ['v3-seed-f-03'],
  },
  {
    id: 'ethene-ethanol-hydration', title: '乙烯水合与乙醇分子内脱水',
    expression: 'C₂H₄ + H₂O ⇌ C₂H₆O',
    evidence: [organic('ethanol-alkene-water', '6-1-kinds-of-organic-reactions', 'Elimination 小节乙醇 ⇌ 乙烯与水的结构式')],
    bonds: '水合净生成 C–O、C–H 键，C=C 降为单键。逆向脱水恢复 C=C。',
    conditions: '教材的酸催化水合／分子内脱水平衡。',
    boundary: '正逆式共享一条净计量。相态、反应走势和竞争分子间脱水随体系变化。',
    seeds: ['v3-seed-f-05', 'v3-seed-f-10'],
  },
  {
    id: 'sn2-bromobutane-inversion', title: '(S)-2-溴丁烷取代生成 (R)-丁-2-醇',
    expression: 'C₄H₉Br + OH⁻(aq) → C₄H₁₀O + Br⁻(aq)', left: { 0: chiralBromobutane }, right: { 0: chiralButanol },
    evidence: [organic('sn2-bromobutane-inversion', '11-2-the-sn2-reaction',
      'SN2 概述中的 (S)-2-bromobutane → (R)-2-butanol 立体反应图')],
    bonds: '第二碳的 C–Br 换成 C–O，同时该立体中心发生构型反转。',
    conditions: '采用教材给定的双分子亲核取代这一分支。',
    boundary: '固定了两端的 S/R 结构。其他取代、消去或不同底物不由此记录预测。',
    advanced: true,
  },
  {
    id: 'e2-bromobutane-but-2-ene', title: '2-溴丁烷消去至丁-2-烯的支路',
    expression: 'C₄H₉Br + C₂H₅O⁻ → C₄H₈ + Br⁻ + C₂H₆O',
    evidence: [organic('e2-bromobutane', '11-7-elimination-reactions-zaitsevs-rule',
      'Zaitsev 规则下，乙氧基条件中 2-bromobutane 形成 2-butene 和 1-butene 的结构图')],
    bonds: '发生 C–Br 和相邻 C–H 的净移除，在第二、第三碳之间建立双键。',
    conditions: '取教材的乙氧基促进消去模型，展示内部双键支路。乙醇和溴离子纳入净计量。',
    boundary: '来源还给出丁-1-烯支路。此处不假设丁-2-烯是唯一产品，也不指定 E/Z 比。',
    advanced: true,
  },
  {
    id: 'ethyl-acetate-fischer', title: '乙酸乙酯的酯化与酸性水解',
    expression: 'C₂H₄O₂ + C₂H₆O ⇌ C₄H₈O₂ + H₂O',
    evidence: [{
      id: 'os-chem2e-ethyl-acetate-fischer', title: 'OpenStax Chemistry 2e §20.3',
      url: 'https://openstax.org/books/chemistry-2e/pages/20-3-aldehydes-ketones-carboxylic-acids-and-esters',
      locator: 'Esters 小节乙酸与乙醇生成 ethyl acetate 的结构反应图', kind: 'textbook',
    }],
    bonds: '形成乙酰基与乙氧基的 C(=O)–O 连接；逆向反应分开这两个结构片段。',
    conditions: '教材的可逆酯化／酸性水解，酸只作为催化背景。',
    boundary: '水解作为同一净式的逆向，计数一次。实际平衡转化率随体系组成变化。',
    seeds: ['v3-seed-f-20'],
  },
  {
    id: 'ethyl-propanoate-saponification', title: '丙酸乙酯碱性水解生成丙酸根',
    expression: 'C₅H₁₀O₂(aq) + OH⁻(aq) → C₃H₅O₂⁻(aq) + C₂H₆O(aq)',
    evidence: [organic('ethyl-propanoate-saponification', '21-6-chemistry-of-esters',
      '图 21.8 后 ethyl propanoate 的同位素证据及分开的酸化步骤')],
    bonds: '切开酰基碳与乙氧基氧之间的键。教材同位素示例确认该乙氧基氧进入乙醇。',
    conditions: '碱性水相的皂化，取酸化处理之前的丙酸根产物。',
    boundary: '该净式消耗 OH⁻，与酸催化酯化逆向的酸性水解分别建模。',
    advanced: true,
  },
  {
    id: 'benzene-aromatic-bromination', title: '苯的芳香溴取代',
    expression: 'C₆H₆ + Br₂ → C₆H₅Br + HBr',
    evidence: [organic('benzene-aromatic-bromination', '16-1-electrophilic-aromatic-substitution-reactions-bromination',
      '图 16.3 的溴苯和 HBr 净生成，催化物种在总式抵消')],
    bonds: '芳香环的一个 C–H 被 C–Br 替代，净产物保持芳香环连接。',
    conditions: '教材的芳香亲电取代情境。',
    boundary: '本条只列净式；过程中的芳香性变化和催化配位未建模。',
    seeds: ['v3-seed-f-23'],
  },
  {
    id: 'ethanal-aldol-condensation', title: '乙醛羟醛缩合的净式',
    expression: '2 C₂H₄O → C₄H₆O + H₂O',
    evidence: [organic('ethanal-aldol-condensation', '23-3-dehydration-of-aldol-products-synthesis-of-enones',
      '乙醛二分子先形成羟醛、再脱水得到 2-butenal 的反应图')],
    bonds: '两份乙醛之间净形成新的 C–C 键，脱水后得到与醛基共轭的 C=C。',
    conditions: '来源给定可发生缩合并进一步脱水的反应环境。',
    boundary: '初始羟醛加成与后续脱水合写一条净式。丁-2-烯醛几何异构体未细分。',
    advanced: true,
  },
  {
    id: 'ethyl-acetate-claisen', title: '乙酸乙酯的克莱森缩合',
    expression: '2 C₄H₈O₂ → C₆H₁₀O₃ + C₂H₆O',
    evidence: [organic('ethyl-acetate-claisen', '23-7-the-claisen-condensation-reaction',
      '两份 ethyl acetate 形成 ethyl acetoacetate 和 ethanol 的反应图')],
    bonds: '两酯之间净接成 C–C 键，形成 β-羰基酯骨架，并释放乙醇。',
    conditions: '教材的克莱森缩合总计量，按处理后中性产物入账。',
    boundary: '来源含酸碱处理形成／恢复不同质子化态。净式不表示无需这些背景即可发生。',
    advanced: true,
  },
  {
    id: 'benzaldehyde-cannizzaro', title: '苯甲醛的歧化',
    expression: '2 C₇H₆O + OH⁻(aq) → C₇H₅O₂⁻(aq) + C₇H₈O',
    evidence: [organic('benzaldehyde-cannizzaro', '19-12-biological-reductions',
      'Cannizzaro 段苯甲醛形成苄醇与苯甲酸的图，水相形态在末端酸化前为苯甲酸根')],
    bonds: '两份苯甲醛分别净变成苯甲酸根和苯甲醇，碳骨架各自保留。',
    conditions: '按无 α-氢的苯甲醛发生碱性歧化，并取末端酸化之前的状态。',
    boundary: '这是净结构对照，未将氢化物中间交换画成自由水相离子。',
    advanced: true,
  },
  {
    id: 'oxirane-hydrolysis', title: '环氧乙烷开环形成乙二醇',
    expression: 'C₂H₄O + H₂O(l) → C₂H₆O₂', left: { 0: epoxide },
    evidence: [
      organic('ethylene-glycol-hydrolysis', '8-7-oxidation-of-alkenes-epoxidation-and-hydroxylation',
        '乙烯环氧化之后水解制 ethylene glycol 的说明'),
      organic('epoxide-opening-with-water', '18-5-reactions-of-epoxides-ring-opening',
        '酸性水相中环氧化合物开环形成邻二醇的小节'),
    ],
    bonds: '打开三元 C–O–C 环的一个 C–O 键，并在相邻两个碳上得到羟基。',
    conditions: '以水为参与物的酸催化环氧化物开环。',
    boundary: '底物是环氧乙烷，同分子式的乙醛另有结构 ID；净式只给水解阶段。',
    advanced: true,
  },
  {
    id: 'diels-alder-cyclohexene', title: '1,3-丁二烯与乙烯的环加成计量',
    expression: 'C₄H₆ + C₂H₄ → C₆H₁₀',
    evidence: [organic('diels-alder-butadiene-ethylene', '14-4-the-diels-alder-cycloaddition-reaction',
      '图 14.8 的 1,3-butadiene 与 ethene 形成 cyclohexene 示例')],
    bonds: '新建两条 C–C 键闭合六元环，产物保留一条 C=C。',
    conditions: '教材的形式双烯环加成例，反应对为顺式构象的共轭双烯和乙烯。',
    boundary: '乙烯是未活化的烯烃，不能按此结构图推定实际体系的容易程度或收率。',
    advanced: true,
  },
  {
    id: 'sucrose-hydrolysis-distinct-sugars', title: '蔗糖水解为 D-葡萄糖与 D-果糖',
    expression: 'C₁₂H₂₂O₁₁(aq) + H₂O(l) → C₆H₁₂O₆(aq) + C₆H₁₂O₆(aq)',
    right: { 0: glucose, 1: fructose },
    evidence: [organic('sucrose-hydrolysis', '25-8-disaccharides', 'Sucrose 小节的两个独立水解产物与 C1–O–C2 糖苷连接图')],
    bonds: '裂解葡萄糖端 C1 与果糖端 C2 的糖苷连接。两种产物分别属于醛糖骨架和酮糖骨架。',
    conditions: '蔗糖水解总计量，每份蔗糖对应两种单糖各一份。',
    boundary: '两种单糖的 SMILES 为用于辨别骨架和构型的开链代表结构，真实水相含环状及开链物种。',
    seeds: ['v3-seed-f-34'],
  },
]

function identified(term: ReturnType<typeof parseEquation>['reactants'][number], override?: Identity): OrganicStructureTerm {
  const identity = override ?? species[term.formula]
  if (!identity) throw new Error('有机反应结构未登记：' + term.formula)
  return {
    ...term, speciesId: identity.id, nameZh: identity.name, displayFormula: identity.display,
    structureId: identity.structureId, smiles: identity.smiles,
  }
}

export const reviewedOrganicStructure: OrganicStructureRecord[] = lessons.map((lesson) => {
  const equation = parseEquation(lesson.expression)
  const hasAllPhases = [...equation.reactants, ...equation.products].every((term) => term.phase)
  return {
    id: 'rx-reviewed-' + lesson.id, titleZh: lesson.title, revision: 1,
    aliases: [lesson.expression],
    reactants: equation.reactants.map((term, index) => identified(term, lesson.left?.[index])),
    products: equation.products.map((term, index) => identified(term, lesson.right?.[index])),
    reversible: equation.reversible, modelKind: 'bond_mapping', conditions: [lesson.conditions], sources: lesson.evidence,
    limitations: hasAllPhases ? [lesson.boundary]
      : [lesson.boundary, '部分物态依赖具体反应环境，教材结构示例未指定的参与物保留空白。'],
    phenomenon: lesson.bonds, topics: ['organic', 'functional-groups'],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' }, scope: lesson.advanced ? 'advanced_reference' : 'classroom_core',
  }
})

export const supersededOrganicStructureSeeds = new Set(lessons.flatMap(({ seeds }) => seeds ?? []))
