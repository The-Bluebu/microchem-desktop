import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiBridge, AiReply, AiState } from '../scene/ai/policy'
import { validateStructure } from '../chemistry/api'
import { TeachingTask } from './agent'
import type { SearchService, Resource } from './contracts'
import { TeachingPanel } from './TeachingPanel'

vi.mock('../chemistry/api', () => ({ validateStructure: vi.fn() }))

const state: AiState = {
  enabled: true, provider: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash',
  timeoutSeconds: 15, maxTokens: 800, sessionBudget: 4000, tools: true, stream: true,
  keyStored: true, keyInSession: false, secureStorage: true, sessionSpent: 0, configurationRevision: 9,
}

function fixture() {
  const resource: Resource = {
    version: 1, id: 'catalog:water', kind: 'molecule', title: '水分子', aliases: ['水'], formulas: ['H₂O'],
    facts: ['弯曲形'], sources: ['内置结构目录'], review: '来源复核', target: 'water',
  }
  const index: SearchService = {
    search: () => [{ resource, score: 100, reason: '名称精确匹配' }],
    get: id => id === resource.id ? resource : undefined,
  }
  return index
}

function fakeAi() {
  const reply: AiReply = { text: '水分子呈弯曲形，键角应结合实际模型坐标测量。', drafts: [], usage: 28, sessionSpent: 28, truncated: false }
  return {
    state: vi.fn(async () => ({ ...state })), configure: vi.fn(), models: vi.fn(async () => [state.model]),
    complete: vi.fn(async () => reply), cancel: vi.fn(async () => {}), onChunk: vi.fn(() => () => {}),
  } satisfies AiBridge
}

describe('TeachingPanel automatic Agent continuation', () => {
  afterEach(() => { cleanup(); delete window.microchemAi; delete window.microchemResearch; vi.mocked(validateStructure).mockReset() })

  it('continues with DeepSeek after a tool route without asking for a second send confirmation', async () => {
    const ai = fakeAi()
    window.microchemAi = ai
    const index = fixture()
    const task = new TeachingTask(index)
    await task.searchQueries(['水分子'], '查找水分子')
    const onTurn = vi.fn()
    render(<TeachingPanel
      index={index} task={task} history={[]} onTurn={onTurn} onChange={vi.fn()}
      onQueue={vi.fn()} onFollow={vi.fn()} onPlan={vi.fn()} onMolecule={vi.fn()} onExercise={vi.fn()}
      onSelect={vi.fn()} onExperiment={vi.fn()} onOpen={vi.fn()} onResume={vi.fn()}
      autoAction="explain" autoRunId="task-1"
    />)

    await waitFor(() => expect(ai.complete).toHaveBeenCalledTimes(1))
    expect(await screen.findByText(/水分子呈弯曲形/)).toBeInTheDocument()
    expect(onTurn).toHaveBeenCalledWith({ question: '查找水分子', answer: '水分子呈弯曲形，键角应结合实际模型坐标测量。' })
    expect(screen.queryByText('确认发送给教学模型')).not.toBeInTheDocument()
    expect(screen.getByText(/没有自动保存或覆盖工程内容/)).toBeInTheDocument()
  })

  it('updates the result status after the teacher confirms a molecule into the current project', async () => {
    const ai = fakeAi()
    ai.complete.mockResolvedValueOnce({
      text: JSON.stringify({ name: '乙醇', formula: 'C2H6O', smiles: 'CCO' }), drafts: [], usage: 36, sessionSpent: 36, truncated: false,
    })
    window.microchemAi = ai
    vi.mocked(validateStructure).mockResolvedValueOnce({
      api_version: '1', valid: true, normalized: { canonical_smiles: 'CCO', molfile: '' },
      properties: { formula: 'C2H6O', net_charge: 0, atom_count: 9, heavy_atom_count: 3, bond_count: 2, assigned_stereocenters: 0, unassigned_stereocenters: 0, stereochemistry_summary: 'none' }, diagnostics: [],
    })
    const index: SearchService = { search: () => [], get: () => undefined }
    const task = new TeachingTask(index)
    await task.searchQueries(['乙醇'], '查找或创建乙醇')
    const onTurn = vi.fn()
    const onMolecule = vi.fn()
    const props = {
      index, task, history: [], onTurn, onChange: vi.fn(), onQueue: vi.fn(), onFollow: vi.fn(), onPlan: vi.fn(),
      onMolecule, onExercise: vi.fn(), onSelect: vi.fn(), onExperiment: vi.fn(), onOpen: vi.fn(), onResume: vi.fn(),
      autoAction: 'molecule' as const, autoRunId: 'create-ethanol',
    }
    const view = render(<TeachingPanel {...props} />)
    await waitFor(() => expect(onMolecule).toHaveBeenCalledOnce())
    expect(screen.getByText(/没有自动保存或覆盖工程内容/)).toBeInTheDocument()
    view.rerender(<TeachingPanel {...props} moleculeAddedToCurrent />)
    expect(screen.getByText(/结构已加入当前工程；工程文件尚未保存/)).toBeInTheDocument()
  })
})
