import { describe, expect, it } from 'vitest'
import { actionForAgentRoute } from './agentRouteAction'

describe('Agent route continuation', () => {
  it('continues a resource lookup with a grounded explanation instead of a second JSON decision', () => {
    expect(actionForAgentRoute({
      action: 'search',
    })).toBe('explain')
  })

  it('preserves native planning and creation actions', () => {
    expect(actionForAgentRoute({ action: 'plan' })).toBe('plan')
    expect(actionForAgentRoute({ action: 'molecule' })).toBe('molecule')
    expect(actionForAgentRoute({ action: 'measure' })).toBe('measure')
    expect(actionForAgentRoute({ action: 'answer' })).toBeUndefined()
  })
})
