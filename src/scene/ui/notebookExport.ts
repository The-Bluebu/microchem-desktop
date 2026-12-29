import type { SceneDocument, SceneMeasurement, SceneNote, SceneProvenance } from '../core'

export const noteKinds = { freeform: '自由记录', hypothesis: '假设', observation: '观察', conclusion: '结论' } as const
const coordinateModes = { cartesian: '笛卡尔坐标', 'periodic-instance': '超胞实例', 'minimum-image': '周期最小镜像' } as const
const measurementKinds = { distance: '距离', angle: '角度', dihedral: '有符号二面角' } as const
const sourceOrigins = {
  experiment: '实验', literature: '文献', computed: '计算', ideal: '理想模型', illustration: '教学示意', user: '用户', ai: 'AI 草稿',
} as const
const sourceReviews = { unreviewed: '待审核', reviewed: '已审核', unknown: '未记录', draft: '草稿' } as const

function inline(value: string) {
  return value.replace(/[\r\n]+/g, ' ').replace(/[\\`*_{}[\]()#+\-.!<>|&]/g, (character) => '\\' + character)
}

function literal(text: string) {
  const maxRun = (pattern: RegExp) => (text.match(pattern) ?? []).reduce((longest, run) => Math.max(longest, run.length), 2)
  const ticks = maxRun(/`+/g)
  const tildes = maxRun(/~+/g)
  const fence = ticks <= tildes ? '`'.repeat(ticks + 1) : '~'.repeat(tildes + 1)
  return [fence + 'text', text, fence]
}

export function provenanceLabel(source: SceneProvenance) {
  return source.citation || source.sourceId || source.sourceUrl || sourceOrigins[source.origin]
}

export function sameProvenance(first: SceneProvenance, second: SceneProvenance) {
  if (first.sourceId && second.sourceId) return first.sourceId === second.sourceId
  return JSON.stringify(first) === JSON.stringify(second)
}

function sourceLines(source: SceneProvenance) {
  return [
    provenanceLabel(source),
    '类别 ' + sourceOrigins[source.origin],
    '审核 ' + sourceReviews[source.reviewStatus],
    source.sourceId && '编号 ' + source.sourceId,
    source.sourceUrl && '链接 ' + source.sourceUrl,
    source.method && '方法 ' + source.method,
    source.conditions && '条件 ' + source.conditions,
    source.license && '许可 ' + source.license,
    ...source.limitations.map((limitation) => '限制 ' + limitation),
  ].filter((value): value is string => Boolean(value))
}

function linkedAnnotations(scene: SceneDocument, note: SceneNote) {
  const measurementIds = new Set(note.evidence.map((measurement) => measurement.id))
  const sourceIds = new Set(note.references.map((source) => source.sourceId).filter(Boolean))
  if (note.viewEvidence) sourceIds.add(note.viewEvidence.sourceId)
  const structureIds = new Set(scene.structures.filter((structure) => sourceIds.has(structure.sourceId)).map((structure) => structure.id))
  return scene.annotations.filter((annotation) => annotation.measurementId && measurementIds.has(annotation.measurementId) ||
    annotation.structureId && structureIds.has(annotation.structureId))
}

function measurementLines(measurement: SceneMeasurement) {
  return [
    '- ' + measurementKinds[measurement.kind] + ' · ' + measurement.value + ' ' + measurement.unit +
      ' · 模型修订 ' + measurement.structureRevision,
    '  - 证据编号 ' + inline(measurement.id) + ' · 工程结构 ' + inline(measurement.structureId),
    '  - ' + coordinateModes[measurement.coordinateMode] + ' · 方法 ' + inline(measurement.method),
    ...measurement.coordinates.map((point, index) =>
      '  - 选择 ' + inline(measurement.pointIds[index] ?? '') + ' · (' + point.join(', ') + ')'),
  ]
}

export function notebookMarkdown(scene: SceneDocument) {
  const notes = scene.notes.flatMap((note) => {
    const annotations = linkedAnnotations(scene, note)
    return [
      '## ' + inline(note.title),
      noteKinds[note.kind],
      '',
      ...literal(note.text),
      '',
      ...(note.evidence.length ? ['### 测量快照', '', ...note.evidence.flatMap(measurementLines), ''] : []),
      ...(note.viewEvidence ? [
        '### 视角快照', '',
        '- ' + inline(note.viewEvidence.title),
        '- 结构来源 ' + inline(note.viewEvidence.sourceId) + ' · 修订 ' + inline(note.viewEvidence.sourceRevision),
        '- 相机参数 (' + note.viewEvidence.camera.join(', ') + ')',
        ...(note.viewEvidence.png ? ['- PNG 截图保存在 JSON 导出中。'] : []),
        '',
      ] : []),
      ...(note.references.length ? [
        '### 来源快照', '',
        ...note.references.map((source) => '- ' + sourceLines(source).map(inline).join(' · ')),
        '',
      ] : []),
      ...(annotations.length ? [
        '### 关联的工程标注', '',
        ...annotations.flatMap((annotation) => [
          '#### 标注 ' + inline(annotation.id) + ' · ' + sourceOrigins[annotation.origin],
          [
            annotation.structureId && '结构 ' + inline(annotation.structureId),
            annotation.measurementId && '测量 ' + inline(annotation.measurementId),
            annotation.position && '位置 (' + annotation.position.join(', ') + ')',
          ].filter(Boolean).join(' · '),
          '',
          ...literal(annotation.text),
          '',
        ]),
      ] : []),
      ...(note.revisions.length ? [
        '### 修订记录', '',
        ...note.revisions.flatMap((revision) => [
          '#### ' + revision.revisedAt + ' · ' + inline(revision.title), '',
          ...literal(revision.text),
          '',
        ]),
      ] : []),
    ]
  })
  return ['# ' + inline(scene.title), '', ...notes].join('\n')
}

export function notebookJson(scene: SceneDocument) {
  return JSON.stringify({
    format: 'microchem-notebook',
    version: 1,
    project: { id: scene.id, title: scene.title, revision: scene.revision },
    notes: scene.notes.map((note) => ({ ...note, annotationReferences: linkedAnnotations(scene, note) })),
  }, null, 2)
}
