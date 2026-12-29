import type { ReactionRecord } from '../core'
import { equationText } from './equationText'

export function matchesReactionQuery(record: ReactionRecord, query: string) {
  const normalized = (input: string) => input.normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/[−–]/g, '-')
  const needle = normalized(query)
  if (!needle) return true
  const material = [...record.reactants, ...record.products].flatMap(({ formula, displayFormula, nameZh }) =>
    [formula, displayFormula || '', nameZh || ''])
  return [record.titleZh, equationText(record), ...(record.aliases || []), ...(record.topics || []), ...material]
    .some((part) => normalized(part).includes(needle))
}
