import type { EvidenceRef } from '../core'

export const dimerEquation = '2 NO₂(g) ⇌ N₂O₄(g)'
export const dimerSource = {
  id: 'openstax-13-1-nitrogen-dimer', title: 'OpenStax Chemistry 2e §13.1',
  url: 'https://openstax.org/books/chemistry-2e/pages/13-1-chemical-equilibria',
  locator: 'Chemical Equilibria 中的气相 N₂O₄ ⇌ 2 NO₂ 与动态平衡图。模型以二聚方向书写',
  kind: 'textbook',
} as const satisfies EvidenceRef

export const dimerThermochemistry = {
  monomer: { formula: 'NO₂', enthalpyKJ: 33.10, entropyJ: 240.04, source: {
    id: 'nist-no2-gas-thermochemistry', title: 'NIST Chemistry WebBook · Nitrogen dioxide',
    url: 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C10102440&Mask=1',
    locator: 'Gas phase thermochemistry data · Chase 1998 的标准气相生成焓与 1 bar 标准熵',
    kind: 'data',
  } },
  dimer: { formula: 'N₂O₄', enthalpyKJ: 9.08, entropyJ: 304.38, source: {
    id: 'nist-n2o4-gas-thermochemistry', title: 'NIST Chemistry WebBook · Dinitrogen tetroxide',
    url: 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C10544726&Mask=1',
    locator: 'Gas phase thermochemistry data · Chase 1998 的标准气相生成焓与 1 bar 标准熵',
    kind: 'data',
  } },
} as const satisfies Record<string, { formula: string; enthalpyKJ: number; entropyJ: number; source: EvidenceRef }>

export const dimerBoundary = '封闭、单一理想气相。选定温区内把标准反应焓和反应熵近似为常数，分压用 1 bar 归一化。变化曲线展示计量插值，横轴没有实际时间单位。棕色视图仅按 NO₂ 浓度做定性示意，省略真实光程、相变和其他反应。'
