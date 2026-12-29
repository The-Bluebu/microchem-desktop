import { expect, it } from 'vitest'
import { reactionReviewText } from './reviewText'

it('reports evidence and teacher review independently for drafts, approved sources, and disputes', () => {
  expect(reactionReviewText()).toBe('待科学来源复核 · 待教师审核')
  expect(reactionReviewText({ evidence: 'source-reviewed', teacher: 'unreviewed' })).toBe('已复核所列来源 · 待教师审核')
  expect(reactionReviewText({ evidence: 'source-reviewed', teacher: 'approved' })).toBe('已复核所列来源 · 已通过教师审核')
  expect(reactionReviewText({ evidence: 'disputed', teacher: 'changes-requested' })).toBe('来源有争议 · 待修改后复核')
})
