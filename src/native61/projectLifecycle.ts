export type ProjectLifecycleEvent = {
  id: string
  kind: 'saved' | 'opened' | 'recovered' | 'modified'
  title: string
  revision: number
}

export function projectLifecycleMessage(event: ProjectLifecycleEvent): string {
  const title = event.title.trim() || '未命名工程'
  if (event.kind === 'saved') return `当前工程“${title}”已保存到本机文件（修订 ${event.revision}）；画布保存状态已同步。`
  if (event.kind === 'opened') return `已从本机文件重新打开工程“${title}”（修订 ${event.revision}）；Agent 当前上下文已同步到重开的画布。`
  if (event.kind === 'modified') return `当前工程“${title}”已有新的画布修改（修订 ${event.revision}）；尚未保存到工程文件。`
  return `已从本机自动恢复点载入工程“${title}”（修订 ${event.revision}）；这是恢复点，尚不能表示工程文件已保存。`
}
