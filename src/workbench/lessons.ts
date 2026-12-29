import { cellDefinitions } from './cells'
import { organicStructures } from './organic'
import { packingFacts } from './rules'
import { AssessmentRubricSchema, ReasoningLessonSchema, TeachingScenarioBindingSchema, TeachingScenarioSchema, type AssessmentRubric, type ModelAction, type ReasoningLesson, type TeachingScenario, type WorkbenchModule } from './schema'

export const moduleInfo: Record<WorkbenchModule, { title: string; short: string; question: string; accent: string }> = {
  'molecular-geometry': { title: '分子空间结构推演器', short: 'VSEPR', question: '从电子域怎样推出构型、键角与极性？', accent: '#7256a6' },
  'unit-cell': { title: '晶胞拆解器', short: '晶胞', question: '角点粒子究竟应该算几个？', accent: '#2278a5' },
  'crystal-packing': { title: '晶体堆积模拟器', short: '堆积', question: '第二层到底压在哪里？', accent: '#b36a2e' },
  'organic-geometry': { title: '有机空间几何分析器', short: '有机', question: '“当前共面”和“一定共面”有何不同？', accent: '#b44358' },
  'structure-property': { title: '结构—性质因果图', short: '因果', question: '宏观性质怎样由有条件的结构证据支持？', accent: '#268064' },
}

type CourseLink = { lessonId: string | null; assessmentId: string | null; courseStatus: 'complete-course' | 'exploration-only' | 'pending-review' | 'out-of-scope' }
const explore: CourseLink = { lessonId: null, assessmentId: null, courseStatus: 'exploration-only' }
const linked = (lessonId: string, assessmentId: string): CourseLink => ({ lessonId, assessmentId, courseStatus: 'pending-review' })
const meta = { schemaVersion: '5.0.0' as const, version: '5.0.0', reviewStatus: 'pending-review' as const, sourceNotes: ['内置确定性结构数据 v5.0.0；高中化学常用教学模型。'], boundaryNotes: ['未获真实化学教师签署，保持待审核；超出列明范围不自动作结论。'] }

const vsepr = (id: string, title: string, formula: string, centralAtom: string, valenceElectrons: number, bondingDomains: number, lonePairs: number, electronGeometry: string, molecularGeometry: string, idealAngle: string, polar: boolean, multipleBondDomains = 0, link: CourseLink = explore): TeachingScenario => TeachingScenarioSchema.parse({
  ...meta, ...link, id, title, type: 'vsepr', rendererId: 'vsepr-3d', formula, centralAtom, valenceElectrons, bondingDomains, lonePairs, multipleBondDomains, netCharge: 0, electronGeometry, molecularGeometry, idealAngle, polar,
  atomIds: [centralAtom.toLowerCase(), ...Array.from({ length: bondingDomains }, (_, index) => `${formula.includes('Cl') ? 'cl' : formula.includes('F') ? 'f' : formula.includes('O') ? 'o' : 'h'}${index + 1}`)],
  bondIds: Array.from({ length: bondingDomains }, (_, index) => `${centralAtom.toLowerCase()}-bond-${index + 1}`), structureRef: `builtin:${id}:coordinates-v1`,
})
const cell = (id: string, title: string, lattice: keyof typeof cellDefinitions, link: CourseLink = explore): TeachingScenario => TeachingScenarioSchema.parse({ ...meta, ...link, id, title, type: 'unit-cell', rendererId: 'unit-cell-3d', ...cellDefinitions[lattice], modelKind: 'deterministic-teaching', structureSourceVersion: ['CaF2', 'ZnS'].includes(lattice) ? 'cell-sites-feedback-1' : 'cell-sites-5.0.0', sourceNotes: lattice === 'CaF2' ? ['AFLOW AB2_cF12_225_a_c-001；https://aflow.org/p/AB2_cF12_225_a_c-001/；常规立方教学坐标'] : lattice === 'ZnS' ? ['AFLOW AB_cF8_216_a_c-001；https://aflow.org/p/AB_cF8_216_a_c-001/；S 位于 4a，Zn 位于 4c，常规立方教学坐标'] : meta.sourceNotes })
const packing = (kind: 'SC' | 'BCC' | 'FCC' | 'HCP', link: CourseLink = explore): TeachingScenario => TeachingScenarioSchema.parse({ ...meta, ...link, id: `packing-${kind.toLowerCase()}`, title: `${kind} 逐层堆积`, type: 'packing', rendererId: 'packing-3d', packing: kind, ...packingFacts[kind] })
const organic = (id: string, structureName: string, formula: string, link: CourseLink = explore): TeachingScenario => {
  const structure = organicStructures[id]!
  return TeachingScenarioSchema.parse({ ...meta, ...link, id, title: `${structureName}空间约束`, type: 'organic-geometry', rendererId: 'organic-3d', formula, structureName,
    atoms: structure.atomData.map(a => a.id), bonds: structure.bondData.map(b => b.id), structure,
    guaranteedPlanar: structure.planarGroups[0] ?? [], guaranteedCollinear: structure.collinearGroups[0] ?? [],
    rotatableBonds: structure.bondData.filter(b => b.rotatable).map(b => b.id), lockedBonds: structure.bondData.filter(b => !b.rotatable).map(b => b.id),
    ruleResult: ['organic-butadiene', 'organic-toluene', 'organic-cis-trans'].includes(id) ? 'not-guaranteed' : 'guaranteed', structureRef: `builtin:${id}:feedback-1`, sourceNotes: [structure.coordinateSource], boundaryNotes: [structure.teachingNote, '一定：仅在理想教学模型及允许变化范围内；不否认真实分子振动。待教师审核。'] })
}

