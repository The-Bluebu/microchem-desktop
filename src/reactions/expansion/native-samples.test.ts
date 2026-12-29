import { NativeDraftSandbox } from '../../ui2/draft-sandbox/tools'
import { createSceneDocument, decodeSceneDocument, encodeSceneDocument } from '../../scene/core'
import { nativeExperimentRunIds } from './agent-capabilities'
import { fileURLToPath } from 'node:url'
import { webcrypto } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, afterEach, vi } from 'vitest'
import { describe, expect, it } from 'vitest'
import { runNativeExperiment } from './agent-capabilities'
import { nativeSamples } from './native-samples'
import { readCheckpoint } from './experimentCheckpoint'

describe('native workbench sampling', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', webcrypto)
    vi.stubGlobal('fetch', async (file: string) => {
      if (!/^\/(structures|crystal-library)\//.test(file)) throw new Error(file)
      const bytes = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../public', file.slice(1)))
      return { ok: true, text: () => bytes.toString(), arrayBuffer: () => Uint8Array.from(bytes).buffer }
    })
  })
  afterEach(() => { vi.unstubAllGlobals() })
  it.each(nativeExperimentRunIds)('%s runs through sandbox and survives the v1 codec', async modelId => {
    const document = createSceneDocument('workflow')
    const sandbox = new NativeDraftSandbox({ initialDocument: document, sources: async () => [] })
    const ctx = { taskId: 'test', nodeId: 'run', scopeId: 'one', projectId: document.id, signal: new AbortController().signal }
    const outcome = await sandbox.execute('experiment.run', { modelId, parameters: {}, progress: .5 }, ctx)
    const restored = decodeSceneDocument(encodeSceneDocument(outcome.document!)).experimentClips![0]!
    expect(restored.modelId).toBe(modelId)
    expect(restored.parameters).toEqual(outcome.output.parameters)
    expect(outcome.output.nativeResult).toBeTruthy()
    expect(document.experimentClips ?? []).toHaveLength(0)
  })
  it.each(nativeSamples)('$modelId validates, samples and restores from the same checkpoint', async ({modelId}) => {
    for (const progress of [0, .375, 1]) {
      const {parameters, sample} = await runNativeExperiment(modelId, {}, progress)
      const parsed = readCheckpoint(modelId, { modelId, id: 'test', title: modelId, modelRevision: 1, parameters: JSON.parse(JSON.stringify(parameters)), progress })
      expect(parsed).toEqual(parameters)
      expect(Object.keys(sample.values).length).toBeGreaterThan(0)
      expect(JSON.parse(JSON.stringify(sample.values))).toEqual(sample.values)
      expect((await runNativeExperiment(modelId, parameters, progress)).sample).toEqual(sample)
    }
  })
})
