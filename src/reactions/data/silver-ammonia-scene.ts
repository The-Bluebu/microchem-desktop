import { parseEquation } from '../core'
import { defaults } from '../simulation/model'
import { silverAmmonia } from '../simulation/silver-ammonia/silverAmmoniaModel'
import type { Flagship } from './flagships'

const parsed = parseEquation('AgCl(s) + 2 NH₃(aq) ⇌ [Ag(NH₃)₂]⁺(aq) + Cl⁻(aq)')
const identify = (term: typeof parsed.reactants[number], speciesId: string, nameZh: string) => ({ ...term, speciesId, nameZh })

export const silverAmmoniaScene: Flagship = {
  kind: 'silver-ammonia-complexation',
  reaction: {
    id: 'rx-reviewed-silver-chloride-ammonia-complexation',
    revision: 1,
    titleZh: '氯化银在氨水中的络合溶解',
    reactants: [
      identify(parsed.reactants[0]!, 'silver-chloride', '氯化银'),
      identify(parsed.reactants[1]!, 'ammonia', '氨'),
    ],
    products: [
      identify(parsed.products[0]!, 'diamminesilver-i', '二氨合银(Ⅰ)离子'),
      identify(parsed.products[1]!, 'chloride', '氯离子'),
    ],
    reversible: true,
    modelKind: 'equilibrium',
    scope: 'advanced_reference',
    topics: ['precipitation', 'aqueous-equilibrium', 'complex-ion'],
    phenomenon: '氯化银难溶于水，但在较浓的氨水中因生成二氨合银(Ⅰ)配离子而明显溶解；氨被酸中和后络合物解离，氯化银重新沉淀。',
    conditions: ['25 °C、10 mL 固定虚拟体积，pH 由未建模的缓冲体系固定在 10.0。Ksp(AgCl) = 1.6×10⁻¹⁰，Kf([Ag(NH₃)₂]⁺) = 1.7×10⁷，Ka(NH₄⁺) = 10⁻⁹·²⁵。'],
    limitations: [
      'pH 是外部给定值，缓冲对的酸碱反应、NH₃ 挥发与电荷平衡未建模；电荷由缓冲体系承担，只核算 Ag、Cl、N 三种元素的物料守恒。',
      '只考虑 AgCl 固相、游离 Ag⁺ 与二氨合银(Ⅰ) 1:2 络合物；Ag(NH₃)⁺、AgCl₂⁻、银的羟合物与多核物种未纳入。',
      'AgCl 按指定固相记账，未区分晶型、粒度与表面吸附；氨活度用浓度代替，未做活度系数修正。',
      '播放轴是终点守恒插值，不代表真实溶解速率或成核、传质过程。',
    ],
    sources: [
      ...silverAmmonia.sources,
      {
        id: 'openstax-chemistry-2e-15-2-silver-chloride-ammonia-example',
        title: 'OpenStax Chemistry 2e · 15.2 Lewis Acids and Bases',
        url: 'https://openstax.org/books/chemistry-2e/pages/15-2-lewis-acids-and-bases#fs-idm70908128',
        locator: '15.2 · Dissolution by Complex Ion Formation · AgCl(s) + 2 NH₃ ⇌ [Ag(NH₃)₂]⁺ + Cl⁻ 示例',
        kind: 'textbook',
      },
    ],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  },
  teaching: '固定 4 µmol 氯化银，逐级加入总氨：少量氨时几乎不溶解，氨量增大后络合溶解显著上升，100 µmol 总氨时固相刚好耗尽。本场景把 pH 固定在 10.0；账目同时给出游离 NH₃ 占总氨的比例，可据此理解为什么酸化（降低该比例）会让氯化银重新析出。',
  misconception: '不是氨“直接和氯化银反应生成沉淀”，而是 NH₃ 与溶解出来的微量 Ag⁺ 配位，持续拉低游离 Ag⁺，使 AgCl 不断溶解；Ksp 本身没有改变。',
  template: '氯化银氨络合溶解',
  defaultParameters: { ...defaults, first: 4, second: 100 },
  quantityUnit: 'µmol',
  amountLabels: ['AgCl 初始固相（µmol）', '总氨加入量（µmol）'],
  amountMax: [4, 200],
}