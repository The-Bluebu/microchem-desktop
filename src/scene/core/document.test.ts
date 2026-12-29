import { describe, expect, it } from 'vitest'
import {
  createSceneDocument, createSceneHistory, decodeSceneDocument, encodeSceneDocument,
  executeSceneCommands, MAX_PROJECT_BYTES, redoScene, undoScene,
  type SceneCommand, type SceneMeasurement,
} from './index'

const water: SceneCommand = {
  type: 'structure.add',
  structure: { id: 'water', sourceId: 'water-model', kind: 'molecule', title: '水' },
}
const left: SceneCommand = { type: 'view.set', view: { id: 'left', structureId: 'water' } }
const bond: SceneMeasurement = {
  id: 'm1',
  kind: 'distance',
  structureId: 'water',
  structureRevision: 0,
  pointIds: ['O', 'H1'],
  coordinates: [[0, 0, 0], [0, 0, 0.957]],
  value: 0.957,
  unit: 'Å',
  coordinateMode: 'cartesian',
  method: 'Euclidean distance',
}

describe('Microchem project', () => {
  it('saves one project with stable IDs and immutable evidence', () => {
    const empty = createSceneHistory(createSceneDocument('课堂课件'))
    const created = executeSceneCommands(empty, [
      water, left, { type: 'measurement.upsert', measurement: bond },
      { type: 'note.upsert', note: { id: 'n1', title: '我的假设', text: '原文', evidence: [bond] } },
      { type: 'view.set', view: {
        id: 'left', structureId: 'water', selection: ['O', 'H1'],
        camera: [0, 0, 0, 28, 0, 0, 0, 1],
      } },
    ])
    const reloaded = decodeSceneDocument(encodeSceneDocument(created.document))
    expect(reloaded).toEqual(created.document)
    expect(reloaded.views[0]?.selection).toEqual(['O', 'H1'])
    expect(reloaded.notes[0]?.evidence[0]).toEqual(bond)

    const removed = executeSceneCommands(created, [{ type: 'structure.remove', id: 'water' }])
    expect(removed.document.views).toEqual([])
    expect(removed.document.measurements).toEqual([])
    expect(removed.document.notes[0]?.evidence[0]).toEqual(bond)
    expect(created.document.structures).toHaveLength(1)
  })

  it('validates a transaction without making partial changes and binds commands to revisions', () => {
    const empty = createSceneHistory(createSceneDocument())
    expect(() => executeSceneCommands(empty, [
      water,
      { type: 'view.set', view: { id: 'right', structureId: 'missing' } },
    ])).toThrow('引用的工程结构不存在')
    expect(empty.document.structures).toEqual([])

    const created = executeSceneCommands(empty, [left, water])
    expect(created.document.revision).toBe(1)
    expect(() => executeSceneCommands(created, [], 0)).toThrow('工程已修改')
    expect(() => executeSceneCommands(created, [water])).toThrow('同 ID')

    const previous = undoScene(created)
    expect(previous.document.structures).toEqual([])
    expect(previous.document.revision).toBe(2)
    const restored = redoScene(previous)
    expect(restored.document.structures).toEqual(created.document.structures)
    expect(restored.document.revision).toBe(3)
    const divergent = executeSceneCommands(previous, [{ type: 'scene.rename', title: '另一工程' }])
    expect(redoScene(divergent)).toBe(divergent)
  })

  it('round-trips and edits a versioned experiment checkpoint without changing old document data', () => {
    const legacy = executeSceneCommands(createSceneHistory(createSceneDocument()), [water, left])
    expect(encodeSceneDocument(legacy.document)).not.toContain('experimentClips')
    const clip = { id: 'experiment-1', title: '磷酸三元平衡', modelId: 'phosphate', modelRevision: 1,
      progress: .75, parameters: { mode: 'titration', total: .05, acid: 25, base: .01 } }
    const withExperiment = executeSceneCommands(legacy, [{ type: 'experiment.upsert', clip }])
    const recovered = decodeSceneDocument(encodeSceneDocument(withExperiment.document))
    expect(recovered.structures).toEqual(legacy.document.structures)
    expect(recovered.views).toEqual(legacy.document.views)
    expect(recovered.experimentClips).toEqual([clip])

    const edited = executeSceneCommands(withExperiment, [{ type: 'experiment.upsert', clip: { ...clip, progress: 1 } }])
    expect(edited.document.experimentClips).toEqual([{ ...clip, progress: 1 }])
    expect(undoScene(edited).document.experimentClips).toEqual([clip])
    expect(executeSceneCommands(edited, [{ type: 'experiment.remove', id: clip.id }]).document.experimentClips).toEqual([])

    expect(() => executeSceneCommands(edited, [{ type: 'experiment.upsert', clip: { ...clip, progress: 1.01 } }])).toThrow('无效工程')
    expect(() => decodeSceneDocument(JSON.stringify({ ...recovered, experimentClips: [clip, clip] }))).toThrow('ID 必须唯一')
    expect(() => decodeSceneDocument(JSON.stringify({ ...recovered, experimentClips: [{ ...clip, parameters: { extra: { mode: 'x' } } }] })))
      .toThrow('无效工程')
  })

  it('round-trips bounded redox equation text and rejects it in unrelated experiments', () => {
    const initial = createSceneHistory(createSceneDocument())
    const halfReactions = { first: '2 I⁻(aq) → I₂(s) + 2 e⁻', second: '' }
    const clip = { id: 'custom-redox', title: '自拟半反应草稿', modelId: 'redoxBridge',
      modelRevision: 1, progress: 0, parameters: {}, halfReactions }
    const withDraft = executeSceneCommands(initial, [{ type: 'experiment.upsert', clip }])
    expect(decodeSceneDocument(encodeSceneDocument(withDraft.document)).experimentClips).toEqual([clip])
    for (const invalid of [
      { ...clip, modelId: 'phosphate' },
      { ...clip, halfReactions: { ...halfReactions, first: 'A'.repeat(321) } },
      { ...clip, halfReactions: { ...halfReactions, second: 'A' + String.fromCharCode(0) + 'B' } },
    ]) {
      expect(() => executeSceneCommands(initial, [{ type: 'experiment.upsert', clip: invalid }])).toThrow('无效工程')
    }
  })

  it('rejects inconsistent notes, group cycles, damaged, future, and oversized documents', () => {
    const scene = createSceneHistory(createSceneDocument())
    expect(() => executeSceneCommands(scene, [
      water,
      { type: 'measurement.upsert', measurement: { ...bond, unit: '°' } },
    ])).toThrow('测量单位')
    expect(() => executeSceneCommands(scene, [
      { type: 'group.upsert', group: { id: 'g1', title: '一', parentId: 'g2' } },
      { type: 'group.upsert', group: { id: 'g2', title: '二', parentId: 'g1' } },
    ])).toThrow('形成循环')
    expect(() => decodeSceneDocument('{')).toThrow('不是有效的 JSON')
    expect(() => decodeSceneDocument(JSON.stringify({ ...scene.document, schemaVersion: 2 })))
      .toThrow('更新版本')
    expect(() => decodeSceneDocument('晶'.repeat(Math.floor(MAX_PROJECT_BYTES / 3) + 1)))
      .toThrow('超过 4 MiB')
    expect(() => decodeSceneDocument(JSON.stringify({
      ...scene.document, structures: Array.from({ length: 130_000 }, () => ({})),
    }))).toThrow('数据项过多')
  })

  it('reads old reaction clips and accepts the wider second-amount bound used by lead iodide', () => {
    const base = JSON.parse(encodeSceneDocument(createSceneDocument('碘化铅课件')))
    const clip = {
      id: 'clip-lead-iodide', title: '碘化铅', reactionId: 'rx-reviewed-lead-iodide', reactionRevision: 1,
      origin: 'library', parameters: { first: 4, second: 4, equilibriumK: 10, volume: 1 },
      progress: .5, speed: 1, layers: { macro: true, micro: true, equation: true, quantity: true },
    }
    const oldProject = decodeSceneDocument(JSON.stringify({ ...base, reactionClips: [clip] }))
    expect(oldProject.reactionClips?.[0]?.parameters.second).toBe(4)
    const widened = decodeSceneDocument(JSON.stringify({
      ...base, reactionClips: [{ ...clip, parameters: { ...clip.parameters, second: 200 } }],
    }))
    expect(widened.reactionClips?.[0]?.parameters.second).toBe(200)
    expect(() => decodeSceneDocument(JSON.stringify({
      ...base, reactionClips: [{ ...clip, parameters: { ...clip.parameters, second: 201 } }],
    }))).toThrow()
  })
})
