import { describe, expect, it } from 'vitest'
import { buildP3Prompt, type P3PromptState } from './model'

function promptState(overrides: Partial<P3PromptState> = {}): P3PromptState {
  return {
    goal: '按教师要求继续完成教学任务',
    scopeId: 'scope-a',
    projectId: 'project-a',
    draftSummary: {},
    plan: [],
    recentResults: [],
    modelTurns: 0,
    toolCalls: 0,
    limits: { maxModelCalls: 8, maxToolCalls: 12, maxNodes: 12 },
    ...overrides,
  }
}

describe('reliability continuity', () => {
  it('preserves the teacher answer when context is long', () => {
    const teacherAnswer = '请把对比实验的结果固定放在右侧视图，并保留上次的温度读数。'
    const prompt = buildP3Prompt(
      promptState({
        goal: '设计一个对比实验并解释结果'.repeat(80),
        draftSummary: {
          structures: [{ id: 'structure-a', title: '长草稿内容'.repeat(400) }],
          notes: ['补充说明'.repeat(600)],
        },
        plan: [
          {
            id: 'step-one',
            title: '检索候选实验',
            tool: 'experiment.catalog',
            dependsOn: [],
            status: 'done',
            summary: '已找到候选',
          },
        ],
        pendingQuestion: {
          kind: 'ambiguity',
          question: '对比结果放到左侧还是右侧？',
        },
        teacherAnswer,
        recentResults: [
          {
            nodeId: 'step-one',
            tool: 'experiment.catalog',
            ok: true,
            summary: '已找到候选',
            output: {
              results: [
                {
                  id: 'exp-a',
                  title: '实验 A'.repeat(200),
                },
              ],
            },
          },
        ],
      }),
    )

    expect(prompt.length).toBeLessThanOrEqual(4000)
    expect(prompt).toContain('教师本轮回答：' + JSON.stringify(teacherAnswer))
  })

  it('keeps the latest experiment.inspect fields, bounds, and unit', () => {
    const prompt = buildP3Prompt(
      promptState({
        recentResults: [
          {
            nodeId: 'cfg',
            tool: 'experiment.inspect',
            ok: true,
            summary: '已获取实验参数',
            output: {
              description: '说明'.repeat(3000),
              id: 'native-inspect',
              title: '温度与压力',
              fields: [
                {
                  id: 'temperature',
                  label: '温度',
                  unit: 'K',
                  min: 273.15,
                  max: 332.123456789,
                  step: 0.5,
                },
              ],
              limitations: ['限制'.repeat(2000)],
            },
          },
        ],
      }),
    )

    expect(prompt.length).toBeLessThanOrEqual(4000)
    const resultSection = prompt.split('最新结果：')[1]
    expect(resultSection).toBeDefined()
    const parsed = JSON.parse(resultSection ?? '{}')
    expect(parsed).toMatchObject({
      nodeId: 'cfg',
      output: {
        id: 'native-inspect',
        title: '温度与压力',
        fields: [
          {
            id: 'temperature',
            label: '温度',
            unit: 'K',
            min: 273.15,
            max: 332.123456789,
            step: 0.5,
          },
        ],
      },
    })
  })

  it('retains the previous lesson.search assetId after a second search', () => {
    const firstAssetId = 'asset-first-42'
    const secondAssetId = 'asset-second-99'

    const prompt = buildP3Prompt(
      promptState({
        recentResults: [
          {
            nodeId: 'search-one',
            tool: 'lesson.search',
            ok: true,
            summary: '第一次检索',
            output: {
              results: [
                {
                  assetId: firstAssetId,
                  title: '第一次教学素材',
                },
              ],
            },
          },
          {
            nodeId: 'search-two',
            tool: 'lesson.search',
            ok: true,
            summary: '第二次检索',
            output: {
              results: [
                {
                  assetId: secondAssetId,
                  title: '第二次教学素材',
                },
              ],
            },
          },
        ],
      }),
    )

    expect(prompt.length).toBeLessThanOrEqual(4000)
    expect(prompt).toContain(firstAssetId)
    expect(prompt).toContain(secondAssetId)
  })
})