const propertyGraphs = {
  water: {
    nodes: [
      { id: 'bond-polarity', claim: 'O—H 键有极性', evidence: 'O 与 H 的电负性不同', scope: '单个 O—H 共价键', linkedModelSelection: ['bond-o1-h1a', 'bond-o1-h1b'] },
      { id: 'dipole-result', claim: '键偶极不抵消', evidence: 'V 形几何使两个矢量合成非零', scope: '孤立 H₂O 分子的定性模型', linkedModelSelection: ['o1', 'h1a', 'h1b'] },
      { id: 'molecular-polarity', claim: 'H₂O 是极性分子', evidence: '分子偶极矩不为零', scope: '孤立分子的定性判断', linkedModelSelection: ['o1', 'h1a', 'h1b'] },
      { id: 'hydrogen-bond', claim: '水分子之间可形成氢键', evidence: '供体 O—H 指向另一分子 O 的孤电子对', scope: '分子间作用；不是分子内 O—H 共价键', linkedModelSelection: ['h1b', 'o2', 'lp-o2', 'hydrogen-bond'] },
      { id: 'boiling-point', claim: '同族氢化物比较时沸点异常偏高', evidence: '汽化需在相近外压下克服较强分子间作用', scope: '相近外压、同族氢化物、沸点的定性比较', linkedModelSelection: ['hydrogen-bond'] },
    ],
    edges: [
      { id: 'w-e1', from: 'bond-polarity', to: 'dipole-result', relation: 'supports' as const, label: '提供局部键偶极' },
      { id: 'w-e2', from: 'dipole-result', to: 'molecular-polarity', relation: 'causes' as const, label: '矢量合成不为零' },
      { id: 'w-e3', from: 'molecular-polarity', to: 'hydrogen-bond', relation: 'supports' as const, label: '仍须同时满足 O—H 和受体孤对条件' },
      { id: 'w-e4', from: 'hydrogen-bond', to: 'boiling-point', relation: 'supports' as const, label: '汽化与指定比较条件' },
    ],
  },
  compare: {
    nodes: [
      { id: 'structure-unit', claim: '结构单元不同', evidence: 'NaCl 晶体中是离子；典型分子晶体中是分子', scope: '理想 NaCl 与选定分子晶体', linkedModelSelection: ['nacl-lattice', 'molecular-units'] },
      { id: 'interaction', claim: '粒子间作用类型不同', evidence: '离子间静电作用与分子间作用不能混同', scope: '定性比较，不表示任意个例的绝对排序', linkedModelSelection: ['ionic-links', 'intermolecular-links'] },
      { id: 'properties', claim: '熔点与导电条件不同', evidence: 'NaCl 固态离子不可自由迁移，熔融或水溶液中可迁移', scope: '须写明温度、物态、压力和比较对象', linkedModelSelection: ['mobile-ions'] },
    ],
    edges: [{ id: 'c-e1', from: 'structure-unit', to: 'interaction', relation: 'causes' as const, label: '决定主要作用类型' }, { id: 'c-e2', from: 'interaction', to: 'properties', relation: 'supports' as const, label: '在相同测试条件下解释趋势' }],
  },
}
const property = (id: string, title: string, graph: typeof propertyGraphs.water | typeof propertyGraphs.compare, conditions: string[], rendererId: 'water-property' | 'ionic-molecular-property', atoms: string[], bonds: string[], link: CourseLink = explore): TeachingScenario => TeachingScenarioSchema.parse({ ...meta, ...link, id, title, type: 'structure-property', rendererId, comparisonConditions: conditions, graph, atomIds: atoms, bondIds: bonds })

