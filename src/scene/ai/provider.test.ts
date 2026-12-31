// @vitest-environment node
import { createServer, type Server } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AiBridge, AiRequest, AiSettings } from './policy'

type Provider = Omit<AiBridge, 'onChunk'> & {
  complete(input: AiRequest, onChunk?: (id: string, text: string) => void): ReturnType<AiBridge['complete']>
  reactionTurn(destination: string, messages: unknown[], tools: unknown[]): Promise<unknown>
}

const localRequire = createRequire(import.meta.url)
const budgetModulePath = localRequire.resolve('../../../desktop/teaching-request-budget.cjs')
const { createAiProvider, endpointOf } = localRequire('../../../desktop/ai-provider.cjs') as {
  createAiProvider(input: {
    profile: string
    budgetPolicyPath?: string
    requireAcceptance?: boolean
    fetchImpl?: typeof fetch
    safeStorage: {
      isEncryptionAvailable(): boolean
      encryptString(value: string): Buffer
      decryptString(value: Buffer): string
    }
  }): Provider
  endpointOf(provider: string, value: string): string
}

const events: Array<{ path: string | undefined; auth: string | undefined; body?: Record<string, unknown> }> = []
const placeholder = 'only-synthetic-key'
const protect = {
  isEncryptionAvailable: () => true,
  encryptString: (text: string) => Buffer.from(Uint8Array.from(Buffer.from(text), (byte) => byte ^ 0x5a)),
  decryptString: (data: Buffer) => Buffer.from(Uint8Array.from(data, (byte) => byte ^ 0x5a)).toString(),
}
const reply = (extra = {}) => ({
  choices: [{ finish_reason: 'stop', message: { content: '仅供核验', ...extra } }],
  usage: { total_tokens: 23 },
})
let server: Server
let profile: string
let address: string
let api: Provider
let respond: (requestPath: string | undefined) => { status?: number; value?: unknown; redirect?: string; events?: string[] } | null
let settings: AiSettings

beforeEach(async () => {
  profile = await mkdtemp(join(tmpdir(), 'microchem-ai-test-'))
  events.length = 0
  respond = (path) => path?.endsWith('/models') ?
    { value: { data: [{ id: 'test-model' }, { id: 'test-model' }, { id: 'invalid model id' }] } } :
    { value: reply() }
  server = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      const data = Buffer.concat(chunks)
      events.push({ path: request.url, auth: request.headers.authorization, ...(data.length ? { body: JSON.parse(data.toString()) } : {}) })
      const result = respond(request.url)
      if (result) {
        response.writeHead(result.status ?? 200, { 'Content-Type': result.events ? 'text/event-stream' : 'application/json',
          ...(result.redirect ? { Location: result.redirect } : {}) })
        if (result.events) {
          for (const event of result.events) response.write(event)
          response.end()
        } else response.end(JSON.stringify(result.value ?? {}))
      }
    })
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  const host = server.address()
  if (!host || typeof host === 'string') throw new Error('Missing mock address')
  address = `http://127.0.0.1:${host.port}/v1`
  settings = {
    enabled: true, provider: 'compatible', baseUrl: address, model: 'test-model',
    tools: false, stream: false, timeoutSeconds: 5, maxTokens: 128, sessionBudget: 0,
  }
  api = createAiProvider({ profile, safeStorage: protect })
})

afterEach(async () => {
  await api.cancel()
  server.closeAllConnections()
  await new Promise<void>((resolve) => { server.close(() => resolve()) })
  await rm(profile, { recursive: true, force: true })
})

const request = (destination: string, extra: Partial<AiRequest> = {}): AiRequest => ({
  id: 'fixture-request', destination, mode: 'ask', text: '为什么要检查来源？', context: [], ...extra,
})

async function enable(next = settings, keyMode: 'persist' | 'session' = 'session') {
  return api.configure({ settings: next, keyMode, key: placeholder })
}

