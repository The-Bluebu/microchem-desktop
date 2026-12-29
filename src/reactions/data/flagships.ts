import type { ReactionRecord, Term } from '../core'
import { dimerSource, dimerThermochemistry } from './nitrogen-dimer-evidence'
import type { SimulationParameters } from '../simulation/model'

export type SceneKind = 'precipitation' | 'neutralization' | 'iron-redox' | 'ferrous-hydroxide-oxidation' | 'bond-mapping' | 'water-mapping' | 'calcite-mass' | 'silver-exchange' | 'barium-sulfate-phase' | 'fluorite-phase' | 'lead-iodide-phase' | 'manganese-sulfide-phase' | 'silver-ammonia-complexation' | 'magnesium-hydroxide-ammonium' | 'alkaline-zinc-manganese-carrier' | 'galvanic' | 'equilibrium' | 'ammonia-equilibrium' | 'net-model' | 'acidic-permanganate-iron' | 'ethanol-to-ethanal' | 'acetic-acid-dilution' | 'phosphate-titration' | 'ester-addition' | 'ammonia-buffer-dosing' | 'weak-acid-titration' | 'limewater-carbon-sweep' | 'aluminum-amphoteric-sweep' | 'aniline-dilution' | 'methylamine-acid' | 'dimethylamine-salt' | 'nacl-hydration' | 'iron-copper-displacement' | 'copper-silver-cell-net'

export interface Flagship {
  kind: SceneKind
  reaction: ReactionRecord
  teaching: string
  misconception: string
  template: string
  defaultParameters?: Readonly<SimulationParameters>
  quantityUnit?: 'µmol'
  amountLabels?: readonly [string, string?]
  /** Upper bounds for the two µmol inputs; defaults to 4 each in the player. */
  amountMax?: readonly [number, number?]
}

const openstax = 'https://openstax.org/books/chemistry-2e/pages/'
const reactionClassification = openstax + '4-2-classifying-chemical-reactions'
const aqueous = (speciesId: string, formula: string, coefficient = 1): Term => ({ speciesId, formula, coefficient, phase: 'aq' })
const solid = (speciesId: string, formula: string, coefficient = 1): Term => ({ speciesId, formula, coefficient, phase: 's' })
const liquid = (speciesId: string, formula: string, coefficient = 1): Term => ({ speciesId, formula, coefficient, phase: 'l' })
const gas = (speciesId: string, formula: string, coefficient = 1): Term => ({ speciesId, formula, coefficient, phase: 'g' })
const review = { evidence: 'source-reviewed', teacher: 'unreviewed' } as const

