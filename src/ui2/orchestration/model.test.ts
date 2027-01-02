import { describe, expect, it } from 'vitest'
import { buildP3Prompt, parseP3Decision, type P3PromptState } from './model'
import { P3_TOOL_DEFINITIONS } from '../draft-sandbox/tools'

it('keeps periodic requests out of molecular fallback after a local miss', () => {
  for (const goal of ['显示某种矿物的晶胞', 'show the crystal lattice', '按这个化学式绘制']) {
    const prompt = buildP3Prompt(promptState({ goal, teacherAnswer: '按晶体结构展示',
      recentResults: [{ nodeId: 's', tool: 'resource.search', ok: true, summary: '未找到', output: { results: [] } }] }))
    expect(prompt).toContain('建议提供 CIF')
    expect(prompt).not.toContain('molecule.create_from_pubchem')
  }
})

it('checks typical ionic charge without asserting a structure from a formula', () => {
  for (const goal of ['画一下K2NaAlF4的结构', '画一下Rb₂LiAlCl₄的结构']) {
    const prompt = buildP3Prompt(promptState({ goal }))
    expect(prompt).toContain('净电荷为 +2')
    expect(prompt).not.toContain('molecule.create_from_pubchem')
  }
  expect(buildP3Prompt(promptState({goal: '画一下K2NaAlF6的结构'}))).toContain('疑似无机盐')
  expect(buildP3Prompt(promptState({goal: '画一下乙醇分子结构', recentResults: [
    { nodeId: 's', tool: 'resource.search', ok: true, summary: '未找到', output: { results: [] } },
  ] }))).toContain('molecule.create_from_pubchem')
})

function promptState(overrides: Partial<P3PromptState> = {}): P3PromptState {
  return {
    goal: '解释氨和甲烷键角的差别', scopeId: 'scope-a', projectId: 'project-a',
    draftSummary: { structures: [], views: [] }, plan: [], recentResults: [],
    modelTurns: 0, toolCalls: 0, limits: { maxModelCalls: 8, maxToolCalls: 12, maxNodes: 12 },
    ...overrides,
  }
}

describe('P3 model-facing task and tool contracts', () => {
  it('distinguishes reaction animation participants from separately requested structures', () => {
    const prompt = buildP3Prompt(promptState({goal: '制作酸性条件下的反应动画'}))
    expect(prompt).toContain('reaction.play')
    expect(prompt).toContain('rx-strong-neutralization')
    expect(prompt.length).toBeLessThanOrEqual(4000)
    expect(prompt).not.toContain('scene.add_structure')
    expect(buildP3Prompt(promptState({goal: '制作反应动画并展示反应物的三维结构'}))).toContain('scene.add_structure')
  })
  it('keeps result identities and parameter constraints as complete values under pressure', () => {
    const id = 'id-' + '7'.repeat(80)
    const answer = buildP3Prompt(promptState({
      draftSummary: { views: [{ id: 'left', structureId:id }], notes: ['x'.repeat(6000)] },
      recentResults: [{ nodeId:'cfg', tool:'experiment.inspect',ok:true,summary:'已获取实验',
        output: { description:'x'.repeat(5000), id:'native', fields:[{ id:'temperature', unit:'K', max:332.123456789 }], limitations:['y'.repeat(6200)] }}],
    }))
    expect(answer.length).toBeLessThanOrEqual(4000)
    expect(answer).toContain(id)
    expect(JSON.parse(answer.split('最新结果：')[1]!)).toMatchObject({nodeId:'cfg',_partial:true,
      output:{fields:[{id:'temperature',unit:'K',max:332.123456789}]}})
    expect(JSON.parse(answer.split('草稿：')[1]!.split('最新结果：')[0]!)).toMatchObject({_partial:true})
  })

  it('accepts a direct answer decision without creating a tool plan', () => {
    expect(parseP3Decision('{"type":"answer","say":"孤对电子排斥较强，使氨的键角小于甲烷。"}')).toEqual({
      type: 'answer', say: '孤对电子排斥较强，使氨的键角小于甲烷。',
    })
  })

  it('exposes actual tool input and output paths instead of implying flat result fields', () => {
    const prompt = buildP3Prompt(promptState())
    expect(prompt).toContain('results.0.sourceId')
    expect(prompt).toContain('structureId 和 viewId')
    expect(prompt).toContain('必填 viewRef')
    expect(prompt).toContain('必须同时传 modelId 和 parameters')
    expect(prompt).toContain('results.0.reactionId')
    expect(prompt).toContain('工具参数会被严格校验')
    expect(prompt.length).toBeLessThanOrEqual(4000)
    expect(prompt).toContain('experiment.prepare：')
    expect(P3_TOOL_DEFINITIONS.every(tool => tool.modelGuide.trim().length > 0)).toBe(true)
  })

  it('separates plain conceptual answers from tasks that require native tools', () => {
    const prompt = buildP3Prompt(promptState({ goal: '解释为什么氨的键角小于甲烷' }))
    expect(prompt).toContain('仅用于无需检索本机资源、无需改动科学画布的概念问答')
    expect(prompt).toContain('纯概念问答优先 answer')
    expect(prompt).toContain('不能因检索节点完成就声称展示已完成')
  })

  it('tells the model that a teacher answer can continue, but cannot rewrite completed work', () => {
    const prompt = buildP3Prompt(promptState({
      plan: [
        { id: 'find_nacl', title: '检索氯化钠', tool: 'resource.search', dependsOn: [], status: 'done', summary: '找到本机候选' },
      ],
      recentResults: [{ nodeId: 'find_nacl', tool: 'resource.search', ok: true, summary: '找到本机候选', output: { results: [] } }],
      pendingQuestion: { kind: 'ambiguity', question: '放到哪个视图？' },
      teacherAnswer: '放到左侧。',
    }))
    expect(prompt).toContain('待教师回答：')
    expect(prompt).toContain('教师本轮回答："放到左侧。"')
    expect(prompt).toContain('保留已完成节点及其输出，不得更改或重复执行')
    expect(prompt).toContain('旧计划中未执行且不再需要的节点会被标记为跳过')
  })
})

it('keeps teacher intent and recent output within the actual route envelope', () => {
  const goal = '请按原先顺序展示'.repeat(115) + '保留最后一个问题'
  const prompt = buildP3Prompt(promptState({goal, draftSummary:{opaque:'x'.repeat(5200)},
    recentResults:[{nodeId:'scene', tool:'lesson.compose', ok:true, summary:'已完成', output:{steps:[{stepId:'ls4-output'}]}}]}))
  expect(prompt.length).toBeLessThanOrEqual(4000)
  expect(prompt).toContain(goal)
  expect(prompt).toContain('ls4-output')
  expect(prompt).toContain('lesson.revise')
  expect(() => buildP3Prompt(promptState({goal:'x'.repeat(4050)}))).toThrow()
})

it('reserves room for the native result after visibility edits even with prior exchanges',()=>{
 for(let n=10;n<=1000;n+=10){
  const prompt=buildP3Prompt(promptState({goal:'仅显示 pH 曲线',history:[[['轮次','缓'.repeat(n)]]],
   draftSummary:{currentPlotId:'plot-main',plotModel:'solution',currentSeries:['pH'],solutionMix:{temperature:25,doses:[{reagent:'NaCl',mmol:.1,ml:20}]}},
   recentResults:[{nodeId:'s',tool:'chart.plot',ok:true,summary:'已完成',output:{nativeReport:'本机 pH 7'}}]}))
  expect(prompt).toContain('本机 pH 7')
  expect(prompt.length).toBeLessThanOrEqual(4000)
 }
})
