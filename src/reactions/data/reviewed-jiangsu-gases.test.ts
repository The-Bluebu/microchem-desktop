import { describe, expect, it } from 'vitest'
import evidence from '../../../public/curriculum/exam_evidence.json'
import { parseEquation, reactionSignature, validateReaction } from '../core'
import { referenceReactions } from './library'
import { reviewedJiangsuGases } from './reviewed-jiangsu-gases'

describe('source-reviewed Jiangsu gas-phase equations', () => {
  it('matches the exact certified equation rows and their source locations', () => {
    const targets = [[2025, 17], [2026, 13]] as const
    for (const [index, [year, number]] of targets.entries()) {
      const paper = evidence.papers.find((item) => item.year === year)!
      const question = paper.items.find((item) => item.number === number)!
      const example = question.relatedEquations?.find((item) => item.kind === 'verified-paper-reaction')
      if (!example) throw new Error('Missing verified equation for ' + year + ' question ' + number)
      const original = parseEquation(example.equation)
      const record = reviewedJiangsuGases[index]!
      const terms = (side: Readonly<typeof original.reactants>) => side.map(({ formula, phase, coefficient }) => ({ formula, phase, coefficient }))
      expect(terms(record.reactants)).toEqual(terms(original.reactants))
      expect(terms(record.products)).toEqual(terms(original.products))
      const source = evidence.sources.find((item) => item.id === example.evidence.sourceId)!
      const location = 'pdfPage' in example.evidence
        ? source.url + '#page=' + example.evidence.pdfPage : source.pageUrls?.[example.evidence.imagePage - 1]
      expect(record.sources?.[0]?.url).toBe(location)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(validateReaction(record)).toMatchObject({ valid: true, charge: 0 })
      expect(referenceReactions.filter((entry) => reactionSignature(entry) === reactionSignature(record))).toHaveLength(1)
    }
  })
})
