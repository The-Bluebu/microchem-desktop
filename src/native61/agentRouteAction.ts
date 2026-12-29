import type { Action } from './conversation'
import type { AgentRoute } from './aiFirstRouter'

/** A successful lookup needs a grounded explanation, not the separate JSON decision protocol. */
export function actionForAgentRoute(route: Pick<AgentRoute, 'action'>): Action | undefined {
  switch (route.action) {
    case 'view':
    case 'answer': return undefined
    case 'search': return 'explain'
    case 'structure': return 'structure'
    case 'plan': return 'plan'
    case 'molecule': return 'molecule'
    case 'exercise': return 'exercise'
    case 'dilution': return 'dilution'
    case 'scene': return 'scene'
    case 'equation': return 'equation'
    case 'measure': return 'measure'
  }
}
