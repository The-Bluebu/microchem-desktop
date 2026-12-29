import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { downloadBlob } from '../../../export/exportUtils'
import type { SceneExperimentClip } from '../../../scene/core'
import OrganicPathwaysWorkbench from './OrganicPathwaysWorkbench'
import { drawPathway } from './organicPathwayDrawing'

vi.mock('../../../export/exportUtils', () => ({ downloadBlob: vi.fn() }))
vi.mock('./organicPathwayDrawing', () => ({ drawPathway: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('seeks both drawings from a common slider and tracks the same hydrogen into a different neighborhood', () => {
  render(<OrganicPathwaysWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: 'H31' }))
  const slider = screen.getByRole('slider', { name: '两条支路对照进度' })
  fireEvent.change(slider, { target: { value: '500' } })
  expect(slider).toHaveAttribute('aria-valuetext', '50%')
  expect(drawPathway).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), 'elimination', 'H31', .5)
  expect(drawPathway).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), 'substitution', 'H31', .5)
  fireEvent.click(screen.getByRole('button', { name: /^末态$/ }))
  const elimination = within(screen.getByRole('article', { name: '消去 · E2' }))
  expect(elimination.getByText(/生成物 · 丁-2-烯/)).toBeVisible()
  expect(elimination.getByText('C3（1）', { exact: true })).toBeVisible()
  expect(elimination.getByText('O（1）', { exact: true })).toBeVisible()
  const doubled = within(elimination.getByRole('rowheader', { name: 'C2—C3' }).closest('tr')!)
  expect(doubled.getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['1', '2'])
  fireEvent.click(screen.getByRole('button', { name: '导出原子映射 CSV' }))
  expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'microchem-organic-pathway-atom-mapping.csv')
})

it('reopens the same linked model state and saves a new paused point', () => {
  const checkpoint: SceneExperimentClip = {
    id: 'organic-checkpoint', title: '追踪氧原子', modelId: 'organicPathways', modelRevision: 1, progress: .65,
    parameters: { selectedAtom: 'O', prediction: 'elimination', revealed: true },
  }
  const save = vi.fn()
  render(<OrganicPathwaysWorkbench checkpoint={checkpoint} onSave={save} />)
  expect(screen.getByRole('button', { name: /^O$/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: '收起解释' })).toBeVisible()
  expect(screen.getByRole('combobox')).toHaveValue('elimination')
  expect(screen.getByRole('slider')).toHaveValue('650')
  fireEvent.click(screen.getByRole('button', { name: /^初态$/ }))
  fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))
  expect(save).toHaveBeenCalledWith(checkpoint.parameters, 0)
})
