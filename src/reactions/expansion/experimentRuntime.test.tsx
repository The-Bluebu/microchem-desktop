import { hasExperimentClock, nativeExperimentRunIds } from './agent-capabilities'
import { experiments } from './registry'
import { Suspense } from 'react'
import { act, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ReactionPlaybackRuntime } from '../agent/runtime'
import { SimulationTimeline } from '../simulation/timeline'
import { ExperimentRuntimeContext, experimentBinding, experimentTimelineId, useExperimentTimeline } from './experimentRuntime'
import { createSceneDocument } from '../../scene/core'
import { NativeDraftSandbox } from '../../ui2/draft-sandbox/tools'

// jsdom has no Canvas2D. Only the mounted controller is tested here, not raster output.
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => { vi.restoreAllMocks() })

it('controls only the mounted version and respects cancellation, prediction locks and manual takeover', async () => {
  const runtime = new ReactionPlaybackRuntime()
  const initialDocument = createSceneDocument('实验')
  const scope = 'current'
  const manual = { current: false }
  const sandbox = new NativeDraftSandbox({ initialDocument, sources: async () => [], reactionRuntime: runtime, reactionRuntimeScopeId: scope })
  const ctx = { taskId: 'test', nodeId: 'start', scopeId: scope, projectId: initialDocument.id, signal: new AbortController().signal }
  const result = await sandbox.execute('experiment.run', { modelId: 'hydrolysis', parameters: {}, progress: .3 }, ctx)
  sandbox.commit({ document: result.document!, presentation: result.presentation! })
  const clip = result.document!.experimentClips![0]!
  const timeline = new SimulationTimeline(1000, { request: () => 1, cancel: () => {} })
  const id = experimentTimelineId(clip.modelId)
  const key = experimentBinding(clip)
  const control = (action: string) => sandbox.execute('experiment.control',
    { modelId: clip.modelId, clipId: clip.id, action }, { ...ctx, nodeId: action })
  function Host({ enabled }: { enabled: boolean }) {
    useExperimentTimeline(timeline, enabled)
    return null
  }
  const view = (enabled: boolean) => <ExperimentRuntimeContext.Provider value={{ runtime, scope, clip, manual }}>
    <Host enabled={enabled}/>
  </ExperimentRuntimeContext.Provider>
  const screen = render(view(false))
  expect(runtime.status('another', id, key)).toBeUndefined()
  expect(runtime.status(scope, id, experimentBinding({ ...clip, progress: .8 }))).toBeUndefined()
  await expect(control('play')).rejects.toThrow(/预测/)
  screen.rerender(view(true))
  const cancel = new AbortController()
  cancel.abort()
  await expect(runtime.control(scope, id, key, 'play', undefined, cancel.signal)).rejects.toThrow(/取消/)
  expect(timeline.snapshot.playing).toBe(false)
  expect((await control('play')).output.playing).toBe(true)
  manual.current = true
  expect((await control('pause')).output.playing).toBe(false)
  expect((await control('status')).output.manual).toBe(true)
  await expect(control('resume')).rejects.toThrow(/接管/)
  await expect(control('step')).rejects.toThrow(/接管/)
  screen.unmount()
  await expect(control('status')).rejects.toThrow(/挂载/)
})

const cases = nativeExperimentRunIds.filter(hasExperimentClock).map(modelId => ({ modelId, parameters: {} }))
cases.push({ modelId: 'sulfurDistribution', parameters: { prediction: 'water', revealed: true } },
  { modelId: 'sulfurAqueous', parameters: { predictedForm: 'neutral', revealed: true } })
it.each(cases)('mounts $modelId with $parameters and registers its clock', async ({ modelId, parameters }) => {
  const initialDocument = createSceneDocument('时间轴')
  const sandbox = new NativeDraftSandbox({ initialDocument, sources: async () => [] })
  const signal = new AbortController().signal
  const ctx = { taskId: 'mount', nodeId: 'first', scopeId: 'current', projectId: initialDocument.id, signal }
  const { document } = await sandbox.execute('experiment.run', { modelId, parameters, progress: .5 }, ctx)
  const clip = document!.experimentClips![0]!
  const runtime = new ReactionPlaybackRuntime()
  const scope = 'current'
  const Workbench = experiments[modelId].Workbench
  const id = experimentTimelineId(modelId)
  const key = experimentBinding(clip)
  const state = () => runtime.status(scope, id, key)
  const host = render(<ExperimentRuntimeContext.Provider value={{ runtime, scope, clip, manual: { current: false } }}>
    <Suspense fallback={null}><Workbench checkpoint={clip} /></Suspense>
  </ExperimentRuntimeContext.Provider>)
  try {
    await waitFor(() => expect(state()?.mounted).toBe(true), { timeout: 3000 })
    expect(state()?.progress).toBeCloseTo(clip.progress, 4)
    await act(async () => {
      if (['sulfurDistribution', 'sulfurAqueous'].includes(modelId) && !clip.parameters.revealed) {
        await expect(runtime.control(scope, id, key, 'play', undefined, signal)).rejects.toThrow(/预测/)
      } else {
        expect((await runtime.control(scope, id, key, 'play', undefined, signal)).playing).toBe(true)
        expect((await runtime.control(scope, id, key, 'pause', undefined, signal)).playing).toBe(false)
      }
    })
  } finally { host.unmount() }
  expect(state()?.mounted).toBe(false)
})