export const scenarios: TeachingScenario[] = [
  vsepr('vsepr-ch4', 'CH₄：正四面体', 'CH₄', 'C', 8, 4, 0, '四面体', '正四面体', '109.5°', false),
  vsepr('vsepr-nh3', 'NH₃：从孤电子对到极性', 'NH₃', 'N', 8, 3, 1, '四面体', '三角锥', '约 107°', true, 0, linked('lesson-nh3-polarity', 'assessment-nh3-v1')),
  vsepr('vsepr-h2o', 'H₂O：V 形与分子极性', 'H₂O', 'O', 8, 2, 2, '四面体', 'V 形', '约 104.5°', true),
  vsepr('vsepr-co2', 'CO₂：线形与偶极抵消', 'CO₂', 'C', 16, 2, 0, '线形', '线形', '180°', false, 2),
  vsepr('vsepr-bf3', 'BF₃：平面三角形', 'BF₃', 'B', 24, 3, 0, '平面三角形', '平面三角形', '120°', false),
  vsepr('vsepr-pcl5', 'PCl₅：三角双锥', 'PCl₅', 'P', 40, 5, 0, '三角双锥', '三角双锥', '90°、120°、180°', false),
  vsepr('vsepr-sf6', 'SF₆：八面体', 'SF₆', 'S', 48, 6, 0, '八面体', '八面体', '90°、180°', false),
  cell('cell-sc', '简单立方完整常规晶胞', 'SC'), cell('cell-bcc', '体心立方完整常规晶胞', 'BCC'), cell('cell-fcc', '面心立方完整常规晶胞', 'FCC'), cell('cell-cscl', 'CsCl 完整常规晶胞', 'CsCl'),
  cell('cell-nacl', 'NaCl 完整常规晶胞拆解', 'NaCl', linked('lesson-nacl-cell', 'assessment-nacl-v1')), cell('cell-diamond', '金刚石完整常规立方晶胞', 'diamond'),
  cell('cell-caf2', 'CaF₂ 萤石型常规晶胞', 'CaF2'), cell('cell-zns', 'ZnS 立方闪锌矿型常规晶胞', 'ZnS'),
  packing('SC'), packing('BCC'), packing('FCC', linked('lesson-fcc-packing', 'assessment-fcc-v1')), packing('HCP'),
  organic('organic-ethene', '乙烯', 'C₂H₄'),
  organic('organic-ethyne', '乙炔', 'C₂H₂'),
  organic('organic-benzene', '苯', 'C₆H₆'),
  organic('organic-butadiene', '1,3-丁二烯', 'C₄H₆', linked('lesson-butadiene-planarity', 'assessment-butadiene-v1')),
  organic('organic-toluene', '甲苯', 'C₇H₈'),
  organic('organic-cis-trans', '顺/反-2-丁烯', 'C₄H₈'),
  property('property-h2o', 'H₂O：从结构到沸点', propertyGraphs.water, ['与同族氢化物在相近外压下比较', '区分分子内共价键和分子间氢键', '仅作定性趋势解释'], 'water-property', ['o1', 'h1a', 'h1b', 'o2', 'h2a', 'h2b', 'lp-o2', 'hydrogen-bond'], ['bond-o1-h1a', 'bond-o1-h1b', 'bond-o2-h2a', 'bond-o2-h2b', 'hydrogen-bond'], linked('lesson-h2o-properties', 'assessment-h2o-v1')),
  property('property-nacl-molecular', 'NaCl 与分子晶体比较', propertyGraphs.compare, ['明确比较对象、温度、物态与压力', '固态 NaCl 不导电；熔融态或水溶液在相应条件下导电', '不把趋势写成无条件绝对定律'], 'ionic-molecular-property', ['nacl-lattice', 'molecular-units', 'mobile-ions'], ['ionic-links', 'intermolecular-links']),
]

