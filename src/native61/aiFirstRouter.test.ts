import { describe, expect, it, vi } from 'vitest'
import type { AiBridge, AiReply, AiState } from '../scene/ai/policy'
import { AgentRouteError, agentRoutePrompt, explicitlyRequestsCanvasMeasurement, runAiFirstTask, routeThroughAiFirst } from './aiFirstRouter'

const state: AiState = {
  enabled: true, provider: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash',
  timeoutSeconds: 10, maxTokens: 800, sessionBudget: 0, tools: true, stream: true,
  keyStored: true, keyInSession: false, secureStorage: true, sessionSpent: 0, configurationRevision: 4,
}
const reply = (text: string): AiReply => ({ text, drafts: [], usage: 24, sessionSpent: 24, truncated: false })
function bridge(complete: AiBridge['complete']) {
  return {
    state: vi.fn(async () => ({ ...state })), configure: vi.fn(), models: vi.fn(async () => ['deepseek-flash']), complete,
    cancel: vi.fn(async () => {}), onChunk: vi.fn(() => () => {}),
  } satisfies AiBridge
}

describe('AI-first task routing', () => {
  it('keeps a single-molecule create request out of composition planning and asks for known English aliases', () => {
    const prompt=agentRoutePrompt('查找紫杉醇，如果没有现成资源，请给我构建这个分子结构。')
    expect(prompt).toContain('单一分子构建不要包装成只有 molecule 一步的组合计划')
    expect(prompt).toContain('第一项保留教师给出的原中文名称')
    expect(prompt).toContain('常用英文名')
  })
  it('calls the selected DeepSeek model before local search and exposes only the model plan to the tool', async () => {
    const events: string[] = []
    const ai = bridge(vi.fn(async request => {
      events.push(`api:${request.destination}`)
      return reply(JSON.stringify({ action: 'search', searches: ['食盐水合'], constraints: '查找已有原生实验' }))
    }))
    const result = await runAiFirstTask({
      bridge: ai, query: '找已有食盐溶解微观粒子实验', controller: new AbortController(),
      search: async queries => { events.push(`tool:${queries.join('|')}`); return ['candidate-id'] },
    })
    expect(events).toEqual(['api:https://api.deepseek.com', 'tool:食盐水合'])
    expect(ai.complete).toHaveBeenCalledOnce()
    expect(result.route.action).toBe('search')
    expect(result.toolResult).toEqual(['candidate-id'])
  })

  it('keeps the unmodified teacher query in the local preflight for a molecule-creation route', async () => {
    const original = '请在当前工程中加入 NH₃ 分子的原生三维模型，展示三角锥构型和孤电子对影响。'
    const ai = bridge(vi.fn(async () => reply(JSON.stringify({ action: 'molecule', searches: ['氨分子结构'], constraints: '先查找已有资源' }))))
    let searches: string[] = []
    await runAiFirstTask({
      bridge: ai, query: original, controller: new AbortController(),
      search: async queries => { searches = queries; return [] },
    })
    expect(searches).toEqual(['氨分子结构', original])
  })

  it('answers a plain concept question through the API without calling a local tool', async () => {
    const search = vi.fn(async () => ['must-not-run'])
    const ai = bridge(vi.fn(async () => reply(JSON.stringify({ action: 'answer', searches: [], constraints: '', answer: '离子键来自正负离子间的静电吸引。' }))))
    const result = await runAiFirstTask({ bridge: ai, query: '解释离子键为什么能形成', controller: new AbortController(), search })
    expect(ai.complete).toHaveBeenCalledOnce()
    expect(search).not.toHaveBeenCalled()
    expect(result.route.answer).toContain('静电吸引')
  })

  it('passes a separately authorized canvas summary to the first route call and permits grounded read-only answers without local search', async () => {
    const search = vi.fn(async () => ['must-not-run'])
    const ai = bridge(vi.fn(async request => {
      expect(request.text).toContain('教师已单独授权的当前画布摘要')
      expect(request.text).toContain('工程名称：水与二氧化碳键角比较')
      expect(request.text).toContain('H₂O 的 H–O–H = 103.98°')
      expect(request.text).toContain('不是外部来源或科学证据')
      return reply(JSON.stringify({
        action: 'answer', searches: [], constraints: '',
        answer: '本机记录：H₂O 为 103.98°，CO₂ 为 180°；它们只对应当前构象的几何，不是唯一实验真值。',
      }))
    }))
    const result = await runAiFirstTask({
      bridge: ai,
      query: '读取当前画布保存的两个键角并说明测量口径',
      controller: new AbortController(),
      approvedCanvasContext: '工程名称：水与二氧化碳键角比较\n当前原生资源：水、二氧化碳\n结构式：H₂O、CO₂\n本机测量：H₂O 的 H–O–H = 103.98°；CO₂ 的 O–C–O = 180°',
      search,
    })
    expect(result.route.action).toBe('answer')
    expect(search).not.toHaveBeenCalled()
  })

  it('routes explicit current-canvas measurement to the native path only with teacher-approved point labels', async () => {
    const search = vi.fn(async queries => queries)
    const approvedCanvasContext = '工程名称：NaCl 晶胞\n当前原生资源：氯化钠（岩盐）\n当前活动结构：氯化钠（岩盐）\n当前可测量点（元素与画布编号，不含坐标）：Na 1、Cl 23'
    const ai = bridge(vi.fn(async () => reply(JSON.stringify({ action: 'measure', searches: ['NaCl 岩盐晶胞'], constraints: '测最近周期边界距离' }))))
    const result = await runAiFirstTask({ bridge: ai, query: '测当前 Na 1 到最近周期 Cl 的距离', approvedCanvasContext, controller: new AbortController(), search })
    expect(result.route.action).toBe('measure')
    expect(result.toolResult).toBeUndefined()
    expect(search).not.toHaveBeenCalled()
  })

  it('preserves an explicit canvas measurement intent when the model cautiously returns prose', async () => {
    const search = vi.fn(async () => ['must-not-run'])
    const approvedCanvasContext = '工程名称：NaCl 晶胞\n当前活动结构：氯化钠（岩盐）\n当前可测量点（元素与画布编号，不含坐标）：Na 1、Cl 23'
    const query = '基于当前已打开的 NaCl 岩盐型晶胞，不要重新检索或重开。请使用原生坐标测量工具，对画布中的 Na 1 与 Cl 23 执行周期最小镜像两点距离计算。'
    const ai = bridge(vi.fn(async () => reply(JSON.stringify({ action: 'answer', searches: [], answer: '目前无法给出距离；本机尚未返回测量数值。' }))))
    expect(explicitlyRequestsCanvasMeasurement(query, approvedCanvasContext)).toBe(true)
    const result = await runAiFirstTask({ bridge: ai, query, approvedCanvasContext, controller: new AbortController(), search })
    expect(result.route).toMatchObject({ action: 'measure', searches: [] })
    expect(result.toolResult).toBeUndefined()
    expect(search).not.toHaveBeenCalled()
  })

  it('does not force a measurement when it is explicitly declined or current-canvas labels are not approved', async () => {
    const context = '当前可测量点（元素与画布编号，不含坐标）：Na 1、Cl 23'
    expect(explicitlyRequestsCanvasMeasurement('不要测量距离，只解释最小镜像的意思', context)).toBe(false)
    expect(explicitlyRequestsCanvasMeasurement('请计算当前 Na 1 与 Cl 23 的距离', undefined)).toBe(false)
  })

  it('refuses a measurement route when the teacher has not approved point labels from the current canvas', async () => {
    const search = vi.fn(async () => ['must-not-run'])
    const ai = bridge(vi.fn(async () => reply(JSON.stringify({ action: 'measure', searches: ['NaCl'], constraints: '' }))))
    await expect(runAiFirstTask({ bridge: ai, query: '测量当前 Na 和 Cl 的距离', controller: new AbortController(), search }))
      .rejects.toThrow('允许教学助手参考当前工程')
    expect(search).not.toHaveBeenCalled()
  })

  it('does not include canvas details in the first call unless explicit context is supplied', async () => {
    let sent = ''
    const ai = bridge(vi.fn(async request => {
      sent = request.text
      return reply(JSON.stringify({ action: 'answer', searches: [], constraints: '', answer: '可以。' }))
    }))
    await runAiFirstTask({ bridge: ai, query: '解释键角', controller: new AbortController(), search: vi.fn(async () => []) })
    expect(sent).not.toContain('当前画布摘要')
    expect(sent).not.toContain('私有工程标题')
  })

  it('reports output-limit failures separately and keeps safe provider usage without retaining model text', async () => {
    const ai = bridge(vi.fn(async () => ({ ...reply('{"action":"answer","searches":[],"constraints":"","answer":"被截断的答复'), truncated: true, usage: 512 })))
    try {
      await routeThroughAiFirst(ai, '解释孤电子对排斥', [], new AbortController(), () => {})
      throw new Error('expected incomplete answer failure')
    } catch (error) {
      expect(error).toBeInstanceOf(AgentRouteError)
      expect(error).toMatchObject({ reason: 'provider_output_limited', usage: 512 })
      expect((error as Error).message).not.toContain('被截断的答复')
    }
  })

  it('can use a complete schema-valid tool route even when optional trailing model output was cut off', async () => {
    const events: string[] = []
    const ai = bridge(vi.fn(async () => ({ ...reply('{"action":"search","searches":["氨分子结构"],"constraints":"保留真实对象身份"}'), truncated: true })))
    const result = await runAiFirstTask({
      bridge: ai, query: '找氨分子结构', controller: new AbortController(),
      search: async queries => { events.push(...queries); return ['structure:nh3'] },
    })
    expect(result.route.action).toBe('search')
    expect(events).toEqual(['氨分子结构'])
    expect(result.toolResult).toEqual(['structure:nh3'])
  })

  it('accepts harmless planner metadata and maps the established explain-with-search intent', async () => {
    const search = vi.fn(async queries => queries)
    const ai = bridge(vi.fn(async () => reply(JSON.stringify({
      action: 'explain', searches: ['盐酸稀释实验'], constraints: '不创建', reason: '查找原生资源',
    }))))
    const result = await runAiFirstTask({ bridge: ai, query: '找实验', controller: new AbortController(), search })
    expect(result.route.action).toBe('search')
    expect(search).toHaveBeenCalledWith(['盐酸稀释实验'])
  })

  it('normalizes the versioned task envelope without dropping constraints or the teacher query', async () => {
    const original = '请在当前工程中检查水与二氧化碳，并保留教师指定的科学条件'.repeat(2)
    const search = vi.fn(async (queries: string[]) => queries)
    const ai = bridge(vi.fn(async () => reply(JSON.stringify({
      protocolVersion: 1, action: 'structure', constraints: '只用真实本机结构；不得把理论值称为测量值。',
    }))))
    const result = await runAiFirstTask({ bridge: ai, query: original, controller: new AbortController(), search })
    expect(result.route).toMatchObject({ protocolVersion: 1, action: 'structure', searches: [original], constraints: '只用真实本机结构；不得把理论值称为测量值。' })
    expect(search).toHaveBeenCalledWith([original])
  })

  it('accepts one string search term and terms longer than the old undocumented 96-character cap', async () => {
    const term = 'NaCl 岩盐型常规晶胞以及水分子结构，用真实本机资源比较离子晶体和共价分子的空间特征'.repeat(2)
    const ai = bridge(vi.fn(async () => reply(JSON.stringify({ protocolVersion: 1, action: 'search', searches: term }))))
    const result = await routeThroughAiFirst(ai, '组合任务', [], new AbortController(), () => {})
    expect(result.route.searches).toEqual([term])
    expect(result.route.action).toBe('search')
  })

  it('preserves safe failure categories without retaining or exposing model output', async () => {
    const cases: Array<[string, string]> = [
      ['not-json', 'json_missing'],
      ['{"action":"search"', 'json_truncated'],
      ['{"action":"search","searches":["a"],"constraints":""} {"action":"answer","answer":"b"}', 'json_multiple'],
      ['{"action":"unregistered","searches":["a"],"constraints":""}', 'schema_action'],
      ['{"action":"search","searches":[""],"constraints":""}', 'schema_searches'],
      ['{"action":"answer","searches":[],"constraints":""}', 'schema_answer'],
    ]
    for (const [body, reason] of cases) {
      try {
        await routeThroughAiFirst(bridge(vi.fn(async () => reply(body))), '检查任务', [], new AbortController(), () => {})
        throw new Error('expected route failure')
      } catch (error) {
        expect(error).toBeInstanceOf(AgentRouteError)
        expect((error as AgentRouteError).reason).toBe(reason)
        expect((error as Error).message).not.toContain(body)
      }
    }
  })

  it('accepts one schema-valid route object wrapped in provider prose without weakening field validation', async () => {
    const ai = bridge(vi.fn(async () => reply('任务判断如下：\n```json\n{"action":"search","searches":["食盐溶解实验"],"constraints":"不改变物种身份"}\n```')))
    const result = await routeThroughAiFirst(ai, '找食盐溶解演示', [], new AbortController(), () => {})
    expect(result.route).toMatchObject({ action: 'search', searches: ['食盐溶解实验'] })

    const ambiguous = bridge(vi.fn(async () => reply('{"action":"search","searches":["a"],"constraints":""} {"action":"search","searches":["b"],"constraints":""}')))
    await expect(routeThroughAiFirst(ambiguous, '查找实验', [], new AbortController(), () => {})).rejects.toThrow('任务理解响应格式或长度无效')
  })

  it('does not fall back to local search after a failed request or invalid model response', async () => {
    const search = vi.fn(async () => ['offline-fallback'])
    const failing = bridge(vi.fn(async () => { throw new Error('provider offline') }))
    await expect(runAiFirstTask({ bridge: failing, query: '查找实验', controller: new AbortController(), search })).rejects.toThrow('DeepSeek 请求失败')
    expect(search).not.toHaveBeenCalled()

    const invalid = bridge(vi.fn(async () => reply('not-json')))
    await expect(routeThroughAiFirst(invalid, '查找实验', [], new AbortController(), () => {})).rejects.toThrow('任务理解响应格式或长度无效')
    expect(search).not.toHaveBeenCalled()
  })

  it('shows a safe provider failure reason without exposing raw error details', async () => {
    const ai = bridge(vi.fn(async () => { throw new Error('服务拒绝授权。请检查服务地址、凭据和模型权限。 secret=do-not-show') }))
    await expect(routeThroughAiFirst(ai, '解释离子键', [], new AbortController(), () => {}))
      .rejects.toThrow('服务拒绝授权，请检查本机凭据与模型权限。')
    await expect(routeThroughAiFirst(bridge(vi.fn(async () => { throw new Error('secret=do-not-show') })), '解释离子键', [], new AbortController(), () => {}))
      .rejects.not.toThrow('do-not-show')
  })

  it('requires explicit offline choice when the configured AI is unavailable', async () => {
    const unconfigured = bridge(vi.fn(async () => reply('{}')))
    unconfigured.state = vi.fn(async () => ({ ...state, enabled: false }))
    const search = vi.fn(async () => ['offline-fallback'])
    await expect(runAiFirstTask({ bridge: unconfigured, query: '查找实验', controller: new AbortController(), search })).rejects.toThrow('尚未启用')
    expect(unconfigured.complete).not.toHaveBeenCalled()
    expect(search).not.toHaveBeenCalled()
  })
})
