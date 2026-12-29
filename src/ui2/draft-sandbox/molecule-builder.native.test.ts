import { expect, it, vi } from 'vitest'
import { createSceneDocument } from '../../scene/core'
import { NativeDraftSandbox } from './tools'

const enabled = import.meta.env.VITE_MICROCHEM_NATIVE_CHEM_SMOKE === '1'

it.skipIf(!enabled)('uses the real local RDKit API to generate ethanol, lactate and two-center threonine snapshots', async () => {
  const origin = import.meta.env.VITE_MICROCHEM_CHEM_API_ORIGIN ?? 'http://127.0.0.1:18000'
  const nativeFetch = globalThis.fetch.bind(globalThis)
  const request = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const target = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url, origin)
    const nodeInit = { ...init }
    delete nodeInit.signal // jsdom's AbortSignal is from another realm than Node's undici fetch.
    if (init?.signal?.aborted) return Promise.reject(init.signal.reason ?? new DOMException('Aborted', 'AbortError'))
    return nativeFetch(target, nodeInit)
  })
  vi.stubGlobal('fetch', request)
  window.fetch = request as typeof window.fetch
  try {
    const controller = new AbortController()
    const sandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('native RDKit molecule smoke') })
    const context = { taskId: 'native-rdkit-smoke', scopeId: 'native-rdkit-smoke', projectId: 'native-rdkit-smoke', signal: controller.signal }
    const ethanol = await sandbox.execute('molecule.create_from_structure', { name: '乙醇候选', structure: 'CCO', format: 'smiles', expectedFormula: 'C2H6O' }, { ...context, nodeId: 'ethanol' })
    expect(ethanol.output).toMatchObject({ formula: 'C2H6O', forceField: expect.any(String), sourceRecordResolved: false })
    expect(ethanol.reviewItems[0]?.state).toBe('pending')
    expect(ethanol.document?.structures[0]?.snapshot?.data).toContain('V2000')
    sandbox.commit({ document: ethanol.document!, presentation: ethanol.presentation! })

    const lactate = await sandbox.execute('molecule.create_from_structure', { name: '乳酸手性候选', structure: 'C[C@@H](O)C(=O)O', format: 'smiles', expectedFormula: 'C3H6O3' }, { ...context, nodeId: 'lactate' })
    expect(lactate.output).toMatchObject({ formula: 'C3H6O3', assignedStereocenters: 1, unassignedStereocenters: 0, stereochemistryPreserved: true })
    expect(lactate.reviewItems[0]?.state).toBe('pending')
    expect(lactate.document?.structures).toHaveLength(2)
    expect(lactate.document?.structures[1]?.snapshot?.data).toContain('V2000')
    expect(lactate.document?.structures[1]?.snapshot?.normalizedSmiles).toBe('C[C@@H](O)C(=O)O')
    sandbox.commit({ document: lactate.document!, presentation: lactate.presentation! })

    const threonineSandbox = new NativeDraftSandbox({ initialDocument: createSceneDocument('native threonine smoke') })
    const threonine = await threonineSandbox.execute('molecule.create_from_structure', {
      name: '苏氨酸手性候选', structure: 'C[C@@H](O)[C@H](N)C(=O)O', format: 'smiles', expectedFormula: 'C4H9NO3',
    }, { ...context, projectId: 'native-threonine-smoke', scopeId: 'native-threonine-smoke', nodeId: 'threonine' })
    expect(threonine.output).toMatchObject({ formula: 'C4H9NO3', assignedStereocenters: 2, unassignedStereocenters: 0, stereochemistryPreserved: true })
    expect(threonine.reviewItems[0]?.state).toBe('pending')
    expect(threonine.document?.structures).toHaveLength(1)
    expect(threonine.document?.structures[0]?.snapshot?.data).toContain('V2000')
    expect(request.mock.calls.length).toBeGreaterThanOrEqual(12)
  } finally {
    vi.unstubAllGlobals()
  }
})