const option = (value: string, label = value) => ({ value, label })
function rubric(id: string, label: string, choices: Array<{ value: string; label: string }>, correct: string, partial: string[], errorCategory: 'observation' | 'model-selection' | 'rule-application' | 'conclusion', misconceptionId: string, answerSummary: string): AssessmentRubric {
  return AssessmentRubricSchema.parse({ version: '5.0.0', fields: [{ id, label, type: 'single', options: choices, required: true }], fieldRules: [{ fieldId: id, correctValues: [correct], equivalentValues: [], partialValues: partial }], errorCategory, misconceptionId, feedback: { correct: '结构化判断与本步证据一致。', partial: `部分正确：请继续核对${label}与证据之间的关系。`, incorrect: `本步错误定位在“${errorCategory === 'observation' ? '观察' : errorCategory === 'model-selection' ? '模型选择' : errorCategory === 'rule-application' ? '规则应用' : '结论'}”，先不要展开标准答案。`, outOfScope: '该回答超出本课自动判定边界，请交由教师复核。' }, hints: ['先读取当前高亮或计数表中的直接证据。', '把证据代入本课声明的规则，不要只看外观。', `最后核对：${answerSummary}`], answerSummary })
}
const misconceptionBase = {
  version: '5.0.0',
  hints: ['先定位当前证据。', '说出正在使用的规则。', '用规则重新连接证据与结论。'] as [string, string, string],
}
export const misconceptionRules: ReasoningLesson['misconceptions'] = [
  { ...misconceptionBase, id: 'mix-domain-molecular', trigger: '把电子域构型直接当成分子构型', studentExplanation: '孤电子对也占电子域方向，但分子构型只描述原子位置。', teacherExplanation: '要求学生先列 AXmEn，再分别报告电子域构型与分子构型。', reviewScenarioId: 'vsepr-nh3', errorCategory: 'model-selection' },
  { ...misconceptionBase, id: 'forget-lone-pair', trigger: '电子域数遗漏孤电子对', studentExplanation: '孤电子对虽然看不到原子，仍占一个电子域。', teacherExplanation: '回到 Lewis 结构逐域计数。', reviewScenarioId: 'vsepr-h2o', errorCategory: 'observation' },
  { ...misconceptionBase, id: 'multiple-bond-domains', trigger: '把多键拆成多个电子域', studentExplanation: '同一对原子间的多键在 VSEPR 中只算一个电子域。', teacherExplanation: '区分键级与电子域计数。', reviewScenarioId: 'vsepr-co2', errorCategory: 'rule-application' },
  { ...misconceptionBase, id: 'current-vs-guaranteed', trigger: '把当前共面当成一定共面', studentExplanation: '相机旋转不改变构象；只凭初始坐标不能证明必然，需检查结构约束及允许的构象变化。', teacherExplanation: '用单键二面角反例检验“必然”。', reviewScenarioId: 'organic-butadiene', errorCategory: 'conclusion' },
  { ...misconceptionBase, id: 'rotation-all-at-once', trigger: '认为单键可旋转就能让任意原子同时共面', studentExplanation: '一个二面角自由度不能保证所有局部约束同时满足。', teacherExplanation: '让学生明确局部平面与全局构象自由度。', reviewScenarioId: 'organic-toluene', errorCategory: 'rule-application' },
  { ...misconceptionBase, id: 'count-visible-spheres', trigger: '直接数晶胞画出的整球', studentExplanation: '边界粒子被相邻晶胞共享，必须按位置均摊。', teacherExplanation: '逐类填写显示数、共享数与有效贡献。', reviewScenarioId: 'cell-nacl', errorCategory: 'rule-application' },
  { ...misconceptionBase, id: 'polarity-means-hbond', trigger: '把分子极性当成形成氢键的充分条件', studentExplanation: '高中判据还需供体 X—H 与邻分子受体孤电子对等结构条件。', teacherExplanation: '将分子极性与氢键条件拆成两个因果节点。', reviewScenarioId: 'property-h2o', errorCategory: 'conclusion' },
  { ...misconceptionBase, id: 'ignore-state-conductivity', trigger: '不写物态就判断离子晶体导电', studentExplanation: '固态离子通常不能自由迁移；熔融或溶液条件不同。', teacherExplanation: '所有导电结论必须附温度、物态和介质。', reviewScenarioId: 'property-nacl-molecular', errorCategory: 'conclusion' },
]

const timings = [6500, 9000, 7000, 8000, 10500, 7500]
function mkStep(id: string, title: string, claim: string, evidence: string, conclusion: string, actions: ModelAction[], assessmentRubric: AssessmentRubric, revealNodes: string[] = [], index = 0): ReasoningLesson['steps'][number] {
  return { id, title, teacherPrompt: `引导学生观察并说明：${title}`, studentPrompt: `先操作模型，再完成结构化判断：${claim}？`, claim, evidence, reasoning: `${evidence}；把这一证据代入本步规则，可得到所述结论。`, conclusion, modelActions: actions, revealNodes, pausePoint: true, expectedObservation: evidence, misconceptionFeedback: [assessmentRubric.feedback.incorrect], assessmentRubric, timing: { lectureMs: timings[index % timings.length]!, discussionMs: 5000 + index * 1000, revealMs: 3000 } }
}
const emptyGraph = { nodes: [], edges: [] }
function lesson(input: Omit<ReasoningLesson, 'schemaVersion' | 'version' | 'gradeChapter' | 'learningObjectives' | 'prerequisites' | 'reviewStatus' | 'reviewer' | 'reviewedAt' | 'reviewedVersion' | 'contentOrigin' | 'sourceNotes' | 'boundaryNotes' | 'stepIds'>): ReasoningLesson {
  return ReasoningLessonSchema.parse({ schemaVersion: '5.0.0', version: '5.0.0', gradeChapter: '高中化学·选择性必修 2（教学适配）', learningObjectives: ['从模型操作与可核查证据建立结构—结论推理链', '在新场景中独立迁移规则'], prerequisites: ['Lewis 结构或晶体基本概念'], reviewStatus: 'pending-review', reviewer: null, reviewedAt: null, reviewedVersion: null, contentOrigin: 'builtin', sourceNotes: ['内置确定性教学规则 v5.0.0'], boundaryNotes: ['待真实化学教师审核；自动判定仅覆盖结构化字段'], ...input, stepIds: input.steps.map((step) => step.id) })
}

