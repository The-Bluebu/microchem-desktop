import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OrganicRouteWorkbench from './OrganicRouteWorkbench'

afterEach(cleanup)

describe('organic route workbench', () => {
  it('checks a proposed stage, previews before committing, and composes a complete route', () => {
    const save = vi.fn()
    render(<OrganicRouteWorkbench onSave={save} />)
    fireEvent.click(screen.getByRole('button', { name: '酯的克莱森缩合' }))
    expect(screen.getByRole('status', { name: '步骤核验' })).toHaveTextContent('不能承接')
    expect(screen.queryByRole('button', { name: '确认并进入下一步' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '烯烃水合' }))
    const table = screen.getByRole('table', { name: '合成路线物料账' })
    const ethanol = within(table).getByRole('row', { name: /^乙醇/ })
    fireEvent.change(screen.getByRole('slider', { name: '步骤计量进度' }), { target: { value: '50' } })
    expect(within(ethanol).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['0', '0', '2'])
    fireEvent.click(screen.getByRole('button', { name: '保存实验到课件' }))
    expect(save).toHaveBeenCalledWith({ route: 'acetoacetate', feed: 4, supplement: 3, stages: 0, selectedNext: true }, .5)
    fireEvent.click(screen.getByRole('button', { name: '查看本步理论终点' }))
    fireEvent.click(screen.getByRole('button', { name: '确认并进入下一步' }))
    expect(within(ethanol).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['0', '4', '4'])
    for (const next of ['醇与羧酸酯化', '酯的克莱森缩合']) {
      fireEvent.click(screen.getByRole('button', { name: next }))
      fireEvent.click(screen.getByRole('button', { name: '查看本步理论终点' }))
      fireEvent.click(screen.getByRole('button', { name: '确认并进入下一步' }))
    }
    expect(screen.getByRole('status', { name: '路线完成' })).toHaveTextContent('乙酰乙酸乙酯 1.5 mmol')
    expect(screen.getByRole('list', { name: '已确认步骤' })).toHaveTextContent('烯烃水合')
  })


  it('restores selection at the exact start of a saved stage', () => {
    render(<OrganicRouteWorkbench checkpoint={{ id: 'organic-start', title: '起点', modelId: 'organicRoute',
      modelRevision: 1, progress: 0, parameters: { route: 'acetoacetate', feed: 4, supplement: 3, stages: 1, selectedNext: true } }} />)
    expect(screen.getByRole('button', { name: '醇与羧酸酯化' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('slider', { name: '步骤计量进度' })).toHaveValue('0')
    expect(screen.getByRole('button', { name: '确认并进入下一步' })).toBeDisabled()
  })

  it('restores a mid-stage save and resets the ledger when switching to a different target', () => {
    render(<OrganicRouteWorkbench checkpoint={{ id: 'organic-test', title: '反向路线', modelId: 'organicRoute',
      modelRevision: 1, progress: .5, parameters: { route: 'dibromoethane', feed: 4, supplement: 2, stages: 2 } }} />)
    expect(screen.getByRole('button', { name: '烯烃溴加成' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('slider', { name: '步骤计量进度' })).toHaveValue('50')
    expect(within(screen.getByRole('list', { name: '步骤来源' })).getByRole('link', { name: 'OpenStax Organic Chemistry' })).toHaveAttribute('href', expect.stringContaining('10-8'))
    const product = screen.getByRole('row', { name: /^1,2-二溴乙烷/ })
    expect(within(product).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['0', '0', '1'])
    fireEvent.change(screen.getByRole('combobox', { name: '合成目标' }), { target: { value: 'acetoacetate' } })
    expect(screen.getByRole('heading', { name: /已确认 0/ })).toBeInTheDocument()
    expect(screen.queryByRole('slider', { name: '步骤计量进度' })).not.toBeInTheDocument()
  })
})
