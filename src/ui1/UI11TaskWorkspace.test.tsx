import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UI11TaskWorkspace } from './UI11TaskWorkspace'
import { createSceneDocument, createSceneHistory, decodeSceneDocument, encodeSceneDocument, executeSceneCommands } from '../scene/core'

const sceneMocks = vi.hoisted(() => ({
  workbenchProps: [] as Array<Record<string, unknown>>,
  workspaceProps: [] as Array<Record<string, unknown>>,
  prepared: 'prepared-doc' as string | undefined,
}))

vi.mock('../scene/ui/ScientificWorkbench', () => ({
  ScientificWorkbench: (props: Record<string, unknown>) => {
    sceneMocks.workbenchProps.push(props)
    return <div data-testid="scientific-workbench" />
  },
}))

vi.mock('../native61/Workspace', () => ({
  default: (props: Record<string, unknown>) => {
    sceneMocks.workspaceProps.push(props)
    return <div data-testid="native-workspace" />
  },
}))

function renderWorkspace(overrides: Partial<React.ComponentProps<typeof UI11TaskWorkspace>> = {}) {
  const props = {
    initialPrompt: '初始提示',
    prepared: sceneMocks.prepared,
    onPreparedChange: vi.fn(),
    onBackHome: vi.fn(),
    onOpenClassic: vi.fn(),
    ...overrides,
  }
  return { ...render(<UI11TaskWorkspace {...props} />), props }
}

