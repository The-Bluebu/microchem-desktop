import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { calciteMassScene } from '../data/calcite-mass'
import { createSimulationSampler, defaults } from '../simulation/model'
import { CalciteMassLedger } from './CalciteMassLedger'

describe('方解石质量账可访问读数', () => {
  it('明确区分减少的固体留样和守恒的两相总质量', () => {
    const sample = createSimulationSampler(calciteMassScene, defaults)
    const { rerender } = render(<CalciteMassLedger state={sample(0)} />)
    const ledger = screen.getByLabelText('方解石模型质量账')
    expect(ledger.querySelectorAll('dd')[1]).toHaveTextContent('100.086 g')
    expect(ledger.querySelectorAll('dd')[2]).toHaveTextContent('0.000 g')
    rerender(<CalciteMassLedger state={sample(.5)} />)
    expect(screen.getByText('读数保留三位小数，合计按舍入前的质量计算。')).toBeVisible()
    expect(ledger.querySelectorAll('dd')[3]).toHaveTextContent('100.086 g')
    rerender(<CalciteMassLedger state={sample(1)} />)
    expect(Array.from(ledger.querySelectorAll('dd'), (row) => row.textContent))
      .toEqual(['100.086 g', '56.077 g', '44.009 g', '100.086 g', '0.000 g'])
    const summary = screen.getByText('两相原子账与质量依据')
    summary.closest('details')!.open = true
    const row = within(screen.getByRole('table', { name: '方解石模型原子账' }))
      .getByRole('row', { name: /^O / })
    expect(within(row).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['3.000', '1.000', '2.000', '0.000'])
  })
})
