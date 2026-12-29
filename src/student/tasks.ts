import type { ChemicalEntity } from '../schema/lessonSchema'
import { graphFromAtoms } from './graph'
import { RULE_VERSION, StudentTaskSchema, type MolecularGraph, type RuleId, type StudentTask } from './schema'

const allRules: RuleId[] = ['scope.supported', 'graph.integrity', 'valence.common', 'charge.formal', 'electrons.octet', 'lone-pairs.count', 'vsepr.geometry', 'formula.match', 'graph.target']
export const answerGraphs = {
  water: graphFromAtoms(['O', 'H', 'H'], [[0, 1, 1], [0, 2, 1]], { 0: 2 }),
  ammonia: graphFromAtoms(['N', 'H', 'H', 'H'], [[0, 1, 1], [0, 2, 1], [0, 3, 1]], { 0: 1 }),
  methane: graphFromAtoms(['C', 'H', 'H', 'H', 'H'], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]]),
  carbonDioxide: graphFromAtoms(['C', 'O', 'O'], [[0, 1, 2], [0, 2, 2]], { 1: 2, 2: 2 }),
  ethanol: graphFromAtoms(['C', 'C', 'O', 'H', 'H', 'H', 'H', 'H', 'H'], [[0, 1, 1], [1, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1], [1, 6, 1], [1, 7, 1], [2, 8, 1]], { 2: 2 }),
  dimethylEther: graphFromAtoms(['C', 'O', 'C', 'H', 'H', 'H', 'H', 'H', 'H'], [[0, 1, 1], [1, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1], [2, 6, 1], [2, 7, 1], [2, 8, 1]], { 1: 2 }),
  ethane: graphFromAtoms(['C', 'C', 'H', 'H', 'H', 'H', 'H', 'H'], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [1, 5, 1], [1, 6, 1], [1, 7, 1]]),
  ethene: graphFromAtoms(['C', 'C', 'H', 'H', 'H', 'H'], [[0, 1, 2], [0, 2, 1], [0, 3, 1], [1, 4, 1], [1, 5, 1]]),
  ethyne: graphFromAtoms(['C', 'C', 'H', 'H'], [[0, 1, 3], [0, 2, 1], [1, 3, 1]]),
  ammonium: graphFromAtoms(['N', 'H', 'H', 'H', 'H'], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]], {}, { 0: 1 }),
  nitrateRepresentative: graphFromAtoms(['N', 'O', 'O', 'O'], [[0, 1, 2], [0, 2, 1], [0, 3, 1]], { 1: 2, 2: 3, 3: 3 }, { 0: 1, 2: -1, 3: -1 }),
}

const fiveBondCarbon = graphFromAtoms(['C', 'H', 'H', 'H', 'H', 'H'], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1]])
const rotatedEthanol = graphFromAtoms(['H', 'O', 'H', 'C', 'H', 'C', 'H', 'H', 'H'], [[3, 5, 1], [5, 1, 1], [3, 0, 1], [3, 2, 1], [3, 4, 1], [5, 6, 1], [5, 7, 1], [1, 8, 1]], { 1: 2 })

function task(input: Omit<StudentTask, 'schemaVersion' | 'taskVersion' | 'ruleVersion' | 'maxAttempts' | 'hintLimit' | 'strictness' | 'enabledRuleIds' | 'reviewStatus' | 'contentOrigin'>): StudentTask {
  return StudentTaskSchema.parse({ schemaVersion: '1.0.0', taskVersion: '1.0.0', ruleVersion: RULE_VERSION, maxAttempts: 3, hintLimit: 3, strictness: 'standard', enabledRuleIds: allRules, reviewStatus: 'reviewed', contentOrigin: 'builtin', ...input })
}

