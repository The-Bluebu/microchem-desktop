// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createSceneDocument, createSceneHistory, executeSceneCommands, undoScene } from '../core'
import { confirmPlan, createDraftPlan, selectedContext } from './policy'

function setup() {
  return executeSceneCommands(createSceneHistory(createSceneDocument('私人标题')), [
    { type: 'structure.add', structure: { id: 'water', sourceId: 'water-source', title: '水', kind: 'molecule' } },
    { type: 'structure.add', structure: { id: 'ammonia', sourceId: 'ammonia-source', title: '氨', kind: 'molecule' } },
    { type: 'note.upsert', note: { id: 'private', title: '私人笔记', text: '编辑者的原话' } },
  ])
}

describe('scene AI action permission', () => {
  it('sends only explicitly selected fields and no project title or notebook entries', () => {
    const { document } = setup()
    expect(selectedContext(document, [])).toEqual([])
    expect(selectedContext(document, ['water', 'unknown'])).toEqual([
      { id: 'water', sourceId: 'water-source', kind: 'molecule', selection: [], measurements: [], limitations: [] },
    ])
  })

  it('accepts a previewed plan in one undoable transaction without modifying notes or facts', async () => {
    const history = setup()
    const plan = await createDraftPlan(history.document, ['water', 'ammonia'], [
      { type: 'comparison', leftId: 'water', rightId: 'ammonia' },
      { type: 'annotation', structureId: 'water', text: '待核验的标注' },
      { type: 'step', title: '教学提示', description: '对比', structureIds: ['water'] },
    ])
    expect(history.document.annotations).toHaveLength(0)
    const commands = await confirmPlan(plan, history.document)
    const applied = executeSceneCommands(history, commands, plan.revision)
    expect(applied.document.views.map((view) => view.structureId)).toEqual(['water', 'ammonia'])
    expect(applied.document.annotations[0]?.origin).toBe('ai')
    expect(applied.document.steps[0]?.origin).toBe('ai')
    expect(applied.document.notes).toEqual(history.document.notes)
    expect(undoScene(applied).document.views).toEqual(history.document.views)
    await expect(confirmPlan(plan, applied.document)).rejects.toThrow('工程已变动')
    await expect(confirmPlan({ ...plan, fingerprint: 'changed' }, history.document)).rejects.toThrow('草稿与预览不一致')
  })

  it('rejects out-of-scope IDs, overwrite attempts and unsupported commands', async () => {
    const { document } = setup()
    await expect(createDraftPlan(document, ['water'], [
      { type: 'annotation', structureId: 'ammonia', text: '越界' },
    ])).rejects.toThrow('未授权对象')
    await expect(createDraftPlan(document, ['water'], [
      { type: 'annotation', structureId: 'water', text: '尝试覆盖', id: 'existing' },
    ])).rejects.toThrow('草稿格式无效')
    await expect(createDraftPlan(document, ['water'], [{ type: 'note.remove', id: 'private' }]))
      .rejects.toThrow('草稿格式无效')
  })
})
