import { parseEquation } from '../core'
import { defaults } from '../simulation/model'
import { manganeseSulfide } from '../simulation/manganese-sulfide/manganeseSulfideModel'
import type { Flagship } from './flagships'

const parsed = parseEquation('MnS(s) ⇌ Mn²⁺(aq) + S²⁻(aq)')
const identify = (term: typeof parsed.reactants[number], speciesId: string, nameZh: string) => ({ ...term, speciesId, nameZh })

export const manganeseSulfideScene: Flagship = {
  kind: 'manganese-sulfide-phase',
  reaction: {
    id: 'rx-reviewed-manganese-ii-sulfide-dissolution',
    revision: 1,
    titleZh: '硫化锰(Ⅱ)溶解与酸度',
    reactants: parsed.reactants.map((term) => identify(term, 'manganese-ii-sulfide', '硫化锰(Ⅱ)')),
    products: [
      identify(parsed.products[0]!, 'manganese-ii-ion', '锰(Ⅱ)离子'),
      identify(parsed.products[1]!, 'sulfide', '硫离子'),
    ],
    reversible: true,
    modelKind: 'equilibrium',
    scope: 'advanced_reference',
    topics: ['precipitation', 'aqueous-equilibrium', 'ion-reactions'],
    phenomenon: '硫化锰在酸性溶液中溶解、在中性或碱性条件下保持沉淀，溶解度由 pH 通过硫化物形态控制。',
    conditions: ['25 °C、10 mL 固定虚拟体积，pH 由未建模的缓冲体系固定。表列 Ksp = 2.3×10⁻¹³，H₂S／HS⁻ 常数取自 PHREEQC。'],
    limitations: [
      'pH 是外部给定值，缓冲对的酸碱反应与旁观离子未建模；电荷余量由缓冲体系承担。',
      '只考虑纯 MnS 固相与游离 Mn²⁺；实际 MnS 有晶型差异，锰的羟合、硫化物氧化与配体竞争另计。',
      '总溶解硫按一份固相给出一份硫记账，自由 S²⁻ 由 H₂S 的两级电离分数折算。播放轴是守恒插值，不代表溶解速率。',
    ],
    sources: [...manganeseSulfide.sources],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  },
  teaching: '固定固相量，改变 pH：酸性条件下固相全部溶解，中性偏碱时只有少量溶解并保留固相。观察自由 S²⁻ 分数如何随 pH 变化。',
  misconception: '沉淀溶解不等于“酸把硫离子直接反应掉”这么简单；pH 改变的是 S²⁻ 在总硫中的比例，Qₛₚ 仍须等于 Kₛₚ。',
  template: '硫化锰溶解与酸度',
  defaultParameters: { ...defaults, first: 4, second: 7 },
  quantityUnit: 'µmol',
  amountLabels: ['MnS 初始固相（µmol）', 'pH（固定缓冲）'],
  amountMax: [4, 14],
}