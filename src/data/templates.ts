import { validateTemplates, type LessonStep, type LessonTemplate } from '../schema/lessonSchema'

type Style = LessonStep['modelState']['style']

interface StepOptions {
  narration: string
  duration?: number
  style?: Style
  labels?: boolean
  angles?: boolean
  lonePairs?: boolean
  pause?: boolean
  rotation?: [number, number, number]
  zoom?: number
}

function step(id: string, title: string, options: StepOptions): LessonStep {
  const style = options.style ?? 'ball-stick'
  const labels = options.labels ?? false
  const angles = options.angles ?? false
  const lonePairs = options.lonePairs ?? false
  const rotation = options.rotation ?? [0, 0, 0]
  const zoom = options.zoom ?? 1
  return {
    id,
    title,
    narration: options.narration,
    durationMs: options.duration ?? 5000,
    pauseOnEnter: options.pause ?? false,
    camera: { rotation, zoom },
    modelState: { style, showLabels: labels, showAngles: angles, showLonePairs: lonePairs, background: '#f7faf8' },
    actions: [
      { type: 'modelStyle', style },
      { type: labels ? 'show' : 'hide', target: 'labels' },
      { type: angles ? 'show' : 'hide', target: 'angles' },
      { type: lonePairs ? 'show' : 'hide', target: 'lonePairs' },
      { type: 'camera', rotation, zoom, durationMs: 700 },
      { type: 'wait', durationMs: Math.max(500, (options.duration ?? 5000) - 700) },
    ],
  }
}