const nh3Steps = [
  mkStep('nh3-1', '确认四个电子域', 'N 周围有几个电子域', '3 个成键域与 1 个孤电子对域', '电子域总数为 4，电子域构型为四面体', [{ type: 'showElectronDomains', count: 4, geometry: 'tetrahedral' }, { type: 'showLonePairs', atomId: 'n', count: 1 }], rubric('domains', '电子域数', [option('3'), option('4'), option('5')], '4', ['3'], 'observation', 'forget-lone-pair', '3 + 1 = 4 个电子域'), [], 0),
  mkStep('nh3-2', '区分两种构型', '分子构型是什么', '原子只占据四面体四个方向中的三个', 'NH₃ 分子构型为三角锥，不是正四面体', [{ type: 'setVisibility', target: 'lone-pairs', visible: false }, { type: 'highlightAtoms', atomIds: ['n', 'h1', 'h2', 'h3'], style: 'evidence' }], rubric('shape', '分子构型', [option('tetrahedral', '正四面体'), option('trigonal-pyramidal', '三角锥'), option('trigonal-planar', '平面三角形')], 'trigonal-pyramidal', ['tetrahedral'], 'model-selection', 'mix-domain-molecular', '只看原子位置得到三角锥'), [], 1),
  mkStep('nh3-3', '比较键角', 'H—N—H 键角范围', '孤对—成键对排斥强于成键对—成键对', '键角小于 109.5°，约 107°', [{ type: 'highlightBonds', bondIds: ['n-bond-1', 'n-bond-2'], style: 'current' }], rubric('angle', '键角', [option('107', '约 107°'), option('109.5', '109.5°'), option('120', '120°')], '107', ['109.5'], 'rule-application', 'forget-lone-pair', '孤对压缩后约 107°'), [], 2),
  mkStep('nh3-4', '合成键偶极', '分子是否有极性', '三角锥缺少让三个键偶极完全抵消的对称性', 'NH₃ 是极性分子', [{ type: 'showDipoleVectors', vectors: [[0, 1, 0], [-.7, -.4, .4], [.7, -.4, .4]], showResultant: true }], rubric('polarity', '分子极性', [option('polar', '极性'), option('nonpolar', '非极性')], 'polar', [], 'conclusion', 'mix-domain-molecular', '键偶极合矢量不为零'), [], 3),
]
const cellSteps = [
  mkStep('cell-1', '显示完整常规晶胞', '是否已经显示所有边界和内部位点', 'NaCl 场景含 8 角点、6 面心、12 棱心和 1 体心', '当前是完整常规晶胞，不是局部片段', [{ type: 'replicateCell', dimensions: [1, 1, 1] }], rubric('complete', '模型完整性', [option('complete', '完整常规晶胞'), option('fragment', '局部片段')], 'complete', [], 'observation', 'count-visible-spheres', '模型位点集合与表格逐项一致'), [], 0),
  mkStep('cell-2', '按位置分层拆解', '哪类位置由 8 个晶胞共享', '角点位于 8 个相邻晶胞的公共顶点', '单个角点贡献 1/8', [{ type: 'highlightAtoms', atomIds: ['cl-corner'], style: 'evidence' }], rubric('position', '共享位置', [option('corner', '角点'), option('edge', '棱心'), option('face', '面心')], 'corner', [], 'observation', 'count-visible-spheres', '角点共享数为 8'), [], 1),
  mkStep('cell-3', '扩展为 2×2×2', '复制出的晶胞数', '三个空间方向各复制 2 次', '共得到 2³ = 8 个晶胞', [{ type: 'replicateCell', dimensions: [2, 2, 2] }], rubric('cells', '晶胞数', [option('4'), option('8'), option('16')], '8', ['4'], 'rule-application', 'count-visible-spheres', '2 × 2 × 2 = 8'), [], 2),
  mkStep('cell-4', '逐类计算有效贡献', 'Cl 和 Na 的有效数', 'Cl：8/8 + 6/2；Na：12/4 + 1', 'Cl 4 个、Na 4 个', [{ type: 'isolateCell', isolated: true }], rubric('counts', '有效计数', [option('4:4', 'Cl 4，Na 4'), option('14:13', 'Cl 14，Na 13'), option('1:1', '各 1')], '4:4', ['1:1'], 'rule-application', 'count-visible-spheres', '先算有效数 4:4，再化简比例'), [], 3),
  mkStep('cell-5', '推出化学式', '最简粒子数之比', '4∶4 化简为 1∶1', '化学式为 NaCl', [{ type: 'highlightAtoms', atomIds: ['cl-face', 'na-edge'], style: 'evidence' }], rubric('formula', '化学式', [option('NaCl'), option('Na4Cl4'), option('CsCl')], 'NaCl', ['Na4Cl4'], 'conclusion', 'count-visible-spheres', '晶体化学式写最简整数比 NaCl'), [], 4),
  mkStep('cell-6', '跨边界配位环境', '两类离子的配位数', '最近邻统计包含相邻晶胞中的离子', 'Na⁺ 与 Cl⁻ 的配位数均为 6', [{ type: 'showCoordination', siteId: 'na-body', coordinationNumber: 6 }], rubric('coordination', '配位数', [option('6'), option('8'), option('12')], '6', [], 'rule-application', 'count-visible-spheres', 'NaCl 为 6 配位，并包含跨边界近邻'), [], 5),
]
const packingSteps = [
  mkStep('pack-1', '铺第一层 A', '第二层应落在哪里', '相邻三球围成两类三角形凹位', '第二层选择一类凹位而非正上方', [{ type: 'addPackingLayer', layer: 'A', index: 0 }, { type: 'setCamera', view: 'top' }], rubric('hollow', '第二层落位', [option('hollow', '三球凹位'), option('top', '首层球正上方')], 'hollow', [], 'observation', 'rotation-all-at-once', '第二层球心投影在三球凹位中心'), [], 0),
  mkStep('pack-2', '加入 B 层', '第二层标记', '选择 A 层一类凹位后形成 B 层', '当前层序为 AB', [{ type: 'setVisibility', target: 'hollows', visible: true }, { type: 'addPackingLayer', layer: 'B', index: 1 }], rubric('sequence', '层序', [option('AB'), option('AA'), option('AC')], 'AB', [], 'observation', 'rotation-all-at-once', '第二层是 B'), [], 1),
  mkStep('pack-3', '加入第三层 C', 'FCC 第三层位置', '第三层占另一类尚未占据的凹位', 'ABC 对应立方最密堆积层序', [{ type: 'addPackingLayer', layer: 'C', index: 2 }, { type: 'setCamera', view: 'perspective' }], rubric('third', '第三层', [option('A'), option('B'), option('C')], 'C', ['A'], 'rule-application', 'rotation-all-at-once', 'FCC 第三层是 C；HCP 才回 A'), [], 2),
  mkStep('pack-4', '联系配位与占有率', '最近邻配位数', 'FCC/CCP 每球最近邻为 12，空间占有率约 74.05%', 'FCC 是最密堆积，BCC 不是', [{ type: 'showCoordination', siteId: 'sphere-0', coordinationNumber: 12 }], rubric('coordination', '配位数', [option('6'), option('8'), option('12')], '12', [], 'conclusion', 'rotation-all-at-once', 'FCC 配位数 12'), [], 3),
]
const organicSteps = [
  mkStep('org-1', '识别两个双键局部平面', '双键局部是否必然共面', 'C1=C2 的两碳、直接相连的 H1/H2/H3 及 C3 由理想 sp²/π 键约束共面；另一局部平面可相对转动', '每个 C=C 局部片段一定共面', [{ type: 'markPlanarAtoms', atomIds: ['c1', 'c2', 'c3', 'h1', 'h2', 'h3'], certainty: 'guaranteed' }], rubric('local', '局部共面', [option('guaranteed', '一定共面'), option('current', '只是当前共面')], 'guaranteed', [], 'model-selection', 'current-vs-guaranteed', '双键局部由结构规则保证共面'), [], 0),
  mkStep('org-2', '旋转中间单键', '全分子是否始终共面', 'C2—C3 单键旋转会改变两个局部平面的二面角', '当前坐标共面不等于全分子一定共面', [{ type: 'rotateBond', bondId: 'b-c2-c3', degrees: 35, locked: false }], rubric('global', '全分子共面', [option('not-guaranteed', '不保证'), option('guaranteed', '一定')], 'not-guaranteed', [], 'rule-application', 'current-vs-guaranteed', '中间单键可旋转，因此不保证全体共面'), [], 1),
  mkStep('org-3', '对比双键锁定', 'C=C 能否自由旋转', 'π 键约束相对转动', '双键锁定与单键构象自由度必须区分', [{ type: 'rotateBond', bondId: 'b-c1-c2', degrees: 0, locked: true }], rubric('double', '双键旋转', [option('locked', '不能自由旋转'), option('free', '可自由旋转')], 'locked', [], 'conclusion', 'rotation-all-at-once', '双键不能被二面角控件绕过'), [], 2),
]
const propertySteps = propertyGraphs.water.nodes.map((node, index) => mkStep(`water-${index + 1}`, node.claim, node.claim, node.evidence, node.claim, index === 0 ? [{ type: 'highlightBonds', bondIds: ['bond-o1-h1a', 'bond-o1-h1b'], style: 'evidence' }] : index === 1 ? [{ type: 'showDipoleVectors', vectors: [[-.7, .7, 0], [.7, .7, 0]], showResultant: true }] : [{ type: 'highlightAtoms', atomIds: node.linkedModelSelection.length ? node.linkedModelSelection : ['hydrogen-bond'], style: 'evidence' }], rubric(`water-answer-${index + 1}`, node.claim, index === 3 ? [option('requires-oh-and-lone-pair', '需 X—H 与受体孤对等条件'), option('any-polar', '任意极性分子均可')] : index === 4 ? [option('conditional', '相近外压与指定比较对象下'), option('absolute', '任何条件下绝对更高')] : [option('supported', '由当前证据支持'), option('unsupported', '当前证据不支持')], index === 3 ? 'requires-oh-and-lone-pair' : index === 4 ? 'conditional' : 'supported', [], index < 2 ? 'observation' : index < 4 ? 'rule-application' : 'conclusion', index >= 3 ? 'polarity-means-hbond' : 'mix-domain-molecular', node.scope), [node.id], index))

