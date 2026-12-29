import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { SceneExperimentClip } from '../../../scene/core'
import RedoxBridgeWorkbench from './RedoxBridgeWorkbench'
import { initialRedoxBridge } from './redoxBridgeModel'

const zinc = 'Zn(s) -> Zn^2+(aq) + 2 e^-'
const copper = 'Cu²⁺(aq) + 2 e⁻ → Cu(s)'
const ironLesson = { ...initialRedoxBridge, reductionFactor: 2 }

afterEach(cleanup)

it('calculates learner-authored half reactions without replacing the guided bridge', () => {
  render(<RedoxBridgeWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '应用最简倍数' }))
  expect(screen.getAllByText('Fe(s) + 2 Fe³⁺(aq) → 3 Fe²⁺(aq)')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: '自由输入' }))
  const first = screen.getByRole('textbox', { name: '第一条半反应' })
  const second = screen.getByRole('textbox', { name: '第二条半反应' })
  expect(first).toHaveValue('')
  expect(screen.queryByRole('slider', { name: '双线桥演示进度' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '填入当前例题' }))
  expect(first).toHaveValue('Fe(s) → Fe²⁺(aq) + 2 e⁻')
  fireEvent.change(first, { target: { value: copper } })
  fireEvent.change(second, { target: { value: zinc } })
  fireEvent.click(screen.getByRole('button', { name: '核算并合并' }))
  expect(screen.getByRole('status')).toHaveTextContent('失去和获得的电子均为 2 e⁻，差值为 0。')
  const table = within(screen.getByRole('table', { name: '最简净式的守恒核对' }))
  expect(within(table.getByRole('row', { name: '总电荷 2 2' })).getAllByRole('cell')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: '例题演示' }))
  expect(screen.getAllByText('Fe(s) + 2 Fe³⁺(aq) → 3 Fe²⁺(aq)')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: '自由输入' }))
  expect(first).toHaveValue(copper)
  expect(second).toHaveValue(zinc)
})

it('saves partial drafts verbatim, restores them, and clears a stale calculation after edits', () => {
  const onSave = vi.fn()
  const saved = { first: copper, second: '' }
  const checkpoint: SceneExperimentClip = {
    id: 'saved-half-draft', title: '学生半反应草稿', modelId: 'redoxBridge', modelRevision: 1,
    parameters: ironLesson, progress: 0, halfReactions: saved,
  }
  render(<RedoxBridgeWorkbench checkpoint={checkpoint} onSave={onSave} />)
  const first = screen.getByRole('textbox', { name: '第一条半反应' })
  const second = screen.getByRole('textbox', { name: '第二条半反应' })
  const save = screen.getByRole('button', { name: '保存自由输入到课件' })
  const check = screen.getByRole('button', { name: '核算并合并' })
  expect(first).toHaveValue(copper)
  expect(second).toHaveValue('')
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.click(save)
  expect(onSave).toHaveBeenLastCalledWith(ironLesson, 0, saved)
  fireEvent.click(check)
  expect(screen.getByRole('alert')).toHaveTextContent('第二条半反应。')
  expect(second).toHaveAttribute('aria-invalid', 'true')
  fireEvent.change(second, { target: { value: zinc } })
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.click(check)
  expect(screen.getByRole('region', { name: '自由核算结果' })).toBeVisible()
  fireEvent.click(save)
  expect(onSave).toHaveBeenLastCalledWith(ironLesson, 1, { first: copper, second: zinc })
  fireEvent.change(second, { target: { value: zinc.replace('2 e', '3 e') } })
  expect(screen.queryByRole('region', { name: '自由核算结果' })).toBeNull()
  fireEvent.click(check)
  expect(screen.getByRole('alert')).toHaveTextContent('反应前后总电荷不守恒。')
})

it('replays a saved checked pair and keeps the existing example checkpoint call', () => {
  const onSave = vi.fn()
  const checkpoint: SceneExperimentClip = {
    id: 'saved-half-reaction', title: '学生半反应草稿', modelId: 'redoxBridge', modelRevision: 1,
    parameters: ironLesson, progress: 1, halfReactions: { first: zinc, second: copper },
  }
  render(<RedoxBridgeWorkbench checkpoint={checkpoint} onSave={onSave} />)
  expect(screen.getByRole('region', { name: '自由核算结果' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '例题演示' }))
  fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))
  expect(onSave).toHaveBeenLastCalledWith(ironLesson, 0)
})