const rawTemplates: unknown[] = [
  {
    schemaVersion: '1.0.0', id: 'methane-tetrahedral', title: 'CH₄：正四面体与 109.5° 键角', category: '分子空间结构',
    gradeChapter: '选择性必修2 · 分子结构与性质', knowledgePoints: ['VSEPR', '正四面体', '键角', 'CH4', 'CH₄'],
    learningObjectives: ['识别甲烷的正四面体构型', '理解四对成键电子对的空间排斥', '读出约 109.5° 键角'],
    durationMinutes: 2.5, entityIds: ['ch4'], version: '1.0.0', accent: '#156f5b',
    boundaryNote: '坐标是符合正四面体对称性的教材模型；电子云大小与键长按显示需要缩放。',
    steps: [
      step('ch4-1', '从中心碳原子出发', { narration: '碳原子位于中心，四个氢原子将围绕它尽可能远离。', labels: true, zoom: 1.18 }),
      step('ch4-2', '四对成键电子对', { narration: '四对成键电子对的排斥相近，指向空间的四个方向。', rotation: [14, 25, 0] }),
      step('ch4-3', '形成正四面体', { narration: '四个氢原子位于正四面体的四个顶点，分子整体高度对称。', rotation: [-12, 48, 5], labels: true }),
      step('ch4-4', '测量 H—C—H 键角', { narration: '任意两个 C—H 键之间的夹角都约为 109.5°。', rotation: [4, 68, 0], labels: true, angles: true, pause: true }),
    ],
  },
  {
    schemaVersion: '1.0.0', id: 'ammonia-pyramidal', title: 'NH₃：三角锥形与孤电子对', category: '分子空间结构',
    gradeChapter: '选择性必修2 · 分子结构与性质', knowledgePoints: ['VSEPR', '三角锥', '孤电子对', 'NH3', 'NH₃'],
    learningObjectives: ['区分电子对几何与分子几何', '识别一对孤电子对', '解释键角压缩至约 107°'],
    durationMinutes: 3, entityIds: ['nh3'], version: '1.0.0', accent: '#315f9c',
    boundaryNote: '孤电子对用放大的教学符号表示，并不代表电子的确定位置或真实尺度。',
    steps: [
      step('nh3-1', '观察氨分子骨架', { narration: '氮原子连接三个氢原子，原子核构成三角锥形。', labels: true, zoom: 1.2 }),
      step('nh3-2', '加入一对孤电子对', { narration: '氮原子上还有一对孤电子对，四组电子域近似按四面体排布。', lonePairs: true, rotation: [12, 18, 0] }),
      step('nh3-3', '从电子对几何到分子几何', { narration: '电子对几何近似四面体；只看原子位置，分子几何是三角锥形。', lonePairs: true, labels: true, rotation: [-8, 50, 0] }),
      step('nh3-4', '约 107° 的键角', { narration: '孤电子对排斥更强，使 H—N—H 键角从 109.5° 压缩到约 107°。', lonePairs: true, angles: true, labels: true, pause: true }),
    ],
  },
  {
    schemaVersion: '1.0.0', id: 'water-bent', title: 'H₂O：V 形结构与两对孤电子对', category: '分子空间结构',
    gradeChapter: '选择性必修2 · 分子结构与性质', knowledgePoints: ['VSEPR', 'V形', '孤电子对', 'H2O', 'H₂O'],
    learningObjectives: ['识别水分子的 V 形构型', '标出氧原子的两对孤电子对', '解释约 104.5° 键角'],
    durationMinutes: 3, entityIds: ['h2o'], version: '1.0.0', accent: '#b64d3a',
    boundaryNote: '孤电子对为教材示意；分子坐标体现约 104.5° 的实验构型。',
    steps: [
      step('h2o-1', '两条 O—H 键', { narration: '氧原子与两个氢原子相连，但三个原子不在一条直线上。', labels: true, zoom: 1.32 }),
      step('h2o-2', '两对孤电子对', { narration: '氧原子还有两对孤电子对，共形成四组电子域。', lonePairs: true, rotation: [0, 18, 8] }),
      step('h2o-3', 'V 形分子几何', { narration: '只看原子的位置，水分子的几何构型是 V 形。', lonePairs: true, labels: true, rotation: [10, 38, 0] }),
      step('h2o-4', '约 104.5° 的键角', { narration: '两对孤电子对进一步挤压成键电子对，H—O—H 键角约为 104.5°。', lonePairs: true, labels: true, angles: true, pause: true }),
    ],
  },
  {
    schemaVersion: '1.0.0', id: 'vsepr-comparison', title: 'CH₄、NH₃、H₂O：电子对排布到分子构型', category: '分子空间结构',
    gradeChapter: '选择性必修2 · 分子结构与性质', knowledgePoints: ['VSEPR', '电子对几何', '分子几何', '键角比较', 'CH4', 'NH3', 'H2O'],
    learningObjectives: ['用统一的四面体电子域框架比较三种分子', '区分电子对几何和分子几何', '解释 109.5°→107°→104.5° 的变化'],
    durationMinutes: 5, entityIds: ['ch4', 'nh3', 'h2o'], version: '1.0.0', accent: '#795548',
    boundaryNote: '旗舰连续对比为教材级 VSEPR 示意；孤电子对与切换动画经过夸张处理，不是电子密度计算。',
    steps: [
      step('compare-1', '同一个起点：四组电子域', { narration: 'CH₄、NH₃ 和 H₂O 的中心原子周围都有四组价层电子域。先建立统一的四面体参照。', labels: true, duration: 6000, zoom: 0.95 }),
      step('compare-2', 'CH₄：四对都用于成键', { narration: '甲烷没有孤电子对，四个氢占据四面体顶点，键角约 109.5°。', labels: true, angles: true, duration: 6000, rotation: [10, 28, 0] }),
      step('compare-3', 'NH₃：替换为一对孤电子对', { narration: '氨分子有一对孤电子对。电子对几何仍近似四面体，分子几何变为三角锥形。', labels: true, lonePairs: true, duration: 6500, rotation: [-8, 46, 2] }),
      step('compare-4', 'H₂O：两对孤电子对', { narration: '水分子有两对孤电子对。只看原子，两个 O—H 键形成 V 形。', labels: true, lonePairs: true, duration: 6500, rotation: [6, 64, 0] }),
      step('compare-5', '键角为何依次减小', { narration: '孤电子对比成键电子对占据更大空间，排斥更强：109.5°、约 107°、约 104.5°。', labels: true, lonePairs: true, angles: true, duration: 7000, rotation: [0, 82, 0] }),
      step('compare-6', '形成可迁移的判断方法', { narration: '先数电子域判断电子对几何，再忽略孤电子对判断分子几何，最后比较排斥与键角。', labels: true, lonePairs: true, angles: true, pause: true, duration: 7000, rotation: [0, 100, 0] }),
    ],
  },
  {
    schemaVersion: '1.0.0', id: 'co2-water-compare', title: 'CO₂ 与 H₂O：直线形和 V 形', category: '分子空间结构',
    gradeChapter: '选择性必修2 · 分子结构与性质', knowledgePoints: ['直线形', 'V形', '孤电子对', 'CO2', 'H2O', 'CO₂', 'H₂O'],
    learningObjectives: ['比较 CO₂ 与 H₂O 的原子排列', '说明中心原子的电子域差异', '避免由化学式直接猜构型'],
    durationMinutes: 3.5, entityIds: ['co2', 'h2o'], version: '1.0.0', accent: '#7552a1',
    boundaryNote: '两种分子并排显示时使用教学位移；相对大小与分子间距离不代表真实样品。',
    steps: [
      step('co2h2o-1', '相似的 AB₂ 化学式', { narration: 'CO₂ 和 H₂O 都可写成一个中心原子连接两个外围原子的形式，但构型不同。', labels: true, zoom: 0.9 }),
      step('co2h2o-2', 'CO₂：两个电子域', { narration: '碳原子周围有两个成键电子域，最大程度分开形成 180° 直线形。', labels: true, angles: true, rotation: [0, 20, 0] }),
      step('co2h2o-3', 'H₂O：四个电子域', { narration: '氧原子周围有两对成键电子对和两对孤电子对，原子构型为 V 形。', labels: true, lonePairs: true, rotation: [0, 38, 0] }),
      step('co2h2o-4', '结构来自电子域，而非下标', { narration: '分子构型要由中心原子的价层电子域判断，不能仅根据“两个外围原子”判断。', labels: true, lonePairs: true, angles: true, pause: true }),
    ],
  },
  {
    schemaVersion: '1.0.0', id: 'carbon-allotropes', title: '金刚石与石墨：局部结构与性质', category: '晶体结构',
    gradeChapter: '必修2 · 无机非金属材料', knowledgePoints: ['金刚石', '石墨', '晶体结构', '杂化', '性质差异'],
    learningObjectives: ['识别金刚石的空间网状局部结构', '识别石墨的层状局部结构', '联系结构解释硬度和导电性差异'],
    durationMinutes: 4, entityIds: ['diamond', 'graphite'], version: '1.0.0', accent: '#37474f',
    boundaryNote: '画面只展示有限晶格片段。层间距、边缘原子和键数经过教学简化，不能视为完整晶体。',
    steps: [
      step('carbon-1', '同一种元素，不同结构', { narration: '金刚石和石墨都由碳元素组成，宏观性质差异来自原子连接方式。', labels: false, zoom: 0.76 }),
      step('carbon-2', '金刚石：空间网络片段', { narration: '金刚石中每个碳原子近似与四个碳原子成键，连接向三维空间延伸。', rotation: [12, 24, 0], style: 'stick' }),
      step('carbon-3', '石墨：层状网络片段', { narration: '石墨层内每个碳原子近似与三个碳原子成键，形成平面六元环网络。', rotation: [24, 42, 4], style: 'ball-stick' }),
      step('carbon-4', '从局部结构解释性质', { narration: '空间网络有助于理解金刚石的高硬度；石墨的层状结构与离域电子共同影响其润滑性和导电性。', rotation: [8, 62, 0], pause: true }),
    ],
  },
]

