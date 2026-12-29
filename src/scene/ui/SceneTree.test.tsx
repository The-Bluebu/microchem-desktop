import { useState } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createSceneDocument, createSceneHistory, executeSceneCommands, type SceneCommand } from '../core'
import { SceneTree } from './SceneTree'

afterEach(cleanup)

const initial = executeSceneCommands(createSceneHistory(createSceneDocument()), [
  { type: 'structure.add', structure: { id: 'water', title: '水', sourceId: 'catalog-water', kind: 'molecule' } },
  { type: 'group.upsert', group: { id: 'lesson', title: '讲义' } },
  { type: 'group.upsert', group: { id: 'examples', title: '例题', parentId: 'lesson' } },
])

it('moves a structure into a nested group, toggles group visibility, and dissolves a parent without deleting members', () => {
  const seen = vi.fn()
  function Harness() {
    const [history, setHistory] = useState(initial)
    const [selected, setSelected] = useState<string>()
    function apply(command: SceneCommand) {
      seen(command)
      setHistory((value) => executeSceneCommands(value, [command]))
      return true
    }
    return <SceneTree scene={history.document} selectedId={selected} onSelect={setSelected} onCommand={apply} />
  }
  render(<Harness />)
  fireEvent.click(screen.getByRole('button', { name: '水' }))
  const move = screen.getByRole('combobox', { name: '移动 水 到分组' })
  fireEvent.change(move, { target: { value: 'examples' } })
  expect(seen).toHaveBeenCalledWith({ type: 'structure.update', id: 'water', changes: { groupId: 'examples' } })

  const check = screen.getByRole('checkbox', { name: '显示分组 讲义' })
  fireEvent.click(check)
  expect(check).not.toBeChecked()
  expect(screen.getByRole('checkbox', { name: '显示 水' })).toHaveAttribute('title', '所属分组当前隐藏')

  fireEvent.click(screen.getByRole('button', { name: '编辑分组 讲义' }))
  const parent = screen.getByRole('combobox', { name: '上级分组' })
  expect(parent).toHaveValue('')
  expect(within(parent).queryByRole('option', { name: '讲义 / 例题' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '解散分组' }))
  expect(screen.queryByRole('button', { name: '讲义' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: '例题' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '水' })).toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: '移动 水 到分组' })).toHaveValue('examples')
})

it('retains a failed group draft and keeps the named save action retryable', () => {
  const onCommand = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
  render(<SceneTree scene={initial.document} onSelect={() => {}} onCommand={onCommand} />)
  fireEvent.click(screen.getByRole('button', { name: '新建分组' }))
  fireEvent.change(screen.getByRole('textbox', { name: '分组名称' }), { target: { value: '课堂展示' } })
  fireEvent.click(screen.getByRole('button', { name: '保存分组' }))
  expect(screen.getByRole('alert')).toHaveTextContent('操作未保存')
  expect(screen.getByRole('textbox', { name: '分组名称' })).toHaveValue('课堂展示')
  fireEvent.click(screen.getByRole('button', { name: '保存分组' }))
  expect(onCommand.mock.calls[0]).toEqual(onCommand.mock.calls[1])
  expect(screen.queryByRole('textbox', { name: '分组名称' })).not.toBeInTheDocument()
})
