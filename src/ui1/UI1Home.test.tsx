import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import UI1Home from './UI1Home'

const { loadModel, buildLesson, encodeSceneDocument } = vi.hoisted(() => ({
  loadModel: vi.fn(),
  buildLesson: vi.fn(),
  encodeSceneDocument: vi.fn(),
}))

vi.mock('../scene/ui/sources', () => ({
  classroomSources: [{ id: 'h2o', kind: 'molecule', name: '水', formula: 'H₂O', references: [{ label: '教师版模型' }], limitation: '理想教学坐标' }],
  loadModel,
}))
vi.mock('../native61/structureLesson', () => ({ buildLesson }))
vi.mock('../scene/core', () => ({ encodeSceneDocument }))
vi.mock('../components/ConformerViewer', () => ({
  ConformerViewer: ({ onAtomSelect, label }: { onAtomSelect?: (serial: number) => void; label: string }) => <div aria-label={label}>
    {[1, 2, 3].map(serial => <button key={serial} onClick={() => onAtomSelect?.(serial)} aria-label={`测试选择原子 ${serial}`}>原子 {serial}</button>)}
  </div>,
}))

const waterXyz = `3\nWater bent geometry\nO 0.0000 0.0000 0.0000\nH 0.7570 0.5860 0.0000\nH -0.7570 0.5860 0.0000\n`
const props = { onOpenAssistant: vi.fn(), onOpenSettings: vi.fn(), onOpenClassic: vi.fn(), onOpenScience: vi.fn(), onStartTask: vi.fn() }

describe('UI.1 home and real local molecule task', () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.clearAllMocks()
    loadModel.mockResolvedValue({ kind: 'molecule', format: 'xyz', data: waterXyz })
    buildLesson.mockResolvedValue({ id: 'water-scene' })
    encodeSceneDocument.mockReturnValue('encoded-water-scene')
  })

  it('exposes three distinct design directions and keeps the recommended direction as default', () => {
    render(<UI1Home {...props} />)
    expect(screen.getByRole('main')).toHaveClass('ui1-theme-moss')
    fireEvent.click(screen.getByRole('button', { name: /设计探索/ }))
    expect(screen.getByRole('button', { name: /A · 深海分子工作室/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /B · 纸本科学编辑台/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /C · 苔影实验室/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: /B · 纸本科学编辑台/ }))
    expect(screen.getByRole('main')).toHaveClass('ui1-theme-paper')
  })

  it('routes settings controls to configuration and keeps the teaching assistant as a separate destination', () => {
    render(<UI1Home {...props} />)
    fireEvent.click(screen.getByRole('button', { name: '打开 AI 设置' }))
    expect(props.onOpenSettings).toHaveBeenCalledTimes(1)
    expect(props.onOpenAssistant).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /打开侧边栏/ }))
    fireEvent.click(screen.getByRole('button', { name: '教学助手' }))
    expect(props.onOpenAssistant).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'AI 服务设置' }))
    expect(props.onOpenSettings).toHaveBeenCalledTimes(2)
  })

  it('opens existing AI service configuration from the resource shortcut menu', () => {
    render(<UI1Home {...props} />)
    fireEvent.click(screen.getByRole('button', { name: '打开资源入口' }))
    fireEvent.click(screen.getByRole('button', { name: '配置 AI 服务' }))
    expect(props.onOpenSettings).toHaveBeenCalledTimes(1)
    expect(props.onOpenAssistant).not.toHaveBeenCalled()
  })

  it('routes natural language requests directly into the Agent workspace', () => {
    render(<UI1Home {...props} />)
    fireEvent.change(screen.getByRole('textbox', { name: /描述你想在课堂上完成/ }), { target: { value: '比较晶体结构与性质' } })
    fireEvent.click(screen.getByRole('button', { name: '开始任务' }))
    expect(props.onStartTask).toHaveBeenCalledWith('比较晶体结构与性质')
    expect(props.onOpenAssistant).not.toHaveBeenCalled()
  })

  it('routes a science task into the split native workspace when UI.1.1 is enabled', () => {
    const onStartTask = vi.fn()
    render(<UI1Home {...props} onStartTask={onStartTask} />)
    fireEvent.change(screen.getByRole('textbox', { name: /描述你想在课堂上完成/ }), { target: { value: '展示水分子结构，并测量 H—O—H 键角' } })
    fireEvent.click(screen.getByRole('button', { name: '开始任务' }))
    expect(onStartTask).toHaveBeenCalledWith('展示水分子结构，并测量 H—O—H 键角')
    expect(props.onOpenAssistant).not.toHaveBeenCalled()
  })

  it('routes a pure concept question to AI instead of answering from the local demo', () => {
    const onStartTask = vi.fn()
    render(<UI1Home {...props} onStartTask={onStartTask} />)
    fireEvent.change(screen.getByRole('textbox', { name: /描述你想在课堂上完成/ }), { target: { value: '解释一下离子键为什么能形成' } })
    fireEvent.click(screen.getByRole('button', { name: '开始任务' }))
    expect(onStartTask).toHaveBeenCalledWith('解释一下离子键为什么能形成')
    expect(screen.queryByText('正在读取本机水分子结构…')).not.toBeInTheDocument()
  })

  it('opens the native science workspace for an explicit classroom display request', () => {
    const onStartTask = vi.fn()
    render(<UI1Home {...props} onStartTask={onStartTask} />)
    fireEvent.change(screen.getByRole('textbox', { name: /描述你想在课堂上完成/ }), { target: { value: '我想给学生展示一下食盐溶于水以后的微观粒子' } })
    fireEvent.click(screen.getByRole('button', { name: '开始任务' }))
    expect(onStartTask).toHaveBeenCalledWith('我想给学生展示一下食盐溶于水以后的微观粒子')
    expect(screen.queryByText('新对话')).not.toBeInTheDocument()
  })

  it('adds only a lightweight continue/recent entry when P2 supplies recent projects', () => {
    const onResumeRecent = vi.fn()
    render(<UI1Home {...props} onResumeRecent={onResumeRecent} recentProjects={[
      { title: '氨与甲烷：键角对比', projectId: 'p1', revision: 7, lastOpenedAt: '2026-12-22T01:00:00.000Z', available: true },
      { title: '水的键角', projectId: 'p2', revision: 3, lastOpenedAt: '2026-12-21T01:00:00.000Z', available: true },
    ]} />)
    expect(screen.getByRole('region', { name: '最近科学项目' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /氨与甲烷：键角对比/ }))
    expect(onResumeRecent).toHaveBeenCalledWith(0)
    fireEvent.click(screen.getByRole('button', { name: '水的键角' }))
    expect(onResumeRecent).toHaveBeenCalledWith(1)
    expect(screen.getByText('继续上次项目')).toBeInTheDocument()
  })

  it('keeps the original homepage unchanged when no recent project is supplied', () => {
    render(<UI1Home {...props} />)
    expect(screen.queryByRole('region', { name: '最近科学项目' })).not.toBeInTheDocument()
    expect(screen.queryByText('继续上次项目')).not.toBeInTheDocument()
  })
})
