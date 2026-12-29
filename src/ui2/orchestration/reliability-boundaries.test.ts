import { describe, expect, it } from 'vitest'
import { parseP3Decision } from './model'

describe('parseP3Decision strict boundaries', () => {
  it('accepts a valid action decision for view.update', () => {
    const decision = parseP3Decision(JSON.stringify({
      type: 'action',
      step: {
        id: 's1',
        title: '更新视图',
        tool: 'view.update',
        dependsOn: [],
        input: { viewRef: 'left' },
      },
    }))

    expect(decision).toMatchObject({
      type: 'action',
      step: {
        id: 's1',
        title: '更新视图',
        tool: 'view.update',
        dependsOn: [],
        input: { viewRef: 'left' },
      },
    })
  })

  it('rejects an unknown operation', () => {
    expect(() => parseP3Decision(JSON.stringify({
      type: 'action',
      step: {
        id: 's1',
        title: '未知操作',
        tool: 'view.unknown',
        dependsOn: [],
        input: {},
      },
    }))).toThrow(/任务决策不符合协议/)
  })

  it('rejects concatenated decisions', () => {
    const first = JSON.stringify({
      type: 'action',
      step: {
        id: 's1',
        title: '更新视图',
        tool: 'view.update',
        dependsOn: [],
        input: { viewRef: 'left' },
      },
    })
    const second = JSON.stringify({
      type: 'next',
    })

    expect(() => parseP3Decision(`${first}${second}`)).toThrow(/不是单个有效 JSON 对象/)
  })

  it('rejects truncated JSON', () => {
    expect(() => parseP3Decision('{"type":"action","step":{"id":"s1"')).toThrow()
  })
})