const transfer = (id: string, prompt: string, targetScenarioId: string, targetParameter: string, field: string, choices: Array<{ value: string; label: string }>, correct: string, misconceptionId: string, summary: string) => ({ id, prompt, targetScenarioId, targetParameter, assessmentRubric: rubric(field, '迁移判断', choices, correct, [], 'rule-application', misconceptionId, summary) })
export const reasoningLessons: ReasoningLesson[] = [
  lesson({ id: 'lesson-nh3-polarity', title: 'NH₃：从电子域推到分子极性', module: 'molecular-geometry', scenarioId: 'vsepr-nh3', rendererId: 'vsepr-3d', assessmentId: 'assessment-nh3-v1', steps: nh3Steps, transferQuestions: [transfer('transfer-nh3-bf3', 'BF₃ 的 B—F 键有极性，为什么分子仍可无极性？', 'vsepr-bf3', '平面三角形的三键偶极矢量', 'reason', [option('symmetry', '平面三角形对称，三个键偶极矢量和为零'), option('nonpolar-bonds', 'B—F 键没有极性'), option('lone-pair', 'B 上有孤电子对')], 'symmetry', 'mix-domain-molecular', '极性键可因对称几何而抵消')], misconceptions: misconceptionRules.slice(0, 3), causalGraph: emptyGraph }),
  lesson({ id: 'lesson-nacl-cell', title: 'NaCl：共享、均摊与化学式', module: 'unit-cell', scenarioId: 'cell-nacl', rendererId: 'unit-cell-3d', assessmentId: 'assessment-nacl-v1', steps: cellSteps, transferQuestions: [transfer('transfer-nacl-cscl', 'CsCl 中角点 Cl⁻ 与体心 Cs⁺ 对单个晶胞的有效贡献各是多少？', 'cell-cscl', '8 个角点与 1 个体心', 'counts', [option('1:1', 'Cl 1，Cs 1'), option('8:1', 'Cl 8，Cs 1'), option('4:4', 'Cl 4，Cs 4')], '1:1', 'count-visible-spheres', '角点 8×1/8=1，体心 1×1=1')], misconceptions: [misconceptionRules[5]!], causalGraph: emptyGraph }),
  lesson({ id: 'lesson-fcc-packing', title: 'FCC：第二层落位与 ABC 堆积', module: 'crystal-packing', scenarioId: 'packing-fcc', rendererId: 'packing-3d', assessmentId: 'assessment-fcc-v1', steps: packingSteps, transferQuestions: [transfer('transfer-fcc-hcp', 'HCP 的第三层为什么回到 A 位？', 'packing-hcp', 'ABA 层序', 'sequence', [option('aba', '第三层投影与第一层重合，形成 ABA'), option('abc', '继续占另一类凹位形成 ABC'), option('aaa', '每层都在正上方')], 'aba', 'rotation-all-at-once', 'HCP 的第三层位于 A 位，层序 ABA')], misconceptions: [misconceptionRules[4]!], causalGraph: emptyGraph }),
  lesson({ id: 'lesson-butadiene-planarity', title: '1,3-丁二烯：一定共面还是当前共面', module: 'organic-geometry', scenarioId: 'organic-butadiene', rendererId: 'organic-3d', assessmentId: 'assessment-butadiene-v1', steps: organicSteps, transferQuestions: [transfer('transfer-butadiene-toluene', '甲苯中哪些原子由芳香环及环上 sp² 键方向保证共面？', 'organic-toluene', '芳香环平面与甲基单键', 'atoms', [option('ring', '环 C、环 H 和甲基碳保证共面；甲基 H 不全部保证'), option('all', '全部原子始终共面'), option('none', '没有原子一定共面')], 'ring', 'current-vs-guaranteed', '环骨架及直接相连的甲基碳在环平面；三个甲基 H 不保证全部在该平面')], misconceptions: [misconceptionRules[3]!, misconceptionRules[4]!], causalGraph: emptyGraph }),
  lesson({ id: 'lesson-h2o-properties', title: 'H₂O：结构—性质因果链', module: 'structure-property', scenarioId: 'property-h2o', rendererId: 'water-property', assessmentId: 'assessment-h2o-v1', steps: propertySteps, transferQuestions: [transfer('transfer-h2o-co2', 'CO₂ 也有极性键，为什么整个分子可以无极性？', 'vsepr-co2', '180° 线形几何与键偶极', 'reason', [option('linear-cancels', '线形对称使两个 C=O 键偶极等大反向抵消'), option('nonpolar-bonds', 'C=O 键没有极性'), option('hbond', 'CO₂ 形成氢键')], 'linear-cancels', 'polarity-means-hbond', '键极性不等于分子极性；还要看矢量与几何')], misconceptions: [misconceptionRules[6]!, misconceptionRules[7]!], causalGraph: propertyGraphs.water }),
]