export const flagships: Flagship[] = [
  {
    kind: 'precipitation',
    reaction: {
      id: 'rx-agcl-precipitation', revision: 1, titleZh: '氯化银沉淀',
      aliases: ['AgCl', '银离子', '氯离子', '白色沉淀', '硝酸银'],
      reactants: [aqueous('silver-ion', 'Ag⁺'), aqueous('chloride', 'Cl⁻')],
      products: [solid('silver-chloride', 'AgCl')],
      conditions: ['水溶液中，离子积高于溶度积'],
      topics: ['ion-reactions', 'precipitation', 'aqueous-equilibrium'], modelKind: 'particle_illustration',
      phenomenon: '局部形成白色固体，示意随反应进度聚集。',
      limitations: ['课堂净计量模型。忽略沉淀后仍溶解的离子与活度效应。', '采样粒子与路径表示定性过程。'],
      equationVariants: ['AgNO₃(aq) + NaCl(aq) → AgCl(s) + NaNO₃(aq)'],
      sources: [{ id: 'os42-agcl', title: 'OpenStax Chemistry 2e · 4.2 沉淀反应', url: reactionClassification, locator: 'Precipitation Reactions：AgNO₃/NaCl 的分子式和净离子式' }],
      reviewState: review,
    },
    teaching: '改变两种离子的初始量。先预测哪种离子会剩余，再拖动进度核对。',
    misconception: 'Na⁺ 和 NO₃⁻ 留在溶液中。动画突出净式中的物种。',
    template: '局部团簇与沉淀生成',
  },
  {
    kind: 'neutralization',
    reaction: {
      id: 'rx-strong-neutralization', revision: 1, titleZh: '强酸与强碱中和',
      aliases: ['盐酸', '氢氧化钠', '中和', '酸碱', 'HCl', 'NaOH'],
      reactants: [aqueous('hydronium', 'H₃O⁺'), aqueous('hydroxide', 'OH⁻')],
      products: [liquid('water', 'H₂O', 2)],
      conditions: ['稀水溶液；强酸、强碱按完全电离处理'],
      topics: ['ion-reactions', 'aqueous-equilibrium'], modelKind: 'particle_illustration',
      equationVariants: ['H⁺(aq) + OH⁻(aq) → H₂O(l)'],
      phenomenon: '改变酸碱相对物质的量，观察净消耗与过量组分。',
      limitations: ['用水合质子的写法守恒。产水栏为净式生成量，不计溶剂储量。', '未引入体积、活度和温度，不显示 pH。'],
      sources: [{ id: 'os42-acid-base', title: 'OpenStax Chemistry 2e · 4.2 酸碱反应', url: reactionClassification, locator: 'Acid–Base Reactions：水合氢离子、强酸强碱和中和' }],
      reviewState: review,
    },
    teaching: '把酸的物质的量调到高于碱的物质的量，预测并核对过量组分。',
    misconception: '水合氢离子写法与 H⁺ 教材简式的计量一致，式中水的系数不同。',
    template: '溶液混合与净粒子变化',
  },
  {
    kind: 'iron-redox',
    reaction: {
      id: 'rx-iron-comproportionation', revision: 1, titleZh: '铁与铁(Ⅲ)离子归中',
      aliases: ['亚铁', '三价铁', '归中', '氧化还原', 'Fe2+', 'Fe3+'],
      reactants: [solid('iron-metal', 'Fe'), aqueous('ferric', 'Fe³⁺', 2)],
      products: [aqueous('ferrous', 'Fe²⁺', 3)],
      conditions: ['理想水溶液电子计量；酸性抑制水解与沉淀'],
      topics: ['redox', 'elements'], modelKind: 'stoichiometry',
      phenomenon: '金属铁减少；三价铁组分消耗，二价铁组分增加。',
      limitations: ['按两条半反应合并的机理无关净式；实际颜色会受配位、pH 和浓度影响。'],
      sources: [{ id: 'os173-iron', title: 'OpenStax Chemistry 2e · 17.3 铁的标准还原电势', url: openstax + '17-3-electrode-and-cell-potentials', locator: 'Selected Standard Reduction Potentials：Fe³⁺/Fe²⁺ 与 Fe²⁺/Fe；两半式配平相加' }],
      reviewState: review,
    },
    teaching: '按 1 个铁原子失去 2 个电子的计量，预测需要多少 Fe³⁺。',
    misconception: 'Fe²⁺ 可来自不同初始物种。溶液画布中的价态变化不绘成自由电子在水中移动。',
    template: '氧化态和电子账目',
  },
  {
    kind: 'bond-mapping',
    reaction: {
      id: 'rx-ethene-hydrogenation', revision: 1, titleZh: '乙烯催化加氢',
      aliases: ['乙烯', '乙烷', '加成', '烯烃', '双键', 'C2H4'],
      reactants: [{ ...gas('ethene', 'C₂H₄'), displayFormula: 'CH₂=CH₂' }, gas('hydrogen', 'H₂')],
      products: [{ ...gas('ethane', 'C₂H₆'), displayFormula: 'CH₃CH₃' }],
      conditions: ['可催化加氢的理想教学条件'],
      topics: ['organic', 'organic-reactions', 'bonding'], modelKind: 'bond_mapping',
      phenomenon: 'C=C 变为 C–C，每个碳新增一个 C–H 键。',
      limitations: ['同一原子 ID 上的净键变化。路径和过渡仅便于前后对照，未建模催化表面、能垒或中间体。'],
      sources: [{ id: 'os86-hydrogenation', title: 'OpenStax Organic Chemistry · 8.6 烯烃加氢', url: 'https://openstax.org/books/organic-chemistry/pages/8-6-reduction-of-alkenes-hydrogenation', locator: 'Reduction of Alkenes: Hydrogenation，alkene → alkane 的净键变化' }],
      reviewState: review,
    },
    teaching: '点选分子式，追踪两个新增的氢原子和双键阶数变化。',
    misconception: '连线淡入和淡出表达净结构差异。催化表面的真实途径需要另外的机理证据。',
    template: '原子映射与连续键序过渡',
  },
  {
    kind: 'galvanic',
    reaction: {
      id: 'rx-zinc-copper-cell', revision: 1, titleZh: '锌铜原电池与盐桥',
      aliases: ['原电池', '丹尼尔电池', '盐桥', '电子流', '锌', '铜'],
      reactants: [solid('zinc-metal', 'Zn'), aqueous('cupric', 'Cu²⁺')],
      products: [aqueous('zinc-ion', 'Zn²⁺'), solid('copper-metal', 'Cu')],
      conditions: ['概念模型：外电路闭合、惰性盐桥连通两个半电池'],
      topics: ['electrochemistry', 'redox'], modelKind: 'electrochemical',
      phenomenon: '锌端失电子、铜端得电子；补偿性阴离子移向锌端、阳离子移向铜端。',
      limitations: ['只显示迁移方向和理论电子计量。未计算电压、电流、实际运输速率或极化。'],
      sources: [
        { id: 'os172-cell', title: 'OpenStax Chemistry 2e · 17.2 原电池', url: openstax + '17-2-galvanic-cells', locator: 'Galvanic Cells：外电路、两个半电池与惰性盐桥电荷补偿' },
        { id: 'os173-zn-cu', title: 'OpenStax Chemistry 2e · 17.3 锌／铜半式', url: openstax + '17-3-electrode-and-cell-potentials', locator: '标准电极电势表 Zn²⁺/Zn 和 Cu²⁺/Cu' },
      ],
      reviewState: review,
    },
    teaching: '先预测电子和两类盐桥离子的方向，再切换到符号层核对相应半反应。',
    misconception: '外电路传递电子，盐桥传递离子。两条路线承担不同的电荷迁移。',
    template: '双半电池、电极及迁移示意',
  },
  {
    kind: 'equilibrium',
    reaction: {
      id: 'rx-no2-dimer-equilibrium', revision: 1, titleZh: 'NO₂／N₂O₄ 理想平衡',
      aliases: ['二氧化氮', '四氧化二氮', '平衡常数', '反应商', '转化率', 'NO2', 'N2O4'],
      reactants: [gas('nitrogen-dioxide', 'NO₂', 2)],
      products: [gas('dinitrogen-tetroxide', 'N₂O₄')],
      conditions: ['固定体积；以 c/c° 近似活度，c°=1 mol/L。K 和体积为课堂参数。'],
      reversible: true, topics: ['equilibrium'], modelKind: 'equilibrium',
      phenomenon: '二氧化氮比例下降时颜色变浅；显示同一进度下的反应商和计算平衡。',
      limitations: ['理想浓度近似。所设 K 和推进曲线不提供实际气体实验温度、速率或视觉定量。'],
      sources: [
        { id: 'os132-no2', title: 'OpenStax Chemistry 2e · 13.2 平衡常数', url: openstax + '13-2-equilibrium-constants', locator: 'NO₂ 二聚平衡和浓度表达式' },
        dimerSource, dimerThermochemistry.monomer.source, dimerThermochemistry.dimer.source,
      ],
      reviewState: review,
    },
    teaching: '改变 K 或容器体积，观察最终二聚程度。播放速度只改变画面节奏。',
    misconception: '播放到结束只表示到达模型求出的平衡。动画没有假定实际到达平衡的时间。',
    template: '理想平衡解与反应商',
  },
]
