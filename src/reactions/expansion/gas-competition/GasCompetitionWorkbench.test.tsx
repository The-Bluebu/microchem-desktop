import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { downloadBlob } from '../../../export/exportUtils'
import { chartCsv } from '../../charts/chartData'
import { drawChemistryChart } from '../../charts/chartCanvas'
import type { SceneExperimentClip } from '../../../scene/core'
import GasCompetitionWorkbench from './GasCompetitionWorkbench'
import { defaultGasCompetition } from './gasCompetitionModel'
import { makeCompetitionPlot } from './gasCompetitionPlot'

vi.mock('../../../export/exportUtils', () => ({ downloadBlob: vi.fn() }))
vi.mock('../../charts/chartCanvas', async (original) => ({
  ...await original<typeof import('../../charts/chartCanvas')>(),
  drawChemistryChart: vi.fn(),
}))

afterEach(() => { cleanup(); vi.clearAllMocks() })

it('changes the actual two-channel calculation and redraws the curve when conditions change', () => {
  render(<GasCompetitionWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '定位基准条件' }))
  const slider = screen.getByRole('slider', { name: '竞争平衡扫描样点' })
  expect(slider).toHaveAttribute('aria-valuetext', '初始 H₂ 模型量 4')
  const table = within(screen.getByRole('table', { name: '同输入条件的平衡对照' }))
  const read = (formula: string) => within(table.getByRole('rowheader', { name: formula }).closest('tr')!)
    .getAllByRole('cell').map((cell) => Number(cell.textContent))
  const [methane, methaneOnly] = read('CH₄(g)')
  expect(methane).toBeGreaterThan(0)
  expect(methaneOnly).toBeGreaterThan(methane!)
  fireEvent.change(screen.getByRole('slider', { name: '相对容积' }), { target: { value: '4' } })
  expect(read('CH₄(g)')[0]).toBeLessThan(methane!)
  fireEvent.click(screen.getByRole('button', { name: '扫描相对容积' }))
  fireEvent.click(screen.getByRole('button', { name: '定位基准条件' }))
  expect(slider).toHaveAttribute('aria-valuetext', '相对容积 1')
  expect(screen.getByRole('img')).toBeVisible()
  expect(drawChemistryChart).toHaveBeenCalled()
})

it('exports independently solved samples with scope, provenance, and all verified residuals', () => {
  const { chart, initialIndex } = makeCompetitionPlot('volume', defaultGasCompetition)
  expect(chart.points).toHaveLength(66)
  expect(chart.points[initialIndex]?.x).toBe(1)
  expect(chart.points.at(-1)?.x).toBe(4)
  for (const { diagnostics } of chart.points) {
    for (const residual of diagnostics.slice(6)) expect(Math.abs(residual)).toBeLessThan(1e-8)
  }
  const csv = chartCsv(chart)
  expect(csv.split('\r\n')).toHaveLength(68)
  expect(csv).toContain('ideal-coupled-gas-volume-v1')
  expect(csv).toContain('PDF 第 2 页第 13 题主反应')
  expect(csv).toContain('O 物料余差')
  render(<GasCompetitionWorkbench />)
  fireEvent.click(screen.getByRole('button', { name: '扫描相对容积' }))
  fireEvent.click(screen.getByRole('button', { name: '导出平衡扫描 CSV' }))
  expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'microchem-gas-competition-volume.csv')
})

it('restores the saved scan and model state and resaves the active sample', () => {
  const checkpoint: SceneExperimentClip = {
    id: 'gas-workbench', title: '相对容积对比', modelId: 'gasCompetition', modelRevision: 1, progress: .8,
    parameters: { ...defaultGasCompetition, scan: 'volume', carbon: 1.5, hydrogen: 5, logMonoxideK: -1 },
  }
  const onSave = vi.fn()
  render(<GasCompetitionWorkbench checkpoint={checkpoint} onSave={onSave} />)
  expect(screen.getByRole('button', { name: '扫描相对容积' })).toHaveAttribute('aria-pressed', 'true')
  const scan = screen.getByRole('slider', { name: '竞争平衡扫描样点' })
  expect(scan).toHaveValue('52')
  expect(screen.getByRole('slider', { name: '初始 H₂ 模型量' })).toHaveValue('5')
  fireEvent.click(screen.getByRole('button', { name: '单步' }))
  fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))
  expect(onSave).toHaveBeenCalledWith(checkpoint.parameters, 53 / 65)
})
