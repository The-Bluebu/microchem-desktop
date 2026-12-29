export const tabs = {
  library: '反应中心', textbooks: '课本章节', jiangsu: '江苏专题', network: '物质转化', elements: '周期表',
  review: '反应审核',
  charts: '化学图像', thermal: '热化学', experiments: '反应专题实验', drafts: '当前课件', equation: '新建方程式',
} as const
export type ReactionTab=keyof typeof tabs
