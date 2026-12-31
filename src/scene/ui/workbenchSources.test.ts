import { expect, it, vi } from 'vitest'
import { loadWorkbenchSources } from './workbenchSources'

const state = vi.hoisted(() => ({ packs: [] as string[], load: vi.fn() }))
vi.mock('../../catalog/api', () => ({ installedExtensionPacks: () => state.packs }))
vi.mock('./sources', () => ({ loadSceneSources: state.load }))

it('shares one healthy catalogue, retries partial loads and ignores stale failures', async () => {
  const ok = { records: [], warnings: [] }
  const partial = { records: [], warnings: ['offline'] }
  state.load.mockResolvedValueOnce(partial).mockRejectedValueOnce(new Error('failed'))
    .mockResolvedValue(ok)
  expect(await loadWorkbenchSources()).toBe(partial)
  await expect(loadWorkbenchSources()).rejects.toThrow('failed')
  const first = loadWorkbenchSources()
  expect(loadWorkbenchSources()).toBe(first)
  await first
  expect(loadWorkbenchSources()).toBe(first)
  state.packs = ['biomolecule-gallery']
  state.load.mockResolvedValueOnce(partial)
  const stale = loadWorkbenchSources()
  state.packs = []
  const latest = loadWorkbenchSources()
  await stale
  expect(loadWorkbenchSources()).toBe(latest)
  expect(state.load).toHaveBeenCalledTimes(5)
})
