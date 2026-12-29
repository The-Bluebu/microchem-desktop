import type { ReactNode } from 'react'

export type AssistantMessageRole = 'user' | 'assistant' | 'tool'

function mathText(value: string) {
  const subscript = '₀₁₂₃₄₅₆₇₈₉'
  const superscript: Record<string, string> = { '0':'⁰', '1':'¹', '2':'²', '3':'³', '4':'⁴', '5':'⁵', '6':'⁶', '7':'⁷', '8':'⁸', '9':'⁹', '+':'⁺', '-':'⁻', '−':'⁻', '=':'⁼', '(':'⁽', ')':'⁾' }
  return value
    .replace(/\\(?:ce|mathrm|text)\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g, '$1')
    .replace(/\\(?:rightarrow|to)\b/g, '→')
    .replace(/\\(?:leftrightarrow|rightleftharpoons)\b/g, '⇌')
    .replace(/\\times\b/g, '×')
    .replace(/\\Delta\b/g, 'Δ')
    .replace(/\^\{([^{}]+)\}|\^([+\-−=()0-9]+)/g, (_match, grouped: string | undefined, plain: string | undefined) =>
      [...(grouped ?? plain ?? '')].map(char => superscript[char] ?? char).join(''))
    .replace(/_\{([^{}]+)\}|_([A-Za-z0-9]+)/g, (_match, grouped: string | undefined, plain: string | undefined) =>
      [...(grouped ?? plain ?? '')].map(char => /\d/.test(char) ? subscript[Number(char)] : char).join(''))
}
function inlineMarkdown(value: string): ReactNode[] {
  const tokens = /(\*\*[^*]+\*\*|__[^_]+__|`[^`\n]+`|\$[^$\n]+\$|\\\([^\n]*?\\\))/g
  const result: ReactNode[] = []
  let cursor = 0
  for (const match of value.matchAll(tokens)) {
    const token = match[0]
    const start = match.index ?? 0
    if (start > cursor) result.push(value.slice(cursor, start))
    if ((token.startsWith('**') && token.endsWith('**')) || (token.startsWith('__') && token.endsWith('__'))) {
      result.push(<strong key={`${start}-strong`}>{inlineMarkdown(token.slice(2, -2))}</strong>)
    } else if (token.startsWith('`')) {
      result.push(<code key={`${start}-code`}>{token.slice(1, -1)}</code>)
    } else {
      const contents = token.startsWith('$') ? token.slice(1, -1) : token.slice(2, -2)
      result.push(<span className="mc-chat-math" key={`${start}-math`} aria-label={`化学式或表达式 ${mathText(contents)}`}>{mathText(contents)}</span>)
    }
    cursor = start + token.length
  }
  if (cursor < value.length) result.push(value.slice(cursor))
  return result
}

function blocks(markdown: string) {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const output: ReactNode[] = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index] ?? ''
    if (!line.trim()) { index++; continue }
    if (/^```/.test(line)) {
      const language = line.slice(3).trim()
      const start = index++
      const content: string[] = []
      while (index < lines.length && !/^```/.test(lines[index] ?? '')) content.push(lines[index++] ?? '')
      if (index < lines.length) index++
      output.push(<pre key={`code-${start}`} data-language={language || undefined}><code>{content.join('\n')}</code></pre>)
      continue
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line)
    if (heading) {
      const level = heading[1]!.length
      const children = inlineMarkdown(heading[2]!)
      output.push(level === 1 ? <h3 key={`heading-${index}`}>{children}</h3> : level === 2 ? <h4 key={`heading-${index}`}>{children}</h4> : <h5 key={`heading-${index}`}>{children}</h5>)
      index++
      continue
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const start = index
      const items: ReactNode[] = []
      while (index < lines.length) {
        if (!lines[index]?.trim()) {
          let next = index + 1
          while (next < lines.length && !lines[next]?.trim()) next++
          if (/^\s*[-*]\s+/.test(lines[next] ?? '')) { index = next; continue }
          break
        }
        if (!/^\s*[-*]\s+/.test(lines[index] ?? '')) break
        items.push(<li key={`item-${index}`}>{inlineMarkdown((lines[index] ?? '').replace(/^\s*[-*]\s+/, ''))}</li>)
        index++
      }
      output.push(<ul key={`list-${start}`}>{items}</ul>)
      continue
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const start = index
      const items: ReactNode[] = []
      while (index < lines.length) {
        if (!lines[index]?.trim()) {
          let next = index + 1
          while (next < lines.length && !lines[next]?.trim()) next++
          if (/^\s*\d+[.)]\s+/.test(lines[next] ?? '')) { index = next; continue }
          break
        }
        if (!/^\s*\d+[.)]\s+/.test(lines[index] ?? '')) break
        items.push(<li key={`item-${index}`}>{inlineMarkdown((lines[index] ?? '').replace(/^\s*\d+[.)]\s+/, ''))}</li>)
        index++
      }
      output.push(<ol key={`list-${start}`}>{items}</ol>)
      continue
    }
    output.push(<p key={`paragraph-${index}`}>{inlineMarkdown(line)}</p>)
    index++
  }
  return output
}

export function AssistantMessage({ role, children, label }: { role: AssistantMessageRole; children: string; label?: string }) {
  const title = label ?? (role === 'user' ? '你' : role === 'tool' ? '执行状态' : '教学助手')
  return <article className={`mc-chat-message mc-chat-message-${role}`} aria-label={`${title}消息`}>
    <span className="mc-chat-message-label">{title}</span>
    <div className="mc-chat-message-body">{role === 'user' ? <p>{children}</p> : blocks(children)}</div>
  </article>
}