export const builtinTasks: StudentTask[] = [
  task({ id: 'build-water', title: '搭建 H₂O 并补全孤电子对', prompt: '搭建一个水分子，明确画出两条 O—H 键，并补全中心氧原子的孤电子对。', learningObjectives: ['用价电子记账确定氧原子的两对孤电子对', '联系四个电子域与 V 形构型'], allowedElements: ['H', 'O'], targetFormula: 'H2O', targetNetCharge: 0, targets: [{ id: 'water', label: '水', graph: answerGraphs.water, note: 'O 与两个 H 单键相连，O 有两对孤电子对。' }], allowMultipleAnswers: false, acceptedRelationship: 'exact', scope: 'supported', scopeNote: '适用于高中常见中性主族小分子。', hints: ['有一个原子应当连接另外两个原子。', '氧有 6 个价电子，先完成两条单键再看剩余电子。', '给氧连接两个氢，并在氧上添加两对孤电子对。'], answerExplanation: '氧形成两条 O—H 单键并保留两对孤电子对，共四个电子域；电子域近似四面体排布，分子几何为 V 形。', typicalErrors: ['漏画氧上的孤电子对', '把 H—O—H 画成错误连接或给氢添加孤电子对'] }),
  task({ id: 'build-ammonia', title: '搭建 NH₃ 并解释三角锥形', prompt: '搭建氨分子并补全孤电子对，提交后结合电子域说明为什么是三角锥形。', learningObjectives: ['识别氮上的一对孤电子对', '区分电子对几何与分子几何'], allowedElements: ['H', 'N'], targetFormula: 'NH3', targetNetCharge: 0, targets: [{ id: 'ammonia', label: '氨', graph: answerGraphs.ammonia, note: 'N 形成三条单键并有一对孤电子对。' }], allowMultipleAnswers: false, acceptedRelationship: 'exact', scope: 'supported', scopeNote: '适用于 VSEPR 基础判断。', hints: ['氮周围应形成四个电子域。', '三条 N—H 键之外还剩一对孤电子对。', '以 N 为中心连接 3 个 H，并给 N 添加 1 对孤电子对。'], answerExplanation: 'N 周围有三对成键电子和一对孤电子，共四个电子域；电子域近似四面体，只看原子位置得到三角锥形。', typicalErrors: ['漏画氮上的孤电子对', '误把分子几何写成平面三角形'] }),
  task({ id: 'build-methane', title: '搭建 CH₄ 并识别正四面体', prompt: '搭建甲烷，检查碳的总键级，并根据四个成键电子域识别空间构型。', learningObjectives: ['理解碳的常见四价', '用四个电子域判断正四面体'], allowedElements: ['H', 'C'], targetFormula: 'CH4', targetNetCharge: 0, targets: [{ id: 'methane', label: '甲烷', graph: answerGraphs.methane, note: 'C 与四个 H 单键相连。' }], allowMultipleAnswers: false, acceptedRelationship: 'exact', scope: 'supported', scopeNote: '适用于饱和碳的常见价态。', hints: ['中心原子需要形成四条键。', '中性碳在甲烷中总键级为 4。', '用 C 连接 4 个 H，全部为单键。'], answerExplanation: '碳形成四条 C—H 单键，没有孤电子对，四个电子域尽可能远离形成正四面体。', typicalErrors: ['少连一个氢', '误加碳上的孤电子对'] }),
  task({ id: 'build-carbon-dioxide', title: '搭建 CO₂ 并解释直线形', prompt: '搭建二氧化碳，补全氧上的孤电子对，并说明为什么中心碳只有两个电子域。', learningObjectives: ['认识双键按一个电子域计', '用两个电子域判断直线形'], allowedElements: ['C', 'O'], targetFormula: 'CO2', targetNetCharge: 0, targets: [{ id: 'carbon-dioxide', label: '二氧化碳', graph: answerGraphs.carbonDioxide, note: 'O=C=O，每个 O 有两对孤电子对。' }], allowMultipleAnswers: false, acceptedRelationship: 'exact', scope: 'supported', scopeNote: '采用高中常见 Lewis 结构与 VSEPR 处理。', hints: ['两个氧都与中心碳相连。', '要同时满足碳和氧的八隅体，检查 C—O 键级。', '把两条 C—O 键都改为双键，并给每个 O 两对孤电子对。'], answerExplanation: 'O=C=O 中每个双键算一个电子域，中心碳有两个电子域，因此为 180° 直线形。', typicalErrors: ['画成两条单键但未标形式电荷', '把双键误数为两个电子域'] }),
  task({ id: 'ethanol-vs-ether', title: '区分 C₂H₆O：乙醇与二甲醚', prompt: '分子式相同不代表结构相同。请搭建乙醇，而不是二甲醚。', learningObjectives: ['识别同分异构体', '根据连接关系而不是分子式判定物质'], allowedElements: ['H', 'C', 'O'], targetFormula: 'C2H6O', targetNetCharge: 0, targets: [{ id: 'ethanol', label: '乙醇', graph: answerGraphs.ethanol, note: '连接骨架为 C—C—O，氧连接一个氢。' }], allowMultipleAnswers: false, acceptedRelationship: 'exact', scope: 'supported', scopeNote: '仅比较明确的原子连接关系，不判断构象。', hints: ['分子式正确时仍要检查氧连接了哪些原子。', '乙醇与二甲醚的区别是 C—C—O 与 C—O—C。', '乙醇的骨架是 C—C—O—H。'], answerExplanation: '乙醇与二甲醚分子式都是 C₂H₆O，但乙醇含 C—C—O—H 连接，二甲醚为 C—O—C；图同构会识别这种差异。', typicalErrors: ['只核对分子式', '搭成 C—O—C 的二甲醚'] }),
  task({ id: 'carbon-carbon-bonds', title: '比较乙烷、乙烯与乙炔', prompt: '搭建乙烷、乙烯或乙炔中的任一种；提交后比较 C—C 单键、双键、三键与对应氢原子数。', learningObjectives: ['比较 C—C 单、双、三键', '用碳四价校验氢原子数'], allowedElements: ['H', 'C'], targetFormula: null, targetNetCharge: 0, targets: [{ id: 'ethane', label: '乙烷', graph: answerGraphs.ethane, note: 'C—C 单键，C₂H₆。' }, { id: 'ethene', label: '乙烯', graph: answerGraphs.ethene, note: 'C=C 双键，C₂H₄。' }, { id: 'ethyne', label: '乙炔', graph: answerGraphs.ethyne, note: 'C≡C 三键，C₂H₂。' }], allowMultipleAnswers: true, acceptedRelationship: 'exact', scope: 'supported', scopeNote: '比较明确的键级与连接关系。', hints: ['先决定两个碳之间使用哪一种键。', '每个碳的总键级应为 4；C—C 键级越高，需要的氢越少。', '允许答案：C₂H₆ 单键、C₂H₄ 双键或 C₂H₂ 三键。'], answerExplanation: '乙烷、乙烯、乙炔的 C—C 键级依次为 1、2、3；为满足碳的常见四价，每个碳连接的氢依次为 3、2、1。', typicalErrors: ['改变 C—C 键级却没有同步调整氢原子数', '碳总键级超过 4'] }),
  task({ id: 'repair-five-bond-carbon', title: '修复碳五键错误', prompt: '画布中有一个碳原子总键级为 5。定位问题并把结构修复为常见价态下的合法小分子。', learningObjectives: ['定位具体价态错误', '用总键级检查碳的常见四价'], allowedElements: ['H', 'C'], targetFormula: 'CH4', targetNetCharge: 0, targets: [{ id: 'methane', label: '甲烷', graph: answerGraphs.methane, note: '删除一个多余氢或对应键，得到 CH₄。' }], initialGraph: fiveBondCarbon, allowMultipleAnswers: false, acceptedRelationship: 'exact', scope: 'supported', scopeNote: '仅处理常见中性碳四价。', hints: ['有一个原子的总键级超过常见范围。', '碳在甲烷中的总键级应为 4。', '删除任意一个多余的 H 原子及其 C—H 键。'], answerExplanation: '原结构中碳连接 5 个氢，总键级为 5；删去一个多余氢后得到 CH₄，碳总键级恢复为 4。', typicalErrors: ['只删除键却留下独立氢片段', '把某条键改为双键导致总键级更高'] }),
  task({ id: 'teacher-approved-ion', title: '完成简单离子：铵根', prompt: '根据给定净电荷 +1 搭建经过教师确认的铵根离子，并正确标注形式电荷。', learningObjectives: ['理解形式电荷与净电荷的关系', '完成 NH₄⁺ 的 Lewis 结构'], allowedElements: ['H', 'N'], targetFormula: 'NH4', targetNetCharge: 1, targets: [{ id: 'ammonium', label: '铵根', graph: answerGraphs.ammonium, note: 'N 与四个 H 单键相连，N 标 +1，无孤电子对。' }], allowMultipleAnswers: false, acceptedRelationship: 'exact', scope: 'supported', scopeNote: '该简单离子结构已由内容教师确认；复杂多原子离子仍需逐题审核。', hints: ['所有形式电荷相加应为 +1。', 'N 形成四条单键时，形式电荷如何变化？', 'N 连接 4 个 H，在 N 上标 +1，不添加孤电子对。'], answerExplanation: '铵根中 N 形成四条 N—H 单键且没有孤电子对；形式电荷 5−0−4=+1，净电荷为 +1。', typicalErrors: ['漏标 N 上的 +1', '保留了氨分子中的孤电子对'] }),
  task({ id: 'same-connectivity', title: '旋转或重排后还是同一结构吗', prompt: '画布中的原子顺序和排列与标准图不同。不要按屏幕位置判断；提交并验证它是否与乙醇有相同连接关系。', learningObjectives: ['理解图同构忽略原子编号和画面旋转', '按连接关系识别同一物质'], allowedElements: ['H', 'C', 'O'], targetFormula: 'C2H6O', targetNetCharge: 0, targets: [{ id: 'ethanol', label: '乙醇', graph: answerGraphs.ethanol, note: '不同坐标、编号与绘制顺序仍是同一连接关系。' }], initialGraph: rotatedEthanol, allowMultipleAnswers: true, acceptedRelationship: 'exact', scope: 'supported', scopeNote: '图同构忽略屏幕坐标和原子 id，但保留元素与键级。', hints: ['屏幕上的左右位置不是化学连接关系。', '比较每个碳和氧实际连接了哪些原子。', '当前结构无需重排；直接提交即可验证图同构。'], answerExplanation: '原子编号、绘制顺序和二维旋转不改变分子图。只要元素、连接与键级一一对应，就判为等价画法。', typicalErrors: ['为了匹配画面位置而改坏连接', '把等价画法误认为异构体'] }),
  task({ id: 'honest-out-of-scope', title: '范围外示例：硝酸根共振', prompt: '观察硝酸根的一个代表式。该体系涉及多个等价共振式，本阶段不对“唯一正确画法”作可靠判定。', learningObjectives: ['认识模型支持边界', '理解诚实拒绝优于武断判错'], allowedElements: ['N', 'O'], targetFormula: 'NO3', targetNetCharge: -1, targets: [{ id: 'nitrate', label: '硝酸根代表式', graph: answerGraphs.nitrateRepresentative, note: '仅是一个共振代表式，不代表局域单双键固定。' }], initialGraph: answerGraphs.nitrateRepresentative, allowMultipleAnswers: true, acceptedRelationship: 'any-valid', scope: 'out-of-scope', scopeNote: '硝酸根需要把共振、离域与等价键作为整体教学；第三阶段有限规则不可靠比较全部等价共振画法。', hints: ['这不是要求找出唯一 Lewis 式。', '多个共振代表式不能被当成不同、唯一的真实结构。', '系统应返回“超出当前判定范围”，由教师进一步讲解。'], answerExplanation: '本题用于验证诚实拒绝：系统明确说明超出范围，不把某一个共振代表式说成唯一答案。', typicalErrors: ['把单一代表式当作唯一真实结构', '系统武断地把其他共振式判错'] }),
]

