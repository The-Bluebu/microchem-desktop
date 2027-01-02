import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSceneDocument, decodeSceneDocument, encodeSceneDocument } from '../../scene/core'
import { UI2ProjectWorkspace } from './UI2ProjectWorkspace'
import { isUi2P2Enabled, UI2_P2_ENABLED_KEY } from './featureFlag'
import type { Ui2P2Bridge } from './p1Bridge'

const mocks = vi.hoisted(() => ({
  workbenchProps: [] as Array<Record<string, unknown>>,
  workspaceProps: [] as Array<Record<string, unknown>>,
}))

// Shell tests replace WebGL views. Avoid starting 3Dmol's blob worker in jsdom.
vi.mock('3dmol', () => ({}))
vi.mock('../../scene/ui/ScientificWorkbench', () => ({
  ScientificWorkbench: (props: Record<string, unknown>) => {
    mocks.workbenchProps.push(props)
    return <div data-testid="scientific-workbench" />
  },
}))
vi.mock('../../native61/Workspace', () => ({
  default: (props: Record<string, unknown>) => {
    mocks.workspaceProps.push(props)
    return <div data-testid="native-assistant" />
  },
}))

const project = () => {
  const doc = createSceneDocument('氨 · 键角观察')
  doc.revision = 6
  return { doc, text: encodeSceneDocument(doc) }
}

function makeBridge(overrides: Partial<Ui2P2Bridge> = {}): Ui2P2Bridge {
  return {
    status: vi.fn(async () => ({ enabled: true, protocolVersion: 1, policy: null })),
    openProject: vi.fn(async () => null),
    createProject: vi.fn(async () => null),
    openRecentProject: vi.fn(async () => null),
    listRecentProjects: vi.fn(async () => ({ projects: [] })),
    saveProject: vi.fn(async () => ({ generation: 2, readbackVerified: true, coreDigest: 'b'.repeat(64), lineageId: 'lineage', companionDigest: 'c'.repeat(64) })),
    closeProject: vi.fn(async () => true),
    forkCopiedProject: vi.fn(async () => ({ lineageId: 'new', writable: true, state: 'paired_clean', revision: 6, coreDigest: 'd'.repeat(64) })),
    saveProjectAs: vi.fn(async () => null),
    readDraft: vi.fn(async () => null),
    saveDraft: vi.fn(async (snapshot, expectedRevision) => ({ revision: expectedRevision + 1, snapshot: { ...snapshot, revision: expectedRevision + 1 } })),
    listDrafts: vi.fn(async () => []),
    restoreDraftRevision: vi.fn(async () => ({ revision: 1 })),
    recoverDraftHead: vi.fn(async () => null),
    pruneDraftHistory: vi.fn(async () => ({ removed: [] })),
    listTasks: vi.fn(async () => []),
    readTask: vi.fn(async () => null),
    saveTask: vi.fn(async task => task),
    recoverTasksAfterRestart: vi.fn(async () => ({ interrupted: [], automaticActions: [] })),
    ...overrides,
  }
}

const renderWorkspace = (
  initialProject: Parameters<typeof UI2ProjectWorkspace>[0]['initialProject'] = null,
  extra: Partial<Parameters<typeof UI2ProjectWorkspace>[0]> = {},
) => render(
  <UI2ProjectWorkspace initialPrompt="" initialProject={initialProject} onBackHome={vi.fn()} onOpenClassic={vi.fn()} {...extra} />,
)