export const scenarioById = new Map(scenarios.map((scenario) => [scenario.id, scenario]))
export const lessonById = new Map(reasoningLessons.map((item) => [item.id, item]))
export const lessonByScenario = new Map(reasoningLessons.map((item) => [item.scenarioId, item]))
export const lessonByModule = new Map(reasoningLessons.map((item) => [item.module, item]))
export const scenariosByModule = (module: WorkbenchModule) => scenarios.filter((scenario) => ({ vsepr: 'molecular-geometry', 'unit-cell': 'unit-cell', packing: 'crystal-packing', 'organic-geometry': 'organic-geometry', 'structure-property': 'structure-property' }[scenario.type] === module))
export const scenarioBindings = scenarios.map((scenario) => TeachingScenarioBindingSchema.parse({ schemaVersion: '5.0.0', moduleId: ({ vsepr: 'molecular-geometry', 'unit-cell': 'unit-cell', packing: 'crystal-packing', 'organic-geometry': 'organic-geometry', 'structure-property': 'structure-property' } as const)[scenario.type], scenarioId: scenario.id, lessonId: scenario.lessonId, rendererId: scenario.rendererId, assessmentId: scenario.assessmentId, courseStatus: scenario.courseStatus }))

function targetIds(scenario: TeachingScenario): { atoms: Set<string>; bonds: Set<string>; nodes: Set<string> } {
  if (scenario.type === 'vsepr') return { atoms: new Set(scenario.atomIds), bonds: new Set(scenario.bondIds), nodes: new Set() }
  if (scenario.type === 'unit-cell') return { atoms: new Set([...scenario.sites.map((site) => site.id), ...scenario.particles.map((particle) => particle.id)]), bonds: new Set(), nodes: new Set() }
  if (scenario.type === 'organic-geometry') return { atoms: new Set(scenario.atoms), bonds: new Set(scenario.bonds), nodes: new Set() }
  if (scenario.type === 'structure-property') return { atoms: new Set(scenario.atomIds), bonds: new Set(scenario.bondIds), nodes: new Set(scenario.graph.nodes.map((node) => node.id)) }
  return { atoms: new Set(['sphere-0']), bonds: new Set(), nodes: new Set() }
}

