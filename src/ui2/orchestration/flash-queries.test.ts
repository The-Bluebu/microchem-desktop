import { describe, expect, it } from 'vitest'
import { buildP3Prompt, type P3PromptState } from './model'

function state(overrides: Partial<P3PromptState> = {}): P3PromptState {
  return {
    goal: '展示氯化钠', scopeId: 'scope', projectId: 'project',
    draftSummary: {}, plan: [], recentResults: [],
    modelTurns: 0, toolCalls: 0, limits: { maxModelCalls: 8, maxToolCalls: 12, maxNodes: 12 },
    ...overrides,
  }
}

const latestSearch: P3PromptState['recentResults'][number] = {
  nodeId: 'find', tool: 'resource.search', ok: true, summary: '找到候选',
  output: { results: [{ sourceId: 'source-123', name: 'NaCl' }] },
}

describe('buildP3Prompt flash queries', () => {
  it('keeps $ref guidance and pointLabels visibility with an empty draft and a completed search', () => {
    const prompt = buildP3Prompt(state({ draftSummary: {}, recentResults: [latestSearch] }))
    expect(prompt.length).toBeLessThanOrEqual(4000)
    expect(prompt).toContain('results.0.sourceId')
    expect(prompt).toContain('{"$ref":"s1.字段.路径"}')
    expect(prompt).toContain('pointLabels')
    expect(prompt).toContain('source-123')
  })
})