async function setAcceptanceBudget(overrides: Record<string, unknown> = {}) {
  await writeFile(join(profile, 'teaching-api-acceptance-policy.json'), JSON.stringify({
    schemaVersion: 1,
    mode: 'acceptance',
    active: true,
    authorizationId: 'mock-authorization-01',
    maxHttpRequests: 2,
    maxEstimatedTokens: 20_000,
    maxCumulativeCny: 8,
    confirmedPriorSpendCny: 0,
    priorSpendConfirmed: true,
    pricing: {
      modelId: 'test-model',
      inputCnyPerMillion: 10,
      outputCnyPerMillion: 40,
      verifiedAt: '2026-12-26',
      source: 'local test fixture only',
    },
    ...overrides,
  }), 'utf8')
}

describe('optional desktop AI provider', () => {
  it('does not contact the mock until enabled and disclosed destination matches', async () => {
    expect((await api.state()).enabled).toBe(false)
    await expect(api.complete(request(address))).rejects.toMatchObject({ code: 'disabled' })
    await enable()
    await expect(api.complete(request(address + '/other'))).rejects.toMatchObject({ code: 'request' })
    expect(events).toHaveLength(0)
    await expect(api.models(address)).resolves.toEqual(['test-model'])
    const completion = await api.complete(request(address))
    expect(completion).toMatchObject({ text: '仅供核验', usage: 23, sessionSpent: 23, drafts: [] })
    expect(events[1]).toMatchObject({ path: '/v1/chat/completions', auth: 'Bearer ' + placeholder })
    expect(events[1]?.body).toMatchObject({ messages: [expect.anything(), { role: 'user', content: '为什么要检查来源？' }] })
    expect(await readFile(join(profile, 'optional-ai.json'), 'utf8')).not.toContain(placeholder)
  })

  it('requests JSON mode only for Agent routing, preserving ordinary teaching replies', async () => {
    await enable()
    await api.complete(request(address))
    await api.complete(request(address, { mode: 'route' }))
    expect(events[0]?.body).not.toHaveProperty('response_format')
    expect(events[1]?.body).toMatchObject({ response_format: { type: 'json_object' } })
  })

  it('reloads protected credentials without returning plaintext and drops keys when endpoints change', async () => {
    const state = await enable(settings, 'persist')
    expect(state.keyStored).toBe(true)
    expect(JSON.stringify(state)).not.toContain(placeholder)
    const stored = await readFile(join(profile, 'optional-ai.json'), 'utf8')
    expect(stored).not.toContain(placeholder)
    expect(JSON.parse(stored).protectedKey).toBeTruthy()
    api = createAiProvider({ profile, safeStorage: protect })
    await api.models(address)
    expect(events[0]?.auth).toBe('Bearer ' + placeholder)
    await api.configure({ settings: { ...settings, baseUrl: address + '/other' }, keyMode: 'keep' })
    await api.models(address + '/other')
    expect(events[1]?.auth).toBeUndefined()
  })

  it('restricts URL schemes and does not forward authentication to redirects', async () => {
    expect(() => endpointOf('compatible', 'http://192.0.2.1/v1')).toThrow()
    expect(() => endpointOf('compatible', 'https://identity@example.test/v1')).toThrow()
    expect(endpointOf('deepseek', 'https://example.test')).toBe('https://api.deepseek.com')
    await enable()
    respond = () => ({ status: 307, redirect: address + '/other' })
    await expect(api.models(address)).rejects.toMatchObject({ code: 'network' })
    expect(events.map(({ path }) => path)).toEqual(['/v1/models'])
  })

  it('cancels in-flight requests, surfaces safe statuses, and enforces a local token ceiling', async () => {
    await enable()
    respond = () => null
    const completion = api.complete(request(address))
    const checked = expect(completion).rejects.toMatchObject({ code: 'canceled' })
    await new Promise<void>((resolve) => { setTimeout(resolve, 30) })
    await api.cancel()
    await checked
    for (const status of [401, 403, 429]) {
      respond = () => ({ status, value: { secret: placeholder } })
      await expect(api.complete(request(address))).rejects.toMatchObject({ code: status === 429 ? 'rate' : 'auth' })
    }
    await api.configure({ settings: { ...settings, sessionBudget: 20 }, keyMode: 'keep' })
    const total = events.length
    await expect(api.complete(request(address))).rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(total)
  })

  it('accepts only structured whitelisted calls and rejects unauthorized or malformed proposals', async () => {
    await enable({ ...settings, tools: true })
    const input = request(address, { mode: 'action', context: [
      { id: 'water', sourceId: 'local-water', kind: 'molecule', selection: [], limitations: [], measurements: [] },
    ] })
    const tool = (name: string, argumentsText: string) => [{
      type: 'function', function: { name, arguments: argumentsText },
    }]
    respond = () => ({ value: reply({ tool_calls: tool('create_annotation_draft', '{"structureId":"water","text":"检查"}') }) })
    await expect(api.complete(input)).resolves.toMatchObject({ drafts: [
      { type: 'annotation', structureId: 'water', text: '检查' },
    ] })
    respond = () => ({ value: reply({ tool_calls: tool('create_annotation_draft', '{"structureId":"other","text":"检查"}') }) })
    await expect(api.complete(input)).rejects.toMatchObject({ code: 'draft' })
    respond = () => ({ value: reply({ tool_calls: tool('unexpected_operation', '{}') }) })
    await expect(api.complete(input)).rejects.toMatchObject({ code: 'draft' })
    respond = () => ({ value: reply({ tool_calls: tool('create_annotation_draft', '{') }) })
    await expect(api.complete(input)).rejects.toMatchObject({ code: 'draft' })
    respond = () => ({ value: reply({ content: '{"type":"annotation","structureId":"water","text":"文本"}' }) })
    await expect(api.complete(input)).resolves.toMatchObject({ drafts: [] })
  })

  it('emits streamed text, handles final usage and refuses interrupted streams', async () => {
    await enable({ ...settings, stream: true })
    const event = (value: unknown) => 'data: ' + JSON.stringify(value) + '\r\n\r\n'
    const first = event({ choices: [{ delta: { content: '片段' }, finish_reason: null }] })
    const second = event({ choices: [{ delta: { content: '二' }, finish_reason: 'stop' }] })
    respond = () => ({ events: [first.slice(0, 13), first.slice(13), second, event({ choices: [], usage: { total_tokens: 27 } }), 'data: [DONE]\n\n'] })
    const seen: Array<[string, string]> = []
    await expect(api.complete(request(address), (id, text) => seen.push([id, text])))
      .resolves.toMatchObject({ text: '片段二', usage: 27, drafts: [] })
    expect(seen).toEqual([['fixture-request', '片段'], ['fixture-request', '二']])
    respond = () => ({ events: [first] })
    await expect(api.complete(request(address))).rejects.toMatchObject({ code: 'response' })
  })

  it('requires explicit Flash policy before acceptance and never falls back to normal mode', async () => {
    const { createTeachingRequestBudget } = localRequire(budgetModulePath)
    const budget = createTeachingRequestBudget({ profile, requireAcceptance: true })
    expect(() => budget.state()).toThrow(/累计预算策略/)
    await setAcceptanceBudget()
    expect(() => budget.state()).toThrow(/Flash/)
    await setAcceptanceBudget({ maxHttpRequests: 12, taskRequestLimits: [1,4,6], maxEstimatedTokens: 180_000,
      confirmedPriorSpendCny: 7.5, maxCumulativeCny: 8,
      pricing: { modelId: 'deepseek-flash', inputCnyPerMillion: 2, outputCnyPerMillion: 8,
        verifiedAt: '2026-12-27', source: 'offline policy test' } })
    expect(budget.state()).toMatchObject({ acceptanceLimited: true, maxHttpRequests: 12 })
    expect(events).toHaveLength(0)
  })

  it('holds the original cumulative base and enforces the smaller Flash batch before transport', async () => {
    const mock = { sent: 0 }
    const makeProvider = () => createAiProvider({ profile, safeStorage: protect, requireAcceptance: true,
      fetchImpl: async (_url, init) => {
        mock.sent++
        const payload = init?.method === 'GET' ? { data: [] } : {
          ...reply(), model: 'deepseek-flash', usage: { total_tokens: 1000, prompt_tokens: 900, completion_tokens: 100 },
        }
        return new Response(JSON.stringify(payload))
      } })
    api = makeProvider()
    const destination = 'https://api.deepseek.com'
    await enable({ ...settings, provider: 'deepseek', baseUrl: destination, model: 'deepseek-flash', maxTokens: 1024 }, 'persist')
    const policy = { maxHttpRequests: 12, taskRequestLimits: [1, 4, 6], maxEstimatedTokens: 180_000,
      confirmedPriorSpendCny: 1.25, maxCumulativeCny: 1.75,
      pricing: { modelId: 'deepseek-flash', inputCnyPerMillion: 2, outputCnyPerMillion: 8,
        verifiedAt: '2026-12-27', source: 'offline fixture' } }
    const send = (key: number, turn: number) => api.complete(request(destination, {
      mode: 'route', id: `p3-p3-00000000-0000-4000-8000-00000000000${key}-${turn}-1234abcd`,
    }))
    for (const override of [{ priorSpendConfirmed: false }, { maxHttpRequests: 13 },
      { maxCumulativeCny: 1.750001 }, { maxCumulativeCny: 8.01, confirmedPriorSpendCny: 7.51 },
      { taskRequestLimits: [2, 3, 6] }, { confirmedPriorSpendCny: 7.999, maxCumulativeCny: 8 }]) {
      await setAcceptanceBudget({ ...policy, ...override })
      await expect(send(1, 1)).rejects.toMatchObject({ code: 'budget' })
    }
    expect(mock.sent).toBe(0)
    await setAcceptanceBudget(policy)
    await api.models(destination)
    for (const [i, limit] of policy.taskRequestLimits.entries()) {
      api = makeProvider()
      for (let turn = 1; turn <= limit; turn++) await send(i + 1, turn)
      await expect(send(i + 1, limit + 1)).rejects.toMatchObject({ code: 'budget' })
    }
    await expect(api.models(destination)).rejects.toMatchObject({ code: 'budget' })
    expect(mock.sent).toBe(12)
    const ledger = JSON.parse(await readFile(join(profile, 'teaching-api-acceptance-ledger.json'), 'utf8'))
    expect(ledger.confirmedPriorSpendCny).toBe(1.25)
    expect(ledger.records[1]).toMatchObject({ costKnown: false, costBasis: 'estimated-from-usage', cnyHeld: 0.0026 })
  })

  it('continues only with the existing ledger and unchanged historical hold', async () => {
    const { createTeachingRequestBudget } = localRequire(budgetModulePath)
    const policy = { maxHttpRequests: 12, taskRequestLimits: [1,4,6], maxEstimatedTokens: 180_000,
      confirmedPriorSpendCny: 1, maxCumulativeCny: 1.5, pricing: { modelId: 'deepseek-flash',
        inputCnyPerMillion: 2, outputCnyPerMillion: 8, verifiedAt: '2026-12-27', source: 'offline policy test' } }
    const after = {...policy, maxHttpRequests: 13, taskRequestLimits:[1,4,6,2], maxCumulativeCny: 3}
    const start = (continuation: boolean) => createTeachingRequestBudget({profile, requireAcceptance:true, continuation})
    const request = { requestKind: 'route', requestId: 'p3-p3-00000000-0000-4000-8000-000000000001-1-1234abcd',
      modelId: 'deepseek-flash', estimatedInputTokens: 1000, estimatedOutputTokens: 1024 }
    await setAcceptanceBudget(after)
    expect(() => start(true).reserve(request)).toThrow(/缺少首批/)
    await setAcceptanceBudget(policy)
    const gate = start(false)
    gate.reconcile(gate.reserve(request), {prompt_tokens:100,completion_tokens:10,total_tokens:110},'deepseek-flash')
    await setAcceptanceBudget(after)
    expect(start(true).state().totals.requests).toBe(1)
    expect(() => start(true).reserve(request)).toThrow()
    await setAcceptanceBudget({...after,confirmedPriorSpendCny:0})
    expect(() => start(true).reserve(request)).toThrow()
  })

  it('blocks a stranded generation reservation after a process restart before any retry', async () => {
    const { createTeachingRequestBudget } = localRequire(budgetModulePath)
    const restart = () => createTeachingRequestBudget({ profile, requireAcceptance: true })
    await setAcceptanceBudget({ maxHttpRequests: 12, taskRequestLimits: [1,4,6], maxEstimatedTokens: 180_000,
      confirmedPriorSpendCny: 7.5, maxCumulativeCny: 8, pricing: { modelId: 'deepseek-flash',
        inputCnyPerMillion: 2, outputCnyPerMillion: 8, verifiedAt: '2026-12-27', source: 'offline policy test' } })
    const first = { requestKind: 'route', requestId: 'p3-p3-00000000-0000-4000-8000-000000000001-1-1234abcd',
      modelId: 'deepseek-flash', estimatedInputTokens: 1000, estimatedOutputTokens: 1024 }
    restart().reserve(first)
    expect(() => restart().reserve({ ...first, requestId: first.requestId.replace('001-', '002-') })).toThrow(/需先核对/)
    expect(restart().state().totals.requests).toBe(1)
  })

  it('enforces per-task slots and discovery allowance before HTTP, including resumed tasks', async () => {
    await enable(settings, 'persist')
    await setAcceptanceBudget({ maxHttpRequests: 4, taskRequestLimits: [1, 2] })
    const send = (key: string, turn: number) => api.complete(request(address, {
      mode: 'route', id: `p3-p3-00000000-0000-4000-8000-00000000000${key}-${turn}-1234abcd`,
    }))
    await api.models(address)
    await send('1', 1)
    api = createAiProvider({ profile, safeStorage: protect })
    const sent = events.length
    await expect(api.models(address)).rejects.toMatchObject({ code: 'budget' })
    await expect(api.complete(request(address))).rejects.toMatchObject({ code: 'budget' })
    await expect(send('1', 2)).rejects.toMatchObject({ code: 'budget' })
    await send('2', 1)
    await expect(send('3', 1)).rejects.toMatchObject({ code: 'budget' })
    await send('2', 2)
    await expect(send('2', 3)).rejects.toMatchObject({ code: 'budget' })
    expect(events.length - sent).toBe(2)
  })

  it('atomically reserves every provider HTTP request before send and blocks the next attempt', async () => {
    await enable()
    await setAcceptanceBudget({ maxHttpRequests: 2 })
    await api.models(address)
    await api.complete(request(address))
    const sent = events.length
    await expect(api.complete(request(address, { id: 'another-task', text: '继续操作' })))
      .rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(sent)
    const ledger = JSON.parse(await readFile(join(profile, 'teaching-api-acceptance-ledger.json'), 'utf8')) as {
      records: Array<{ requestKind: string; status: string; tokensHeld?: number; cnyHeld?: number }>
    }
    expect(ledger.records).toHaveLength(2)
    expect(ledger.records.map(record => record.requestKind)).toEqual(['model-discovery', 'ask'])
    expect(ledger.records.every(record => record.status === 'reconciled')).toBe(true)
    expect(ledger.records[1]?.tokensHeld).toBe(23)
    expect(ledger.records[1]?.cnyHeld).toBe(0.00092)
    const ledgerText = await readFile(join(profile, 'teaching-api-acceptance-ledger.json'), 'utf8')
    expect(ledgerText).not.toContain(placeholder)
    expect(ledgerText).not.toContain('为什么要检查来源？')
  })

  it('keeps timed-out or unknown attempts reserved across provider recreation and new tasks', async () => {
    await enable(settings, 'persist')
    await setAcceptanceBudget({ maxHttpRequests: 1 })
    respond = () => null
    const pending = api.complete(request(address))
    const canceled = expect(pending).rejects.toMatchObject({ code: 'canceled' })
    await expect(api.complete(request(address, { id: 'concurrent-task' }))).rejects.toMatchObject({ code: 'busy' })
    await new Promise<void>((resolve) => { setTimeout(resolve, 30) })
    expect(events).toHaveLength(1)
    await api.cancel()
    await canceled
    const record = JSON.parse(await readFile(join(profile, 'teaching-api-acceptance-ledger.json'), 'utf8')).records[0]
    expect(record.status).toBe('unknown')
    expect(record.cnyHeld).toBeGreaterThan(0)

    api = createAiProvider({ profile, safeStorage: protect })
    const sent = events.length
    const restartedState = execFileSync('node.exe', ['-e', `
      const { createTeachingRequestBudget } = require(${JSON.stringify(budgetModulePath)});
      const budget = createTeachingRequestBudget({ profile: ${JSON.stringify(profile)} });
      process.stdout.write(JSON.stringify(budget.state()));
    `], { encoding: 'utf8' })
    expect(JSON.parse(restartedState)).toMatchObject({
      mode: 'acceptance',
      totals: { requests: 1 },
      unknownOutcomes: 1,
    })
    await expect(api.complete(request(address, { id: 'different-task', text: '换一个项目继续' })))
      .rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(sent)
  })

  it('blocks unknown or mismatched model pricing before the HTTP request and prevents ledger replacement', async () => {
    await enable()
    await setAcceptanceBudget({ maxHttpRequests: 3, pricing: undefined })
    await expect(api.complete(request(address))).rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(0)
    await setAcceptanceBudget({ maxHttpRequests: 3, pricing: { modelId: 'different-model', inputCnyPerMillion: 1, outputCnyPerMillion: 2, verifiedAt: '2026-12-26', source: 'local test fixture only' } })
    await expect(api.complete(request(address))).rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(0)

    await setAcceptanceBudget({ maxHttpRequests: 3, pricing: undefined })
    await api.models(address)
    const sent = events.length
    await expect(api.complete(request(address, { id: 'unknown-cost-follow-up' })))
      .rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(sent)

    await setAcceptanceBudget({ authorizationId: 'different-authorization', pricing: undefined })
    await expect(api.complete(request(address, { id: 'ledger-reset-attempt' })))
      .rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(sent)
  })

  it('keeps the full remaining money envelope when a successful reply has no usage data', async () => {
    await enable()
    await setAcceptanceBudget({ maxHttpRequests: 3 })
    respond = () => ({ value: { choices: [{ finish_reason: 'stop', message: { content: '已收到，但用量缺失' } }] } })
    await expect(api.complete(request(address))).resolves.toMatchObject({ text: '已收到，但用量缺失', usage: null })
    const ledger = JSON.parse(await readFile(join(profile, 'teaching-api-acceptance-ledger.json'), 'utf8')) as {
      records: Array<{ status: string; cnyHeld: number; tokensHeld: number }>
    }
    expect(ledger.records[0]).toMatchObject({ status: 'unknown', cnyHeld: 8, tokensHeld: 20_000 })
    const sent = events.length
    await expect(api.complete(request(address, { id: 'cannot-retry-unknown-cost' }))).rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(sent)
  })

  it('reconciles actual provider usage and blocks future sends if actual cost exceeds the authorized cap', async () => {
    await enable()
    await setAcceptanceBudget({ maxHttpRequests: 2, maxEstimatedTokens: 500_000 })
    respond = () => ({ value: {
      choices: [{ finish_reason: 'stop', message: { content: 'mock only' } }],
      model: 'deepseek-fixture', usage: { total_tokens: 300_000, prompt_tokens: 100_000, completion_tokens: 200_000 },
    } })
    await api.complete(request(address))
    const ledger = JSON.parse(await readFile(join(profile, 'teaching-api-acceptance-ledger.json'), 'utf8')) as {
      records: Array<{ status: string; tokensHeld: number; cnyHeld: number }>
    }
    expect(ledger.records[0]).toMatchObject({ status: 'overrun', tokensHeld: 300_000, cnyHeld: 9, reportedModel: 'deepseek-fixture', promptTokens: 100_000, completionTokens: 200_000 })
    const sent = events.length
    await expect(api.complete(request(address, { id: 'after-reconciled-overrun' }))).rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(sent)
  })

  it('fails closed if an acceptance policy is removed after its durable ledger exists', async () => {
    await enable()
    await setAcceptanceBudget({ maxHttpRequests: 3 })
    await api.complete(request(address))
    await rm(join(profile, 'teaching-api-acceptance-policy.json'), { force: true })
    const sent = events.length
    await expect(api.complete(request(address, { id: 'missing-policy-must-not-reset' }))).rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(sent)
  })

  it('blocks a token overrun before reaching the mock provider', async () => {
    await enable()
    await setAcceptanceBudget({ maxEstimatedTokens: 400 })
    await expect(api.complete(request(address))).rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(0)
    await expect(readFile(join(profile, 'teaching-api-acceptance-ledger.json'), 'utf8'))
      .rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects a cumulative authorization above the current eight-yuan ceiling before any provider request', async () => {
    await enable()
    await setAcceptanceBudget({ maxCumulativeCny: 8.01 })
    await expect(api.complete(request(address))).rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(0)
  })

  it('shares the same acceptance request ceiling with the trusted multi-turn Agent provider path', async () => {
    await enable({ ...settings, tools: true })
    await setAcceptanceBudget({ maxHttpRequests: 1 })
    await api.models(address)
    const sent = events.length
    await expect(api.reactionTurn(address, [{ role: 'user', content: '继续' }], []))
      .rejects.toMatchObject({ code: 'budget' })
    expect(events).toHaveLength(sent)
  })
})