describe('UI.2 P2 shell and P1 bridge', () => {
  afterEach(() => { cleanup(); delete window.microchemUi2P1; window.localStorage.clear(); vi.restoreAllMocks() })
  beforeEach(() => {
    mocks.workbenchProps = []
    mocks.workspaceProps = []
    window.history.replaceState(null, '', '/')
  })

  it('is default OFF, enables only from explicit URL or stored flag, and URL 0 overrides storage', () => {
    expect(isUi2P2Enabled('', window.localStorage)).toBe(false)
    expect(isUi2P2Enabled('?ui2=1', window.localStorage)).toBe(true)
    window.localStorage.setItem(UI2_P2_ENABLED_KEY, '1')
    expect(isUi2P2Enabled('', window.localStorage)).toBe(true)
    expect(isUi2P2Enabled('?ui2=0', window.localStorage)).toBe(false)
  })

  it('renders a unified project bar, native canvas, resizable assistant and collapse/reopen without losing the canvas', async () => {
    window.microchemUi2P1 = makeBridge()
    const { container } = renderWorkspace()
    await screen.findByTestId('scientific-workbench')
    expect(container.firstElementChild).toHaveClass('ui2-workspace')
    expect(screen.getByLabelText('项目名称')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: '科学画布工具' })).toBeInTheDocument()
    expect(screen.getByLabelText('AI 教学助手')).toBeInTheDocument()
    expect(screen.getByLabelText('拖动调整 AI 助手宽度')).toHaveAttribute('aria-valuenow', '384')

    fireEvent.click(screen.getByRole('button', { name: '专注' }))
    expect(container.firstElementChild).toHaveAttribute('data-assistant-collapsed', 'true')
    expect(screen.getByLabelText('AI 教学助手')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByTestId('scientific-workbench')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '重新展开 AI 助手' }))
    expect(container.firstElementChild).toHaveAttribute('data-assistant-collapsed', 'false')

    const separator = screen.getByLabelText('拖动调整 AI 助手宽度')
    fireEvent.keyDown(separator, { key: 'ArrowLeft' })
    expect(separator).toHaveAttribute('aria-valuenow', '408')
    fireEvent.keyDown(separator, { key: 'ArrowRight' })
    expect(separator).toHaveAttribute('aria-valuenow', '384')
  })

  it('opens through the real P1 bridge contract, tracks dirty against canonical core text, flushes draft and saves with base digest', async () => {
    const { doc } = project()
    const staleNote = { ...doc, title: '氨 · 未应用的旧草稿', revision: 5 }
    const staleText = encodeSceneDocument(staleNote)
    const bridge = makeBridge({
      openProject: vi.fn(async () => ({
        handle: 'a'.repeat(48), state: 'paired_clean', coreText: JSON.stringify(doc, null, 2), coreDigest: 'a'.repeat(64),
        projectId: doc.id, revision: doc.revision, title: doc.title, lineageId: 'lineage', companion: { projectId: doc.id },
        reason: null, readOnly: false, writable: true, forkable: false, recovery: [],
      })),
      readDraft: vi.fn(async () => ({
        revision: 3, recovered: false,
        snapshot: {
          draftId: `editor-${doc.id}`, taskId: `workspace-${doc.id}`, projectId: doc.id, revision: 3, status: 'building' as const,
          baseWorkingVersion: 0, items: [], editor: { sceneText: staleText, title: doc.title },
        },
      })),
    })
    window.microchemUi2P1 = bridge
    const { container } = renderWorkspace()
    const saveState = () => container.querySelector('.ui2-save-state')
    await screen.findByTestId('scientific-workbench')
    fireEvent.click(screen.getByRole('button', { name: '打开' }))
    await waitFor(() => expect(bridge.openProject).toHaveBeenCalledOnce())
    await waitFor(() => expect(screen.getByLabelText('项目名称')).toHaveValue(doc.title))
    expect(saveState()).toHaveTextContent('已保存')
    expect(mocks.workspaceProps.at(-1)?.conversationScope).toBe('lineage-lineage')
    expect(screen.getByText('发现上次未应用的本机草稿')).toBeInTheDocument()
    expect(screen.getByTestId('scientific-workbench')).toBeInTheDocument()
    const openedPrepared = decodeSceneDocument(String(mocks.workbenchProps.at(-1)?.prepared))
    expect(openedPrepared.title).toBe(doc.title)

    fireEvent.click(screen.getByRole('button', { name: '恢复草稿' }))
    await waitFor(() => expect(screen.getByText('已恢复本机自动暂存的草稿')).toBeInTheDocument())
    expect(saveState()).toHaveTextContent('有未保存修改')

    const edited = { ...doc, title: '氨 · 键角对比', revision: 7 }
    const editedText = encodeSceneDocument(edited)
    act(() => { (mocks.workbenchProps.at(-1)?.onDocumentChange as (value: string) => void)(editedText) })
    await waitFor(() => expect(screen.getByText('已恢复本机自动暂存的草稿')).toBeInTheDocument())
    await waitFor(() => expect(bridge.saveDraft).toHaveBeenCalled(), { timeout: 2500 })
    const draftCall = vi.mocked(bridge.saveDraft).mock.calls.at(-1)!
    expect((draftCall[0] as unknown as { editor: { sceneText: string } }).editor.sceneText).toBe(editedText)

    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(bridge.saveProject).toHaveBeenCalledOnce())
    expect(bridge.saveProject).toHaveBeenCalledWith('a'.repeat(48), editedText, { expectedBaseDigest: 'a'.repeat(64) })
    await waitFor(() => expect(screen.getByText('已保存到文件并读回验证')).toBeInTheDocument())
    expect(saveState()).toHaveTextContent('已保存')
    expect(mocks.workspaceProps.at(-1)?.projectLifecycle).toMatchObject({ kind: 'saved', title: '氨 · 键角对比' })
  })

  it('reports a failed save honestly and keeps the dirty canvas plus original digest', async () => {
    const { doc } = project()
    const bridge = makeBridge({
      openProject: vi.fn(async () => ({
        handle: 'e'.repeat(48), state: 'paired_clean', coreText: encodeSceneDocument(doc), coreDigest: 'e'.repeat(64),
        projectId: doc.id, revision: doc.revision, title: doc.title, lineageId: 'lineage', companion: {}, reason: null,
        readOnly: false, writable: true, forkable: false, recovery: [],
      })),
      saveProject: vi.fn(async () => { throw Object.assign(new Error('文件已在外部修改；本次未覆盖。'), { code: 'external-change' }) }),
    })
    window.microchemUi2P1 = bridge
    const { container } = renderWorkspace()
    const saveState = () => container.querySelector('.ui2-save-state')
    await screen.findByTestId('scientific-workbench')
    fireEvent.click(screen.getByRole('button', { name: '打开' }))
    await waitFor(() => expect(screen.getByLabelText('项目名称')).toHaveValue(doc.title))
    await waitFor(() => expect(bridge.readDraft).toHaveBeenCalled())
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    const editedText = encodeSceneDocument({ ...doc, revision: 8 })
    act(() => { (mocks.workbenchProps.at(-1)?.onDocumentChange as (value: string) => void)(editedText) })
    await waitFor(() => expect(saveState()).toHaveTextContent('有未保存修改'))
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(screen.getByText('保存未完成，当前工作副本仍保留')).toBeInTheDocument())
    expect(screen.getByRole('button', {name:'重试保存'})).toBeEnabled()
    expect(saveState()).toHaveTextContent('保存失败')
    expect(screen.getByTestId('scientific-workbench')).toBeInTheDocument()
  })

  it('brings a same-project classic-workbench change back as a dirty UI.2 copy without changing the P1 base digest', async () => {
    const { doc } = project()
    const bridge = makeBridge({ openProject: vi.fn(async () => ({
      handle: 'f'.repeat(48), state: 'paired_clean', coreText: encodeSceneDocument(doc), coreDigest: 'f'.repeat(64),
      projectId: doc.id, revision: doc.revision, title: doc.title, lineageId: 'lineage', companion: { projectId: doc.id },
      reason: null, readOnly: false, writable: true, forkable: false, recovery: [],
    })) })
    window.microchemUi2P1 = bridge
    const view = renderWorkspace()
    await screen.findByTestId('scientific-workbench')
    fireEvent.click(screen.getByRole('button', { name: '打开' }))
    await waitFor(() => expect(screen.getByLabelText('项目名称')).toHaveValue(doc.title))

    const returned = encodeSceneDocument({ ...doc, title: '经典工作台修改后的项目', revision: doc.revision + 1 })
    view.rerender(<UI2ProjectWorkspace initialPrompt="" initialProject={null} classicReturn={{ id: 1, document: returned }} onBackHome={vi.fn()} onOpenClassic={vi.fn()} />)
    await waitFor(() => expect(screen.getByLabelText('项目名称')).toHaveValue('经典工作台修改后的项目'))
    expect(screen.getByText('已接回经典工作台的画布修改')).toBeInTheDocument()
    expect(view.container.querySelector('.ui2-save-state')).toHaveTextContent('有未保存修改')
    expect(mocks.workbenchProps.at(-1)?.prepared).toBe(returned)

    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(bridge.saveProject).toHaveBeenCalledWith('f'.repeat(48), returned, { expectedBaseDigest: 'f'.repeat(64) }))
  })

  it('does not silently replace the current UI.2 project when classic returns another project identity', async () => {
    const { doc } = project()
    const bridge = makeBridge({ openProject: vi.fn(async () => ({
      handle: '9'.repeat(48), state: 'paired_clean', coreText: encodeSceneDocument(doc), coreDigest: '9'.repeat(64),
      projectId: doc.id, revision: doc.revision, title: doc.title, lineageId: 'lineage', companion: { projectId: doc.id },
      reason: null, readOnly: false, writable: true, forkable: false, recovery: [],
    })) })
    window.microchemUi2P1 = bridge
    const view = renderWorkspace()
    await screen.findByTestId('scientific-workbench')
    fireEvent.click(screen.getByRole('button', { name: '打开' }))
    await waitFor(() => expect(screen.getByLabelText('项目名称')).toHaveValue(doc.title))
    const other = createSceneDocument('另一个经典工程')
    const otherText = encodeSceneDocument(other)
    view.rerender(<UI2ProjectWorkspace initialPrompt="" initialProject={null} classicReturn={{ id: 2, document: otherText }} onBackHome={vi.fn()} onOpenClassic={vi.fn()} />)
    await screen.findByText('另一个经典工程已带回')
    expect(screen.getByLabelText('项目名称')).toHaveValue(doc.title)
    expect(screen.getByRole('button', { name: '作为独立副本继续' })).toBeInTheDocument()

    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: '作为独立副本继续' }))
    await waitFor(() => expect(screen.getByLabelText('项目名称')).toHaveValue('另一个经典工程'))
    expect(bridge.closeProject).toHaveBeenCalledWith('9'.repeat(48))
    expect(view.container.querySelector('.ui2-save-state')).toHaveTextContent('新项目 · 未保存')
    expect(screen.getByText('已将经典工程作为独立 UI.2 工作副本打开')).toBeInTheDocument()
  })

  it('starts with the assistant collapsed on a narrow window while keeping native canvas tools reachable', async () => {
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 900 })
    window.microchemUi2P1 = makeBridge()
    try {
      const { container } = renderWorkspace()
      await screen.findByTestId('scientific-workbench')
      expect(container.firstElementChild).toHaveAttribute('data-assistant-collapsed', 'true')
      expect(screen.getByLabelText('AI 教学助手')).toHaveAttribute('aria-hidden', 'true')
      expect(screen.getByRole('navigation', { name: '科学画布工具' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '重新展开 AI 助手' }))
      expect(container.firstElementChild).toHaveAttribute('data-assistant-collapsed', 'false')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
    }
  })
})