const validation = validateTemplates(rawTemplates)

// Snapshot the reviewed distribution before local templates are merged or replaced.
export const builtinLessonTemplates = structuredClone(validation.templates)
export const templates: LessonTemplate[] = validation.templates
export const templateDiagnostics = validation.diagnostics

export const templateById = new Map(templates.map((template) => [template.id, template]))

const USER_TEMPLATES_KEY = 'microchem:user-templates:v2'

function loadUserTemplates(): void {
  if (typeof localStorage === 'undefined') return
  try {
    const stored = JSON.parse(localStorage.getItem(USER_TEMPLATES_KEY) ?? '[]') as unknown[]
    stored.forEach((candidate) => {
      const result = validateTemplates([candidate])
      const template = result.templates[0]
      if (template && !templateById.has(template.id)) {
        templates.push(template)
        templateById.set(template.id, template)
      }
    })
  } catch { /* keep the reviewed built-in library available */ }
}

loadUserTemplates()

export function registerUserTemplate(candidate: LessonTemplate): LessonTemplate {
  const result = validateTemplates([candidate])
  const template = result.templates[0]
  if (!template) throw new Error(result.diagnostics[0]?.message ?? '课程模板校验失败')
  const existing = templates.findIndex((item) => item.id === template.id)
  if (existing >= 0) templates[existing] = template
  else templates.push(template)
  templateById.set(template.id, template)
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(USER_TEMPLATES_KEY, JSON.stringify(templates.filter((item) => item.contentOrigin === 'user')))
  }
  return template
}

export const categories = ['全部', '分子空间结构', '化学键与电子转移', '杂化轨道', '晶体结构', '有机物结构'] as const

export function filterTemplates(list: LessonTemplate[], query: string, category: string): LessonTemplate[] {
  const normalized = query.trim().toLocaleLowerCase('zh-CN')
  return list.filter((template) => {
    if (category !== '全部' && template.category !== category) return false
    if (!normalized) return true
    const entities = template.entityIds.map((id) => id.replace(/[₀-₉]/g, '')).join(' ')
    const searchable = [template.title, ...template.knowledgePoints, ...template.learningObjectives, ...template.entityIds, entities].join(' ').toLocaleLowerCase('zh-CN')
    return searchable.includes(normalized)
  })
}