export interface BindingDiagnostic { code: string; path: string; message: string }
export function diagnoseWorkbenchData(): BindingDiagnostic[] {
  const diagnostics: BindingDiagnostic[] = []
  for (const scenario of scenarios) {
    const lesson = scenario.lessonId ? lessonById.get(scenario.lessonId) : undefined
    if (!scenario.lessonId && scenario.courseStatus !== 'exploration-only' && scenario.courseStatus !== 'out-of-scope') diagnostics.push({ code: 'missing-lesson', path: `scenario:${scenario.id}`, message: '无课程场景必须明确为自由探索或超出范围' })
    if (scenario.lessonId && !lesson) diagnostics.push({ code: 'missing-lesson', path: `scenario:${scenario.id}.lessonId`, message: `课程 ${scenario.lessonId} 不存在` })
    if (lesson && (lesson.scenarioId !== scenario.id || lesson.rendererId !== scenario.rendererId || lesson.assessmentId !== scenario.assessmentId)) diagnostics.push({ code: 'binding-mismatch', path: `scenario:${scenario.id}`, message: 'module → scenario → lesson → renderer → assessment 不一致' })
  }
  for (const lesson of reasoningLessons) {
    const scenario = scenarioById.get(lesson.scenarioId); if (!scenario) continue
    const ids = targetIds(scenario)
    lesson.steps.forEach((step, stepIndex) => step.modelActions.forEach((action) => {
      const referenced = action.type === 'highlightAtoms' || action.type === 'markPlanarAtoms' || action.type === 'markCollinearAtoms' ? action.atomIds : action.type === 'highlightBonds' ? action.bondIds : action.type === 'showLonePairs' ? [action.atomId] : action.type === 'showCoordination' ? [action.siteId] : action.type === 'rotateBond' ? [action.bondId] : []
      const bucket = action.type === 'highlightBonds' || action.type === 'rotateBond' ? ids.bonds : ids.atoms
      referenced.filter((value) => !bucket.has(value)).forEach((value) => diagnostics.push({ code: 'missing-model-target', path: `lesson:${lesson.id}.steps.${stepIndex}.modelActions`, message: `模型动作引用不存在的目标 ${value}` }))
    }))
    lesson.transferQuestions.forEach((question, index) => { if (question.targetScenarioId === lesson.scenarioId || !scenarioById.has(question.targetScenarioId)) diagnostics.push({ code: 'invalid-transfer', path: `lesson:${lesson.id}.transferQuestions.${index}`, message: '迁移题必须绑定存在的不同场景' }) })
  }
  return diagnostics
}

export const workbenchDiagnostics = diagnoseWorkbenchData()
if (import.meta.env.DEV && workbenchDiagnostics.length) throw new Error(`第五阶段课程数据诊断失败：\n${workbenchDiagnostics.map((item) => `${item.path}: ${item.message}`).join('\n')}`)
