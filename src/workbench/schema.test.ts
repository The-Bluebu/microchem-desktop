import { describe, expect, it } from 'vitest'
import { reasoningLessons, scenarios } from './lessons'
import { CausalGraphSchema, ModelActionSchema, ReasoningLessonSchema, TeachingScenarioSchema } from './schema'

describe('Stage 4 reasoning schemas', () => {
  it('validates every built-in scene and lesson', () => {
    scenarios.forEach((scenario) => expect(TeachingScenarioSchema.safeParse(scenario).success).toBe(true))
    reasoningLessons.forEach((lesson) => expect(ReasoningLessonSchema.safeParse(lesson).success).toBe(true))
  })
  it('rejects arbitrary scripts and CSS/DOM payloads', () => {
    expect(ModelActionSchema.safeParse({ type: 'eval', script: 'alert(1)' }).success).toBe(false)
    expect(ModelActionSchema.safeParse({ type: 'setVisibility', target: 'model', visible: true, css: 'body{}' }).success).toBe(false)
  })
  it('rejects causal cycles', () => {
    const graph = { nodes: [{ id: 'a', claim: 'a', evidence: 'a', scope: 'a', linkedModelSelection: [] }, { id: 'b', claim: 'b', evidence: 'b', scope: 'b', linkedModelSelection: [] }], edges: [{ id: 'ab', from: 'a', to: 'b', relation: 'causes', label: 'a' }, { id: 'ba', from: 'b', to: 'a', relation: 'causes', label: 'b' }] }
    expect(CausalGraphSchema.safeParse(graph).success).toBe(false)
  })
  it('requires a real reviewer identity for reviewed lessons', () => {
    expect(ReasoningLessonSchema.safeParse({ ...reasoningLessons[0], reviewStatus: 'reviewed' }).success).toBe(false)
  })
})
