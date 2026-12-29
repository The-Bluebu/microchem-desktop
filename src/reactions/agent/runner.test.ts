// @vitest-environment node
import { createRequire } from 'node:module'
import { describe, expect, it, vi } from 'vitest'
import * as scientificTools from './local-tools'

const require = createRequire(import.meta.url)
const { createReactionAgent } = require('../../../desktop/reaction-agent.cjs')
const destination = 'https://example.test'

function call(id: string, name: string, argumentsObject: Record<string, unknown>) {
  return { id, type: 'function', function: { name, arguments: JSON.stringify(argumentsObject) } }
}

function model(turns: unknown[], enabled = true) {
  return {
    state: () => ({ enabled, tools: true, model: 'test', baseUrl: destination }),
    reactionTurn: vi.fn<(destination: string, messages: unknown[]) => Promise<{ message: unknown; usage: number }>>().mockImplementation(async () => ({ message: turns.shift() || { content: '已完成。' }, usage: 80 })),
    cancel: vi.fn(),
  }
}

describe('reaction agent secure tool decisions', () => {
  it('validates actual local science and round-trips native tool messages to render a draft', async () => {
    const ai = model([
      { tool_calls: [call('a', 'reaction_search', { query: 'AgCl' }), call('b', 'reaction_check', { reactionId: 'rx-agcl-precipitation' })] },
      { tool_calls: [call('c', 'scene_draft', { reactionId: 'rx-agcl-precipitation', first: 3, second: .4 })] },
      { content: '氯离子为限制组分。' },
    ])
    const readAuthority = vi.fn()
    const agent = createReactionAgent({ ai, getTools: () => scientificTools, research: { readAuthority } })
    const result = await agent.run({ prompt: '播放氯化银沉淀。', allowResearch: false, destination })
    expect(result.usage).toBe(240)
    expect(result.draft.parameters).toMatchObject({ first: 3, second: .4 })
    expect(result.draft.modelState.endpoint).toBeCloseTo(.4)
    expect(result.toolLog.every((entry: { ok: boolean }) => entry.ok)).toBe(true)
    expect(ai.reactionTurn.mock.lastCall?.[1]).toEqual(expect.arrayContaining([
      expect.objectContaining({ role: 'tool', tool_call_id: 'b' }),
    ]))
    expect(readAuthority).not.toHaveBeenCalled()
  })

  it('denies unapproved tools and preserves unrelated parameters on a draft revision', async () => {
    const ai = model([{
      tool_calls: [
        call('read', 'read_citation', { sourceId: 'os42-agcl' }),
        call('command', 'shell', { cmd: 'ignored' }),
        call('draft', 'scene_draft', { reactionId: 'rx-agcl-precipitation', speed: .5, microOnly: true }),
      ],
    }])
    const readAuthority = vi.fn()
    const runner = createReactionAgent({ ai, getTools: () => scientificTools, research: { readAuthority } })
    const result = await runner.run({
      prompt: '慢一点，只看微观。', allowResearch: false, destination,
      previous: { reactionId: 'rx-agcl-precipitation', first: 3, second: .4, progress: .1 },
    })
    expect(result.toolLog).toEqual([{ tool: 'read_citation', ok: false }, { tool: 'shell', ok: false }, { tool: 'scene_draft', ok: true }])
    expect(result.draft.parameters).toMatchObject({ first: 3, second: .4 })
    expect(result.draft).toMatchObject({ speed: .5, progress: .1, layers: { macro: false, micro: true } })
    expect(readAuthority).not.toHaveBeenCalled()
  })

  it('allows only pre-approved public keywords and chemical IDs on independent research transports', async () => {
    const ai = model([{ tool_calls: [
      call('wrong', 'public_search', { query: 'unapproved' }),
      call('right', 'public_search', {}),
      call('wrong2', 'pubchem_lookup', { kind: 'name', value: 'not allowed' }),
      call('right2', 'pubchem_lookup', { kind: 'cid', value: '702' }),
    ] }])
    const citation = { title: 'fixture', url: 'https://pubchem.ncbi.nlm.nih.gov/compound/702', kind: 'record', text: 'C2H6O' }
    const searchBrave = vi.fn(async () => ({ citations: [citation] }))
    const pubchemLookup = vi.fn(async () => ({ citation, compound: { cid: 702 } }))
    const agent = createReactionAgent({ ai, getTools: () => scientificTools, research: { searchBrave, pubchemLookup } })
    agent.configureSearch('synthetic-key')
    const result = await agent.run({ prompt: 'Cabinet classroom question', allowResearch: true, publicQuery: 'ethanol IUPAC', destination })
    expect(searchBrave).toHaveBeenCalledExactlyOnceWith({ query: 'ethanol IUPAC', maxResults: 4 }, expect.objectContaining({ key: 'synthetic-key' }))
    expect(pubchemLookup).toHaveBeenCalledExactlyOnceWith({ kind: 'cid', value: '702' }, expect.any(Object))
    expect(result.evidence).toHaveLength(2)
  })

  it('AI off and missing search Key cause no model requests', async () => {
    const ai = model([], false)
    await expect(createReactionAgent({ ai, getTools: () => scientificTools, research: {} })
      .run({ prompt: '描述中和', allowResearch: false, destination })).rejects.toThrow()
    const enabled = model([])
    await expect(createReactionAgent({ ai: enabled, getTools: () => scientificTools, research: {} })
      .run({ prompt: '描述中和', allowResearch: true, publicQuery: 'neutralization', destination })).rejects.toThrow(/Brave/)
    expect(ai.reactionTurn).not.toHaveBeenCalled()
    expect(enabled.reactionTurn).not.toHaveBeenCalled()
  })

  it('returns the OpenStax citation and locator without forwarding the textbook body to the model', async () => {
    const ai = model([{ tool_calls: [call('read', 'read_citation', { sourceId: 'os42-agcl' })] }])
    const citation = { title: 'OpenStax Chemistry 2e', url: 'https://openstax.org/books/chemistry-2e/pages/4-2-classifying-chemical-reactions', kind: 'source', text: 'textbook-body-fixture' }
    const readAuthority = vi.fn(async () => ({ citation }))
    const agent = createReactionAgent({ ai, getTools: () => scientificTools, research: { readAuthority } })
    const result = await agent.run({ prompt: '核对氯化银来源。', allowResearch: true, destination })
    expect(readAuthority).toHaveBeenCalledOnce()
    expect(result.evidence).toMatchObject([{ url: citation.url, locator: expect.any(String) }])
    expect(JSON.stringify(ai.reactionTurn.mock.lastCall?.[1])).not.toContain(citation.text)
  })

  it('uses the same default gas mixture, conservation and equilibrium as the classroom player', async () => {
    const reactionId = 'rx-ammonia-gas-equilibrium'
    const ai = model([{ tool_calls: [call('check', 'reaction_check', { reactionId }), call('draft', 'scene_draft', { reactionId, progress: 1 })] }])
    const agent = createReactionAgent({ ai, getTools: () => scientificTools, research: {} })
    const result = await agent.run({ prompt: '画出理想合成氨的平衡状态。', allowResearch: false, destination })
    expect(result.draft.parameters).toEqual({ first: 1, second: 3, equilibriumK: 10, volume: 1 })
    expect(result.draft.modelState.calculatedAtEquilibrium).toBe(true)
    expect(result.draft.modelState.reactionQuotient).toBeCloseTo(10, 8)
    expect(result.draft.sources).toEqual([expect.objectContaining({ id: 'openstax-ammonia-equilibrium-shifting' })])
  })

  it('cancels a public evidence lookup and releases the agent for a later task', async () => {
    const ai = model([{ tool_calls: [call('lookup', 'pubchem_lookup', { kind: 'cid', value: '702' })] }])
    let started!: () => void
    const ready = new Promise<void>((resolve) => { started = resolve })
    const pubchemLookup = vi.fn((_, { signal }: { signal: AbortSignal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      started()
    }))
    const agent = createReactionAgent({ ai, getTools: () => scientificTools, research: { pubchemLookup } })
    const task = agent.run({ prompt: '核对一条公共结构证据。', allowResearch: true, destination })
    const canceled = expect(task).rejects.toThrow('任务已取消')
    await ready
    agent.cancel()
    await canceled
    expect(pubchemLookup).toHaveBeenCalledOnce()
    expect(ai.reactionTurn).toHaveBeenCalledOnce()
    const next = await agent.run({ prompt: '说明守恒条件。', allowResearch: false, destination })
    expect(next.toolLog).toEqual([])
  })
})

it('binds verified scene ID across search, check and draft',async()=>{
  const target='rx-agcl-precipitation'
  const other='rx-reviewed-silver-chloride-ammonia-complexation'
  const ai=model([{tool_calls:[
    call('a','reaction_search',{query:'氯化银沉淀'}),
    call('b','scene_draft',{reactionId:target}),
    call('c','reaction_check',{reactionId:target}),
    call('d','scene_draft',{reactionId:other}),
    call('e','scene_draft',{reactionId:target}),
  ]}])
  const agent=createReactionAgent({ai,getTools:()=>scientificTools,research:{}})
  const result=await agent.run({prompt:'氯化银沉淀',destination,allowResearch:false,requireCheckedScene:true,target})
  expect(result.toolLog.map((t:{ok:boolean})=>t.ok)).toEqual([true,false,true,false,true])
  expect(result.draft.reactionId).toBe(target)
})
