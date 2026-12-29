import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiBridge, AiReply, AiState } from '../scene/ai/policy'
import { decodeSceneDocument } from '../scene/core'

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
import {conversationSnapshotKey,writeConversationSnapshot} from './chatSession'
import { teachingExecutionModeKey } from './executionMode'

const state: AiState = {
  enabled: true, provider: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash',
  timeoutSeconds: 15, maxTokens: 800, sessionBudget: 4000, tools: true, stream: true,
  keyStored: true, keyInSession: false, secureStorage: true, sessionSpent: 0, configurationRevision: 1,
}

function fakeAi(): AiBridge {
  const reply: AiReply = { text: 'ok', drafts: [], usage: 0, sessionSpent: 0, truncated: false }
  return {
    state: vi.fn(async () => ({ ...state })), configure: vi.fn(), models: vi.fn(async () => [state.model]),
    complete: vi.fn(async (...args: Parameters<AiBridge['complete']>) => { void args; return reply }),
    cancel: vi.fn(async () => {}), onChunk: vi.fn(() => () => {}),
  }
}

describe('Workspace current-canvas permission', () => {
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
  })

  it('binds consent to project, session and data scope but not revisions', async () => {
    const scene = { projectId:'p',sessionId:'s',scopeVersion:2,title:'同名',resources:[],formulas:[],measurements:[],revision:1 }
    const ui = (changes: Partial<typeof scene>) => <Workspace openClassic={vi.fn()} sceneContext={{...scene,...changes}} />
    const {rerender} = render(ui({}))
    fireEvent.click(screen.getByRole('button',{name:'打开附加操作'}))
    const box = await screen.findByRole('checkbox',{name:/允许助手参考当前工程/})
    for (const change of [{projectId:'q'},{sessionId:'new'},{scopeVersion:3}]) {
      fireEvent.click(box)
      rerender(ui({revision:2}))
      expect(box).toBeChecked()
      rerender(ui(change))
      expect(box).not.toBeChecked()
      rerender(ui({}))
      expect(box).not.toBeChecked()
    }
    fireEvent.click(box)
    fireEvent.click(box)
    rerender(ui({revision:3}))
    expect(box).not.toBeChecked()
  })

  it('keeps explicit canvas permission while the teacher types and clears the composer', async () => {
    render(<Workspace openClassic={vi.fn()} sceneContext={{
      title: '测试工程', resources: ['水分子'], formulas: ['H₂O'], measurements: ['键角'], revision: 4,
    }} />)

    fireEvent.click(screen.getByRole('button', { name: '打开附加操作' }))
    const permission = await screen.findByRole('checkbox', { name: /允许助手参考当前工程/ })
    fireEvent.click(permission)
    expect(screen.getByText(/助手已获准参考当前工程名称、资源、分子式、显示设置、本机测量和活动结构的元素编号；不共享坐标/)).toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox', { name: '给教学助手发消息' }), { target: { value: '继续比较水分子结构' } })
    await waitFor(() => expect(permission).toBeChecked())
    expect(screen.getByText(/助手已获准参考当前工程名称、资源、分子式、显示设置、本机测量和活动结构的元素编号；不共享坐标/)).toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox', { name: '给教学助手发消息' }), { target: { value: '' } })
    await waitFor(() => expect(permission).toBeChecked())
  })

  it('opens a matched native animation without creating an engineering document', async () => {
    const { playableScenes } = await import('../reactions/data/playable-scenes')
    const { id, titleZh:title } = playableScenes[0]!.reaction
    const resource = { id,title,kind:'animation',target:id,aliases:[],formulas:[],facts:[],sources:[],review:'来源复核' }
    const index={ search:()=>[{resource,score:100,reason:'exact'}],get:()=>resource,vector35:()=>[] }
    resourcesMock.mockResolvedValue({index,accepted:[],issues:0,sources:[],records:[]})
    const complete = vi.fn(async()=>({text:JSON.stringify({action:'search',searches:[title],constraints:'',playExisting:true}),drafts:[],usage:1,sessionSpent:1,truncated:false}))
    window.microchemAi={...fakeAi(),complete}
    const playback={current:vi.fn(()=>true)}
    const onSceneOpen=vi.fn()
    render(<Workspace inline openClassic={vi.fn()} initialPrompt={'播放'+title} playback={playback} onSceneOpen={onSceneOpen}/>)
    await waitFor(()=>expect(playback.current).toHaveBeenCalledWith(id))
    expect(playback.current).toHaveBeenCalledOnce()
    expect(onSceneOpen).not.toHaveBeenCalled()
  })

  it('keeps an unscoped home request alive during first canvas registration', async () => {
    let finish!: (value: AiReply) => void
    const complete = vi.fn(() => new Promise<AiReply>(resolve => { finish = resolve }))
    window.microchemAi = { ...fakeAi(), complete }
    const props = {openClassic:vi.fn(),initialPrompt:'解释分子极性',inline:true}
    const {rerender} = render(<Workspace {...props} />)
    await waitFor(() => expect(complete).toHaveBeenCalledOnce())
    rerender(<Workspace {...props} sceneContext={{projectId:'first',title:'新建',revision:0,resources:[],formulas:[],measurements:[]}} />)
    finish({text:JSON.stringify({action:'answer',searches:[],constraints:'',answer:'分子极性取决于电荷分布。'}),drafts:[],usage:10,sessionSpent:10,truncated:false})
    expect(await screen.findByText('分子极性取决于电荷分布。')).toBeInTheDocument()
    expect(complete).toHaveBeenCalledOnce()
  })

  it('sends the approved canvas summary with the first model route request', async () => {
    const complete = vi.fn<AiBridge['complete']>(async request => {
      void request
      return {
      text: JSON.stringify({ action: 'answer', searches: [], constraints: '', answer: '本机测量显示 H₂O 为 103.98°。' }),
      drafts: [], usage: 18, sessionSpent: 18, truncated: false,
      }
    })
    const ai = { ...fakeAi(), complete }
    window.microchemAi = ai
    render(<Workspace openClassic={vi.fn()} sceneContext={{
      title: '水与二氧化碳比较', resources: ['水分子', '二氧化碳'], formulas: ['H₂O', 'CO₂'],
      measurements: ['H–O–H=103.98°', 'O–C–O=180°'], revision: 5,
    }} />)

    fireEvent.click(screen.getByRole('button', { name: '打开附加操作' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: /允许助手参考当前工程/ }))
    fireEvent.change(screen.getByRole('textbox', { name: '给教学助手发消息' }), {
      target: { value: '读取当前画布保存的水分子键角' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送消息' }))

    await waitFor(() => expect(complete).toHaveBeenCalledOnce())
    const firstRequest = complete.mock.calls[0]?.[0]
    expect(firstRequest?.text).toContain('教师已单独授权的当前画布摘要')
    expect(firstRequest?.text).toContain('水与二氧化碳比较')
    expect(firstRequest?.text).toContain('H–O–H=103.98°')
    expect(await screen.findByText('本机测量显示 H₂O 为 103.98°。')).toBeInTheDocument()
  })

  it('restores the local transcript after a remount without automatically sending a model request', async () => {
    const snapshot={version:1 as const,items:[
      {id:'u-1',role:'user' as const,text:'请比较水与二氧化碳'},
      {id:'a-1',role:'assistant' as const,text:'水为弯曲结构；二氧化碳为直线结构。'},
      {id:'u-2',role:'user' as const,text:'再补充它们的键角差异'},
    ],turns:[{question:'请比较水与二氧化碳',answer:'水为弯曲结构；二氧化碳为直线结构。'}]}
    expect(writeConversationSnapshot(snapshot)).toBe(true)
    const ai=fakeAi()
    window.microchemAi=ai

    render(<Workspace openClassic={vi.fn()} />)

    expect(await screen.findByText('请比较水与二氧化碳')).toBeInTheDocument()
    expect(await screen.findByText('水为弯曲结构；二氧化碳为直线结构。')).toBeInTheDocument()
    expect(await screen.findByText(/上一步没有完整答复。不会自动重发/)).toBeInTheDocument()
    await waitFor(()=>expect(ai.state).toHaveBeenCalled())
    expect(ai.complete).not.toHaveBeenCalled()
    expect(localStorage.getItem(conversationSnapshotKey)).not.toBeNull()
  })

  it('persists an explicit offline choice and never labels the offline execution mode as Flash', async () => {
    const meta = vi.fn()
    render(<Workspace openClassic={vi.fn()} onAssistantMeta={meta} />)
    await waitFor(() => expect(meta).toHaveBeenCalledWith({ status: 'configured', modelName: 'DeepSeek Flash' }))
    fireEvent.click(screen.getByRole('button', { name: '打开附加操作' }))
    fireEvent.click(await screen.findByRole('button', { name: '本机离线' }))
    expect(localStorage.getItem(teachingExecutionModeKey)).toBe('offline')
    expect(screen.getByLabelText('当前模型或执行模式：本机离线')).toHaveTextContent('本机离线')
    expect(meta).toHaveBeenLastCalledWith({ status: 'offline' })
    expect(meta.mock.calls.some(([status]) => status?.status === 'offline' && status.modelName === 'DeepSeek Flash')).toBe(false)
  })

  it('restores offline mode after remount without exposing the configured model as active', async () => {
    localStorage.setItem(teachingExecutionModeKey, 'offline')
    const meta = vi.fn()
    render(<Workspace openClassic={vi.fn()} onAssistantMeta={meta} />)
    await waitFor(() => expect(meta).toHaveBeenCalledWith({ status: 'offline' }))
    expect(screen.getByLabelText('当前模型或执行模式：本机离线')).toHaveTextContent('本机离线')
    expect(meta.mock.calls.some(([status]) => status?.status === 'configured' && status.modelName === 'DeepSeek Flash')).toBe(false)
  })

  it('explains why an unconfirmed preview cannot be resumed from chat after restart', async () => {
    render(<Workspace openClassic={vi.fn()} measurementOutcome={{
      requestId: 'preview-only', status: 'ready',
      preview: { structureTitle: '测试结构', pointLabels: ['C 1', 'H 2'], measurement: {
        id: 'm1', structureId: 's1', structureRevision: 0, kind: 'distance',
        pointIds: ['a', 'b'], coordinates: [[0, 0, 0], [1, 0, 0]], value: 1,
        unit: 'Å', coordinateMode: 'cartesian', method: '笛卡尔两点距离',
      } },
    }} />)
    expect(await screen.findByText(/尚未加入工程。未确认的建议在重启后失效/)).toBeInTheDocument()
  })

  it('adds a current project save/open event instead of relying on stale historical wording', async () => {
    const saved = { id: 'saved-1', kind: 'saved' as const, title: 'NaCl 测量验收', revision: 9 }
    const { rerender } = render(<Workspace openClassic={vi.fn()} projectLifecycle={saved} />)
    expect(await screen.findByText(/当前工程“NaCl 测量验收”已保存到本机文件/)).toBeInTheDocument()
    rerender(<Workspace openClassic={vi.fn()} projectLifecycle={{ ...saved, id: 'modified-1', kind: 'modified', revision: 10 }} />)
    expect(await screen.findByText(/已有新的画布修改（修订 10）；尚未保存/)).toBeInTheDocument()
    rerender(<Workspace openClassic={vi.fn()} projectLifecycle={{ ...saved, id: 'opened-1', kind: 'opened' }} />)
    expect(await screen.findByText(/已从本机文件重新打开工程“NaCl 测量验收”/)).toBeInTheDocument()
  })

  it('uses the native structure route when a search plan matches a structure the teacher asked to display', async () => {
    const ammonia = {
      version: 1 as const, id: 'catalog:ammonia', kind: 'molecule' as const, title: '氨',
      aliases: ['氨分子'], formulas: ['NH₃'], facts: [], sources: ['PubChem CID 222'], review: '待教师审核', target: 'ammonia',
    }
    const index = {
      search: () => [{ resource: ammonia, score: 94, reason: 'explicit formula' }],
      get: (id: string) => id === ammonia.id ? ammonia : undefined,
      vector35: () => [],
    }
    resourcesMock.mockResolvedValue({ index, accepted: [], issues: 0, sources: [], records: [] })
    const complete = vi.fn<AiBridge['complete']>()
      .mockResolvedValueOnce({
        text: JSON.stringify({ action: 'search', searches: ['氨分子结构'], constraints: '先核对现有资源' }),
        drafts: [], usage: 10, sessionSpent: 10, truncated: false,
      })
      .mockResolvedValueOnce({
        text: JSON.stringify({ ids: ['catalog:ammonia'] }),
        drafts: [], usage: 10, sessionSpent: 20, truncated: false,
      })
    window.microchemAi = { ...fakeAi(), complete }

    render(<Workspace openClassic={vi.fn()} />)
    fireEvent.change(await screen.findByRole('textbox', { name: '给教学助手发消息' }), {
      target: { value: '请在当前工程中加入 NH₃ 分子的三维模型，展示三角锥构型。' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送消息' }))

    await waitFor(() => expect(complete).toHaveBeenCalledTimes(2))
    const continuation = String(complete.mock.calls[1]?.[0]?.text)
    expect(continuation).toContain('教师请求一个物质或单一结构时只选一个 ID')
    expect(continuation).toContain('catalog:ammonia')
    expect(continuation).not.toContain('仅针对明确的单一中性有机分子结构')
  })

  it('opens a checked native structure preview instead of stopping at the structure composer', async () => {
    const ammonia = {
      version: 1 as const, id: 'structure:nh3', kind: 'molecule' as const, title: '氨',
      aliases: ['氨分子'], formulas: ['NH₃'], facts: [], sources: ['教师版教学坐标'], review: '随教师版分发', target: 'nh3',
    }
    const catalogAmmonia = { ...ammonia, id: 'catalog:ammonia', sources: ['PubChem CID 222'], review: '待教师审核', target: 'ammonia' }
    const source = {
      id: 'nh3', kind: 'molecule' as const, name: '氨', formula: 'NH₃', search: ['ammonia'], category: '理想教学模型',
      source: '教师版模型', revision: 'teacher-5.0:nh3', limitation: '局部坐标，键角约 107°', review: '随教师版分发',
      references: [{ label: '教师版 NH₃ 模型' }], inlineSdf: 'N\n  H\n  H\n  H\n',
    }
    const catalogSource = { ...source, id: 'ammonia', source: 'PubChem', review: '待教师审核', inlineSdf: 'N\n  H\n  H\n  H\n' }
    const index = {
      search: () => [
        { resource: ammonia, score: 100, reason: 'exact formula' },
        { resource: catalogAmmonia, score: 98, reason: 'exact name' },
      ],
      get: (id: string) => id === ammonia.id ? ammonia : id === catalogAmmonia.id ? catalogAmmonia : undefined,
      vector35: () => [],
    }
    resourcesMock.mockResolvedValue({ index, accepted: [], issues: 0, sources: [source, catalogSource], records: [] })
    const complete = vi.fn<AiBridge['complete']>()
      .mockResolvedValueOnce({
        text: JSON.stringify({ action: 'structure', searches: ['NH₃'], constraints: '只打开本机已有结构，不保存' }),
        drafts: [], usage: 12, sessionSpent: 12, truncated: false,
      })
      .mockResolvedValueOnce({
        text: JSON.stringify({ ids: ['catalog:ammonia', 'structure:nh3'] }),
        drafts: [], usage: 10, sessionSpent: 22, truncated: false,
      })
    window.microchemAi = { ...fakeAi(), complete }
    const onSceneOpen = vi.fn()

    render(<Workspace inline openClassic={vi.fn()} onSceneOpen={onSceneOpen} />)
    fireEvent.change(await screen.findByRole('textbox', { name: '给教学助手发消息' }), {
      target: { value: '请把本机已有的 NH₃ 氨分子结构加入当前画布观察，不要新建或保存。' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送消息' }))

    await waitFor(() => expect(onSceneOpen).toHaveBeenCalledOnce())
    const document = decodeSceneDocument(String(onSceneOpen.mock.calls[0]?.[0]))
    expect(document.structures).toHaveLength(1)
    expect(document.structures[0]).toMatchObject({ sourceId: 'nh3', title: '氨', kind: 'molecule' })
    expect(document.views.some(view => view.structureId === document.structures[0]?.id)).toBe(true)
    expect(screen.getByText(/多个同名同式分子来源；已按本地检索排序选用首位来源/)).toBeInTheDocument()
    expect(screen.getByText(/已核验 1 个结构的本机坐标，并打开未保存的原生画布预览/)).toBeInTheDocument()
    expect(localStorage.getItem('microchem:personal-equations:v1')).toBeNull()
  })
})
