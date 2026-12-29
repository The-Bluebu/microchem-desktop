export type ViewTool = (view: import('./aiFirstRouter').ViewIntent, context: AgentCanvasContext) => string
export type AgentCanvasContext = {
  projectId?: string
  scopeVersion?: number
  sessionId?: string
  viewSummary?: string
  title: string
  resources: string[]
  formulas: string[]
  measurements: string[]
  revision: number
  /** Local-only identity used to reject stale measurement requests; never formatted for the model. */
  activeStructureId?: string
  /** Runtime active structure information, only sent after the existing canvas-consent checkbox is enabled. */
  activeStructure?: string
  pointLabels?: string[]
}

export function canvasScopeKey(context: AgentCanvasContext) {
  return JSON.stringify([context.projectId, context.sessionId, context.scopeVersion ?? 1])
}

/** A deliberately small, teacher-approved summary. Never includes coordinates, file paths, object IDs, or notes. */
export function formatAgentCanvasContext(context: AgentCanvasContext) {
  const lines = [
    `工程名称：${context.title}`,
    context.viewSummary || '',
    context.resources.length ? `当前原生资源：${context.resources.join('、')}` : '',
    context.formulas.length ? `结构式：${context.formulas.join('、')}` : '',
    context.measurements.length ? `本机测量：${context.measurements.join('；')}` : '',
    context.activeStructure ? `当前活动结构：${context.activeStructure}` : '',
    context.pointLabels?.length ? `当前可测量点（元素与画布编号，不含坐标）：${context.pointLabels.slice(0, 72).join('、')}` : '',
  ].filter(Boolean)
  return lines.join('\n').slice(0, 1200)
}
