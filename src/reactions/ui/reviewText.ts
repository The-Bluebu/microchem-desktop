import type { ReviewState } from '../core'

const teacherLabels: Record<ReviewState['teacher'], string> = {
  unreviewed: '待教师审核',
  approved: '已通过教师审核',
  'changes-requested': '待修改后复核',
}

const sourceLabels: Record<ReviewState['evidence'], string> = {
  unreviewed: '待科学来源复核',
  'source-reviewed': '已复核所列来源',
  disputed: '来源有争议',
}

export function teacherReviewText(review?: ReviewState) {
  return teacherLabels[review?.teacher ?? 'unreviewed']
}

export function reactionReviewText(review?: ReviewState) {
  return [sourceLabels[review?.evidence ?? 'unreviewed'], teacherReviewText(review)].join(' · ')
}