describe('UI11TaskWorkspace 可访问交互', () => {
  afterEach(cleanup)
  beforeEach(() => {
    sceneMocks.workbenchProps = []
    sceneMocks.workspaceProps = []
    sceneMocks.prepared = 'prepared-doc'
  })

  it('暴露可访问标签并支持折叠/重开 AI 助手', async () => {
    const { container } = renderWorkspace()
    await screen.findByTestId('scientific-workbench')
    expect(screen.getByLabelText('原生科学工作空间')).toBeTruthy()
    expect(screen.getByRole('button', { name: '返回首页' })).toBeTruthy()
    expect(screen.getByRole('separator', { name: '拖动调整 AI 助手宽度' })).toBeTruthy()
    expect(screen.getByLabelText('AI 教学助手')).toBeTruthy()

    fireEvent.click(screen.getByLabelText('收起 AI 助手'))
    const aside = screen.getByLabelText('AI 教学助手')
    expect(aside.getAttribute('aria-hidden')).toBe('true')
    expect(container.firstElementChild?.getAttribute('data-assistant-collapsed')).toBe('true')

    fireEvent.click(screen.getByLabelText('重新展开 AI 助手'))
    expect(aside.getAttribute('aria-hidden')).toBe('false')
    expect(screen.queryByRole('button', { name: '重新展开 AI 助手' })).toBeNull()
  })

  it('分隔条键盘左右调整并受 320–540px 限制', () => {
    renderWorkspace()
    const separator = screen.getByRole('separator', { name: '拖动调整 AI 助手宽度' })
    expect(separator.getAttribute('aria-valuenow')).toBe('390')
    expect(separator.getAttribute('aria-valuemin')).toBe('320')
    expect(separator.getAttribute('aria-valuemax')).toBe('540')

    fireEvent.keyDown(separator, { key: 'ArrowLeft' })
    expect(separator.getAttribute('aria-valuenow')).toBe('414')
    fireEvent.keyDown(separator, { key: 'ArrowRight' })
    expect(separator.getAttribute('aria-valuenow')).toBe('390')

    for (let i = 0; i < 20; i++) fireEvent.keyDown(separator, { key: 'ArrowLeft' })
    expect(separator.getAttribute('aria-valuenow')).toBe('540')

    for (let i = 0; i < 20; i++) fireEvent.keyDown(separator, { key: 'ArrowRight' })
    expect(separator.getAttribute('aria-valuenow')).toBe('320')
  })

  it('ScientificWorkbench 收到 prepared 当前文档', async () => {
    const { rerender } = renderWorkspace({ prepared: 'doc-one' })
    await screen.findByTestId('scientific-workbench')
    expect(sceneMocks.workbenchProps.at(-1)?.prepared).toBe('doc-one')

    rerender(
      <UI11TaskWorkspace
        initialPrompt="初始提示"
        prepared="doc-two"
        onPreparedChange={vi.fn()}
        onBackHome={vi.fn()}
        onOpenClassic={vi.fn()}
      />,
    )
    expect(sceneMocks.workbenchProps.at(-1)?.prepared).toBe('doc-two')
  })

  it('折叠后分隔条不可聚焦', async () => {
    renderWorkspace()
    await screen.findByTestId('scientific-workbench')
    const separator = screen.getByRole('separator', { name: '拖动调整 AI 助手宽度' })
    expect(separator.getAttribute('tabindex')).toBe('0')
    fireEvent.click(screen.getByLabelText('收起 AI 助手'))
    expect(separator.getAttribute('tabindex')).toBe('-1')
  })

  it('把单分子预览并入空白工程时，同时创建左侧原生视图', async () => {
    const current = createSceneDocument('未命名工程')
    const incoming = executeSceneCommands(createSceneHistory(createSceneDocument('结构探究 · 氨')), [
      { type: 'structure.add', structure: { id: 'incoming-nh3', sourceId: 'nh3', title: '氨', kind: 'molecule' } },
      { type: 'view.set', view: { id: 'left', structureId: 'incoming-nh3', selection: [], hidden: [] } },
    ]).document
    const onPreparedChange = vi.fn()
    renderWorkspace({ prepared: encodeSceneDocument(current), onPreparedChange })
    const onSceneOpen = sceneMocks.workspaceProps.at(-1)?.onSceneOpen as (text: string) => void

    act(() => onSceneOpen(encodeSceneDocument(incoming)))

    await waitFor(() => expect(onPreparedChange).toHaveBeenCalledOnce())
    const merged = decodeSceneDocument(String(onPreparedChange.mock.calls[0]?.[0]))
    expect(merged.structures).toHaveLength(1)
    expect(merged.views).toHaveLength(1)
    expect(merged.views[0]).toMatchObject({ id: 'left', structureId: merged.structures[0]?.id })
  })

  it('把经授权的活动点标签传给 Agent，并将测量请求绑定到当前工程版本与结构', async () => {
    const base = createSceneDocument('NaCl 晶胞')
    const document = executeSceneCommands(createSceneHistory(base), [
      { type: 'structure.add', structure: { id: 'nacl-active', sourceId: 'structure:nacl', kind: 'crystal', title: '氯化钠（岩盐）' } },
      { type: 'view.set', view: { id: 'left', structureId: 'nacl-active' } },
    ]).document
    renderWorkspace({ prepared: encodeSceneDocument(document) })
    await screen.findByTestId('scientific-workbench')
    const contextUpdate = sceneMocks.workbenchProps.at(-1)?.onAgentContextChange as (details: { activeStructureId: string; activeStructure: string; pointLabels: string[] }) => void
    act(() => contextUpdate({ activeStructureId: 'nacl-active', activeStructure: '氯化钠（岩盐）', pointLabels: ['Na 1', 'Cl 23'] }))
    const assistantProps = sceneMocks.workspaceProps.at(-1)!
    const context = assistantProps.sceneContext as { revision: number; activeStructureId?: string; pointLabels?: string[] }
    expect(context.activeStructureId).toBe('nacl-active')
    expect(context.pointLabels).toEqual(['Na 1', 'Cl 23'])

    const requestMeasurement = assistantProps.onMeasurementRequest as (intent: { kind: 'distance'; points: string[]; minimumImage: boolean }) => void
    act(() => requestMeasurement({ kind: 'distance', points: ['Na 1', 'Cl 23'], minimumImage: true }))
    const request = sceneMocks.workbenchProps.at(-1)?.agentMeasurementRequest as { expectedRevision: number; expectedStructureId: string; intent: { kind: string } }
    expect(request).toMatchObject({ expectedRevision: document.revision, expectedStructureId: 'nacl-active', intent: { kind: 'distance' } })
  })

  it('把保存和重开生命周期事件从科学画布同步到 Agent 对话', async () => {
    renderWorkspace({ prepared: encodeSceneDocument(createSceneDocument('NaCl 工程')) })
    await screen.findByTestId('scientific-workbench')
    const lifecycle = sceneMocks.workbenchProps.at(-1)?.onProjectLifecycle as (event: { id: string; kind: 'saved' | 'opened'; title: string; revision: number }) => void
    act(() => lifecycle({ id: 'saved-event', kind: 'saved', title: 'NaCl 工程', revision: 8 }))
    expect(sceneMocks.workspaceProps.at(-1)?.projectLifecycle).toMatchObject({ id: 'saved-event', kind: 'saved', title: 'NaCl 工程' })
    act(() => lifecycle({ id: 'opened-event', kind: 'opened', title: 'NaCl 工程', revision: 8 }))
    expect(sceneMocks.workspaceProps.at(-1)?.projectLifecycle).toMatchObject({ id: 'opened-event', kind: 'opened', title: 'NaCl 工程' })
  })
})