it('rejects stale confirmations even when the destination stays the same and retains spent tokens',async()=>{
  const initial=await enable()
  await api.complete(request(address))
  await enable({...settings,model:'new-model'})
  await expect(api.complete({...request(address),configurationRevision:initial.configurationRevision})).rejects.toMatchObject({code:'request'})
  expect(events).toHaveLength(1)
  await enable({...settings,baseUrl:address+'/other'})
  expect((await api.state()).sessionSpent).toBe(23)
})

it('bounds the first route turn and respects the configured recovery ceiling', async () => {
  await enable({ ...settings, maxTokens: 8192 })
  respond = () => ({ value: { choices: [{ finish_reason: 'length', message: { content: '' } }] } })
  const first = await api.complete(request(address, { mode: 'route' }))
  expect(first.truncated).toBe(true)
  await api.complete(request(address, { mode: 'route', recoverOutput: true }))
  await enable({ ...settings, maxTokens: 512 })
  await api.complete(request(address, { mode: 'route', recoverOutput: true }))
  expect(events.map(event => event.body?.max_tokens)).toEqual([4096, 8192, 512])
})

it('never parses a locally clipped streamed decision as complete', async () => {
  await enable({ ...settings, maxTokens: 8192, stream: true })
  const stream = (size: number) => ({ events: [
    'data: ' + JSON.stringify({ choices: [{ delta: { content: 'x'.repeat(size) }, finish_reason: 'stop' }] }) + '\n\n',
    'data: [DONE]\n\n',
  ] })
  respond = () => stream(17000)
  expect((await api.complete(request(address, { mode: 'route' }))).text).toHaveLength(17000)
  respond = () => stream(33000)
  await expect(api.complete(request(address, { mode: 'route' }))).resolves.toMatchObject({ truncated: true, text: '' })
})
