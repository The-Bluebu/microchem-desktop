import { parseFormula, termKey, validateReaction, type ReactionRecord, type Term } from '../core'

export const networkTopics = {
  Fe: '铁',
  N: '氮',
  S: '硫',
  Cl: '氯',
  C: '碳',
} as const

export type NetworkElement = keyof typeof networkTopics

export interface ReactionLink {
  record: ReactionRecord
  playable: boolean
  from: readonly Term[]
  to: readonly Term[]
}

export interface TransferStep {
  link: ReactionLink
  from: Term
  to: Term
  reversed: boolean
}

const routeLimit = 3
const stepLimit = 5
const stateLimit = 2_500

function elementSpecies(reaction: ReactionRecord, element: NetworkElement) {
  const balance = new Map<string, { term: Term; net: number }>()
  const elementKey = new RegExp('^\\d*' + element + '$', 'u')
  for (const [side, sign] of [[reaction.reactants, -1], [reaction.products, 1]] as const) {
    for (const term of side) {
      if (!Object.keys(parseFormula(term.formula).atoms).some((key) => elementKey.test(key))) continue
      const key = termKey(term)
      const current = balance.get(key)
      balance.set(key, { term: current?.term ?? term, net: (current?.net ?? 0) + sign * term.coefficient })
    }
  }
  const from: Term[] = []
  const to: Term[] = []
  for (const { term, net } of balance.values()) {
    if (net === 0) continue
    const linkedTerm = { ...term, coefficient: Math.abs(net) }
    const side = net < 0 ? from : to
    side.push(linkedTerm)
  }
  return { from, to }
}

export function buildReactionLinks(
  records: readonly ReactionRecord[],
  element: NetworkElement,
  playableIds: ReadonlySet<string>,
): ReactionLink[] {
  return records.flatMap((record) => {
    if (
      record.reviewState?.evidence !== 'source-reviewed'
      || record.reviewState.teacher === 'changes-requested'
      || !record.sources?.some((source) => source.url?.startsWith('https://') && source.locator?.trim())
      || !record.conditions?.some((condition) => condition.trim())
      || !validateReaction(record).valid
    ) return []
    const { from, to } = elementSpecies(record, element)
    return from.length && to.length ? [{ record, from, to, playable: playableIds.has(record.id) }] : []
  })
}

export function speciesInLinks(links: readonly ReactionLink[]) {
  const species = new Map<string, Term>()
  for (const { from, to } of links) {
    for (const term of [...from, ...to]) {
      const key = termKey(term)
      if (!species.get(key)?.nameZh) species.set(key, term)
    }
  }
  return species
}

function adjacentSteps(links: readonly ReactionLink[]) {
  const adjacency = new Map<string, TransferStep[]>()
  for (const link of links) {
    const direction = link.record.reversible ? [false, true] : [false]
    for (const reversed of direction) {
      const [origins, destinations] = reversed ? [link.to, link.from] : [link.from, link.to]
      for (const from of origins) {
        const key = termKey(from)
        const steps = adjacency.get(key) || []
        for (const to of destinations) steps.push({ link, from, to, reversed })
        adjacency.set(key, steps)
      }
    }
  }
  return adjacency
}

export function findTransferRoutes(links: readonly ReactionLink[], start: string, target: string) {
  const routes: TransferStep[][] = []
  if (!start || !target || start === target) return { routes, searchLimited: false }
  const adjacency = adjacentSteps(links)
  const pending: { node: string; visited: readonly string[]; steps: TransferStep[] }[] = [
    { node: start, visited: [start], steps: [] },
  ]
  let next = 0
  let searchLimited = false
  while (next < pending.length && routes.length < routeLimit) {
    const { node, visited, steps } = pending[next++]!
    for (const step of adjacency.get(node) || []) {
      const destination = termKey(step.to)
      if (visited.includes(destination) || steps.some(({ link }) => link.record.id === step.link.record.id)) continue
      if (destination === target) {
        routes.push([...steps, step])
        if (routes.length === routeLimit) break
      } else if (steps.length + 1 < stepLimit && pending.length < stateLimit) {
        pending.push({ node: destination, visited: [...visited, destination], steps: [...steps, step] })
      } else {
        searchLimited = true
      }
    }
  }
  return { routes, searchLimited: searchLimited || routes.length === routeLimit }
}
