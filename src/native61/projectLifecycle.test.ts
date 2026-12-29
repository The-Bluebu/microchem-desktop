import { describe, expect, it } from 'vitest'
import { projectLifecycleMessage, type ProjectLifecycleEvent } from './projectLifecycle'

describe('project lifecycle status shown in the agent transcript', () => {
  const event: ProjectLifecycleEvent = { id: 'event-1', kind: 'saved', title: 'NaCl 课堂演示', revision: 8 }

  it('distinguishes a file save from opening and from loading a recovery point', () => {
    expect(projectLifecycleMessage(event)).toContain('已保存到本机文件')
    expect(projectLifecycleMessage({ ...event, kind: 'opened' })).toContain('重新打开工程')
    expect(projectLifecycleMessage({ ...event, kind: 'recovered' })).toContain('尚不能表示工程文件已保存')
    expect(projectLifecycleMessage({ ...event, kind: 'modified' })).toContain('尚未保存到工程文件')
  })
})
