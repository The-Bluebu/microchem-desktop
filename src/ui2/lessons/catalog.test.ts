import { describe, expect, it } from 'vitest'
import { templates } from '../../data/templates'
import { builtinTasks } from '../../student/tasks'
import { createSceneDocument, decodeSceneDocument, encodeSceneDocument } from '../../scene/core'
import { NativeDraftSandbox } from '../draft-sandbox/tools'
import { assets, findAssets, getBuiltinStep, isLessonStep, resolveStep } from './catalog'

const sandbox = () => new NativeDraftSandbox({ initialDocument: createSceneDocument('独立副本') })
const ctx = { taskId: 'lesson-check', nodeId:'create', scopeId:'demo', projectId:'demo', signal: new AbortController().signal }
describe('built-in teaching sources and v1 teaching copies', () => {
  it('matches titles, normalizes formula subscripts and filters by kind', () => {
    expect(new Set(assets.map(a => a.assetId)).size).toBe(48)
    expect(['template','lesson','scenario','exercise'].map(k => assets.filter(a => a.kind === k).length)).toEqual([6,5,27,10])
    expect(findAssets('NH₃', 'scenario')[0]?.assetId).toBe('scenario:vsepr-nh3')
    expect(findAssets('NH3   搭建','exercise')[0]?.assetId).toBe('exercise:build-ammonia')
    expect(findAssets('no-such-asset')).toEqual([])
  })

  it.each(assets)('reads, previews and round-trips all steps for $assetId without mutating the source', async asset => {
    const box = sandbox()
    const before = JSON.stringify(asset)
    const assetId = asset.assetId
    const read = (await box.execute('lesson.read',{assetId},ctx)).output
    expect(read.steps).toHaveLength(asset.steps.length)
    if (asset.scenario) expect(read.binding).toMatchObject({scenarioId:asset.scenario.id})
    const preview = await box.execute('lesson.open',{assetId},ctx)
    expect(getBuiltinStep(preview.presentation!.lessonFocus!)?.asset.assetId).toBe(assetId)
    const scene = (await box.execute('lesson.compose',{parts:[{assetId}]},ctx)).document!
    expect(box.snapshot.document.steps).toHaveLength(0)
    const doc = decodeSceneDocument(encodeSceneDocument(scene))
    expect(doc.steps).toHaveLength(asset.steps.length)
    doc.steps.forEach((step,i) => {
      expect(resolveStep(doc,step).source).toMatchObject({index:i,asset:{assetId}})
      expect(step.description).toBe(asset.steps[i]!.text)
      expect(isLessonStep({...step,id:step.id.replaceAll('.',':')})).toBe(false)
    })
    expect(JSON.stringify(asset)).toBe(before)
  })

  it('does not expose private templates, grading actions or solution data', async () => {
    const box = sandbox()
    templates.push({...templates[0]!, id:'private-lesson',title:'private-class-title'})
    try {
      expect((await box.execute('lesson.search',{query:'private-class-title'},ctx)).output.count).toBe(0)
      await expect(box.execute('lesson.read',{assetId:'template:private-lesson'},ctx)).rejects.toThrow()
    } finally { templates.pop() }
    for (const t of builtinTasks) {
      const assetId = 'exercise:' + t.id
      const data = (await box.execute('lesson.read',{assetId},ctx)).output
      expect(data.steps).toEqual([{position:1,text:t.prompt,title:t.title}])
      expect(JSON.stringify(data)).not.toMatch(/targets|rubric|hints|answerExplanation|learningObjectives|typicalErrors/i)
      expect(JSON.stringify(data)).not.toContain(t.answerExplanation)
      await expect(box.execute('lesson.open',{assetId, submit:true},ctx)).rejects.toThrow()
    }
  })

  it('rejects stale, foreign and duplicate bindings and respects cancellation', async () => {
    const box = sandbox()
    const assetId = assets[0]!.assetId
    const created = await box.execute('lesson.compose',{parts:[{assetId}]},ctx)
    const steps = created.document!.steps
    const order = steps.map(s => s.id).reverse()
    const other = sandbox()
    await expect(other.execute('lesson.revise',{order},ctx)).rejects.toThrow()
    await expect(other.execute('teaching.explain',{lessonStepId:order[0], text:'不应挂入其他工程'},ctx)).rejects.toThrow()
    const copy = new NativeDraftSandbox({initialDocument:created.document!})
    expect((await copy.execute('lesson.read',{current:true},ctx)).output.count).toBe(steps.length)
    await expect(copy.execute('lesson.revise',{order:[order[0],order[0]]},ctx)).rejects.toThrow()
    for (const part of [{assetId,positions:[190]},{clipId:'missing'},{assetId,structureIds:['foreign']}])
      await expect(copy.execute('lesson.compose',{parts:[part]},ctx)).rejects.toThrow()
    await expect(copy.execute('lesson.compose',{parts:[{assetId}]},{...ctx,signal:AbortSignal.abort()})).rejects.toThrow()
    expect(copy.snapshot.document.steps).toEqual(steps)
  })
})