const TASK_STORAGE_KEY = 'microchem:student-tasks:v3'
export function loadUserTasks(): StudentTask[] {
  if (typeof localStorage === 'undefined') return []
  try { return (JSON.parse(localStorage.getItem(TASK_STORAGE_KEY) ?? '[]') as unknown[]).flatMap((candidate) => { const parsed = StudentTaskSchema.safeParse(candidate); return parsed.success ? [parsed.data] : [] }) } catch { return [] }
}
export function saveUserTask(taskValue: StudentTask): StudentTask {
  const parsed = StudentTaskSchema.parse(taskValue)
  const tasks = loadUserTasks()
  const index = tasks.findIndex((item) => item.id === parsed.id)
  if (index >= 0) tasks[index] = parsed; else tasks.push(parsed)
  localStorage.setItem(TASK_STORAGE_KEY, JSON.stringify(tasks))
  return parsed
}

export function chemicalEntityToTask(entity: ChemicalEntity): StudentTask {
  if (!entity.molecularGraph) throw new Error('该 ChemicalEntity 没有可迁移的 MolecularGraph；请先在第二阶段重新保存明确结构。')
  const graph = entity.molecularGraph as MolecularGraph
  return StudentTaskSchema.parse({
    schemaVersion: '1.0.0', taskVersion: '1.0.0', ruleVersion: RULE_VERSION, id: `task-${entity.id}`, title: `搭建${entity.nameZh}`, prompt: `根据名称和分子式搭建${entity.nameZh}（${entity.formula}）。`,
    learningObjectives: [`理解${entity.nameZh}的原子连接关系`], allowedElements: [...new Set(graph.atoms.map((atom) => atom.element))], targetFormula: entity.formula, targetNetCharge: graph.atoms.reduce((sum, atom) => sum + atom.formalCharge, 0), maxAttempts: 3, hintLimit: 3, strictness: 'standard', enabledRuleIds: allRules,
    targets: [{ id: entity.id, label: entity.nameZh, graph, note: entity.sourceNote }], allowMultipleAnswers: false, acceptedRelationship: 'exact', scope: 'supported', scopeNote: '从明确的 ChemicalEntity 分子图无损复制；仍须教师审核教学规则适用性。', hints: ['先清点元素种类与原子数。', '再检查每个原子的常见价态与孤电子对。', '对照目标连接关系调整化学键。'], answerExplanation: `目标结构来自 ChemicalEntity ${entity.id}，版本 ${entity.version ?? '未标注'}。`, typicalErrors: ['只匹配分子式而忽略连接关系'], reviewStatus: entity.reviewStatus, contentOrigin: 'user', sourceEntityId: entity.id,
  })
}

export const taskById = (userTasks = loadUserTasks()) => new Map([...builtinTasks, ...userTasks].map((item) => [item.id, item]))

export function appendExerciseCopy(value:StudentTask){
  const task=StudentTaskSchema.parse(value)
  if(task.reviewStatus!=='pending'||task.contentOrigin!=='user'||!task.id.startsWith('user-61-'))throw Error('仅保存待审副本')
  const raw=localStorage.getItem(TASK_STORAGE_KEY)
  const existing:unknown=JSON.parse(raw??'[]')
  if(!Array.isArray(existing)||existing.some(t=>!StudentTaskSchema.safeParse(t).success||t.id===task.id))throw Error('练习库冲突')
  const next=JSON.stringify([...existing,task])
  if(localStorage.getItem(TASK_STORAGE_KEY)!==raw)throw Error('练习库发生变化')
  localStorage.setItem(TASK_STORAGE_KEY,next)
  return task
}
