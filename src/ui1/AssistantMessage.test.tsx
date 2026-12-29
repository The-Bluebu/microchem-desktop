import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AssistantMessage } from './AssistantMessage'

describe('AssistantMessage', () => {
  it('renders teacher-facing Markdown structure and bold emphasis', () => {
    render(<AssistantMessage role="assistant">{'## 分子构型\n\n**氨分子**具有三角锥形结构。\n- 有三条 N—H 键\n- 有一对孤电子对'}</AssistantMessage>)
    expect(screen.getByRole('heading', { name: '分子构型' })).toBeInTheDocument()
    expect(screen.getByText('氨分子').tagName).toBe('STRONG')
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('formats common chemical formula and charge notation from inline math safely', () => {
    render(<AssistantMessage role="assistant">{'$\\ce{NH_3}$、$\\ce{Fe^{3+}}$ 与 $SO_4^{2-}$ 参与比较。'}</AssistantMessage>)
    expect(screen.getByText('NH₃')).toBeInTheDocument()
    expect(screen.getByText('Fe³⁺')).toBeInTheDocument()
    expect(screen.getByText('SO₄²⁻')).toBeInTheDocument()
    expect(screen.getByLabelText('化学式或表达式 NH₃')).toBeInTheDocument()
  })

  it('keeps numbered steps in one ordered list when the model inserts blank lines', () => {
    const { container } = render(<AssistantMessage role="assistant">{'1. 第一项\n\n1. 第二项\n\n1. 第三项'}</AssistantMessage>)
    expect(container.querySelectorAll('ol')).toHaveLength(1)
    expect(container.querySelectorAll('ol > li')).toHaveLength(3)
  })

  it('keeps long unbroken strings inside the message body as text', () => {
    const longText = 'C'.repeat(300)
    render(<AssistantMessage role="assistant">{longText}</AssistantMessage>)
    expect(screen.getByText(longText)).toBeInTheDocument()
    expect(screen.getByText(longText).tagName).toBe('P')
  })
})
