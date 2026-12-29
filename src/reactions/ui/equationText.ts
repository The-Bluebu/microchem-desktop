import type { ReactionRecord, Term } from '../core'

export function termText(term: Term) {
  return (term.coefficient === 1 ? '' : term.coefficient + ' ') + (term.displayFormula || term.formula) + (term.phase ? '(' + term.phase + ')' : '')
}

export function equationText(reaction: ReactionRecord) {
  const serialize = (term: Term) => termText(reaction.id.startsWith('rx-net-') ? { ...term, displayFormula: term.formula } : term)
  return reaction.reactants.map(serialize).join(' + ') + (reaction.reversible ? ' ⇌ ' : ' → ') + reaction.products.map(serialize).join(' + ')
}
