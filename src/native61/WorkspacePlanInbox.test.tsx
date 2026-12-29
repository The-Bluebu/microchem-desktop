import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { AiBridge, AiReply, AiState } from '../scene/ai/policy'
import { planKey, readPlan, type Plan } from './plan'
import { planInboxKey } from './planInbox'

const { resourcesMock } = vi.hoisted(() => ({ resourcesMock: vi.fn() }))
vi.mock('./resources', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./resources')>()),
  resources: resourcesMock,
  addSaved: vi.fn(),
}))
vi.mock('../scene/ui/ScientificWorkbench', () => ({ ScientificWorkbench: () => null }))
vi.mock('../reactions/ui/ReactionCenter', () => ({ ReactionCenter: () => null }))
vi.mock('../components/CreateStructureWizard', () => ({ CreateStructureWizard: () => null }))
vi.mock('../components/StudentLab', () => ({ StudentLab: () => null }))
vi.mock('../catalog/components/CatalogDetail', () => ({ CatalogDetail: () => null }))
vi.mock('../components/StudioPage', () => ({ StudioPage: () => null }))
vi.mock('./LessonComposer', () => ({ LessonComposer: () => null }))
vi.mock('./PlanEditor', () => ({ PlanEditor: () => null }))
vi.mock('./ReviewQueuePanel', () => ({ ReviewQueue: () => null }))

import Workspace from './Workspace'

const state: AiState = {
  enabled: true, provider: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash',
  timeoutSeconds: 15, maxTokens: 800, sessionBudget: 4000, tools: true, stream: true,
  keyStored: true, keyInSession: false, secureStorage: true, sessionSpent: 0, configurationRevision: 1,
}

function fakeAi(): AiBridge {
  const reply: AiReply = { text: 'ok', drafts: [], usage: 0, sessionSpent: 0, truncated: false }
  return {
    state: vi.fn(async () => ({ ...state })), configure: vi.fn(), models: vi.fn(async () => [state.model]),
    complete: vi.fn(async () => reply), cancel: vi.fn(async () => {}), onChunk: vi.fn(() => () => {}),
  }
}

const makePlan = (title: string, query: string): Plan => ({ title, steps: [{ kind: 'molecule', query }] })

describe('Workspace queued composition handoff', () => {
  beforeEach(() => {
    const index = { search: () => [], get: () => undefined, vector35: () => [] }
    resourcesMock.mockResolvedValue({ index, accepted: [], issues: 0, sources: [], records: [] })
    window.microchemAi = fakeAi()
  })

  afterEach(() => {
    cleanup()
    localStorage.clear()
    delete window.microchemAi
    resourcesMock.mockReset()
    vi.restoreAllMocks()
  })

  it('keeps the old checkpoint intact until explicit discard, then allows the new inbox draft to continue', async () => {
    const oldPlan = { plan: makePlan('旧组合草稿', 'NH₃'), ids: [] }
    const newPlan = makePlan('新的水与二氧化碳比较', 'H₂O 与 CO₂')
    localStorage.setItem(planKey, JSON.stringify(oldPlan))
    localStorage.setItem(planInboxKey, JSON.stringify([newPlan]))
    const oldBytes = localStorage.getItem(planKey)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)

    render(<Workspace openClassic={vi.fn()} />)

    expect(await screen.findByRole('region', { name: '当前任务' })).toBeInTheDocument()
    expect(localStorage.getItem(planKey)).toBe(oldBytes)
    const continueDraft = screen.getByRole('button', { name: '继续此草稿' })
    expect(continueDraft).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '明确放弃' }))
    expect(confirm).toHaveBeenCalledOnce()
    await waitFor(() => expect(localStorage.getItem(planKey)).toBeNull())
    expect(localStorage.getItem(planInboxKey)).toBe(JSON.stringify([newPlan]))
    expect(continueDraft).toBeEnabled()

    fireEvent.click(continueDraft)
    await waitFor(() => expect(readPlan()).toEqual({ plan: newPlan, ids: [] }))
    expect(localStorage.getItem(planInboxKey)).toBeNull()
  })
})
