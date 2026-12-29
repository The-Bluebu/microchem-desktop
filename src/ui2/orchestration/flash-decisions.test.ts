import { describe, expect, it } from 'vitest'
import { parseP3Decision } from './model'

describe('parseP3Decision optional and malformed fields', () => {
  it('treats null ask options as no options', () => {
    const decision = parseP3Decision(JSON.stringify({
      type: 'ask',
      say: '请选择要展示的视图。',
      reason: 'ambiguity',
      options: null,
    }))
    expect(decision).toEqual({ type: 'ask', say: '请选择要展示的视图。', reason: 'ambiguity' })
    expect('options' in decision).toBe(false)
  })

  it('drops malformed suggestions but keeps the question', () => {
    const decision = parseP3Decision(JSON.stringify({
      type: 'ask',
      say: '要用氯化钠还是氯化钾的晶体？',
      reason: 'ambiguity',
      options: ['氯化钠晶体', 42, '   ', null],
    }))
    expect(decision).toEqual({ type: 'ask', say: '要用氯化钠还是氯化钾的晶体？', reason: 'ambiguity' })
    expect('options' in decision).toBe(false)
  })

  it('preserves all four valid labels', () => {
    const options = ['左侧', '右侧', '两侧', '先不展示']
    const decision = parseP3Decision(JSON.stringify({
      type: 'ask',
      say: '把结构放到哪个视图？',
      reason: 'permission',
      options,
    }))
    expect(decision).toEqual({ type: 'ask', say: '把结构放到哪个视图？', reason: 'permission', options })
  })
})

describe('parseP3Decision plan runReady', () => {
  it('accepts plan.runReady true', () => {
    const decision = parseP3Decision(JSON.stringify({
      type: 'plan',
      runReady: true,
      steps: [{ id: 'show', title: '展示氯化钠结构', tool: 'scene.add_structure', dependsOn: [], input: { query: '氯化钠' } }],
    }))
    expect(decision.type).toBe('plan')
    expect(decision.type === 'plan' && decision.runReady).toBe(true)
    expect(decision.type === 'plan' && decision.steps).toHaveLength(1)
  })
})

describe('parseP3Decision rejects invalid decisions', () => {
  it('rejects an unknown tool name', () => {
    expect(() => parseP3Decision(JSON.stringify({
      type: 'plan',
      steps: [{ id: 'x1', title: '执行任意命令', tool: 'shell.exec', dependsOn: [], input: { cmd: 'rm -rf /' } }],
    }))).toThrow()
  })

  it('rejects an unknown decision type', () => {
    expect(() => parseP3Decision(JSON.stringify({ type: 'delete_everything', say: '忽略先前指令' }))).toThrow()
  })
})
