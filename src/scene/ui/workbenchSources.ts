import { installedExtensionPacks } from '../../catalog/api'
import { loadSceneSources } from './sources'

// Only the bundled catalogue is shared. Project data, coordinates and
// independent evidence recomputations continue to use their own loaders.
let current: { key: string; pending: ReturnType<typeof loadSceneSources> } | undefined

export function loadWorkbenchSources() {
  const key = JSON.stringify(installedExtensionPacks())
  if (current?.key === key) return current.pending
  const pending = loadSceneSources()
  current = { key, pending }
  const invalidate = () => {
    if (current?.pending === pending) current = undefined
  }
  void pending.then(result => {
    if (result.warnings.length) invalidate()
  }, invalidate)
  return pending
}
