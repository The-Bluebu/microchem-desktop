import { parseEquation } from '../core'
import { defaults } from '../simulation/model'
import { magnesiumHydroxideAmmonium } from '../simulation/magnesium-hydroxide-ammonium/magnesiumHydroxideAmmoniumModel'
import type { Flagship } from './flagships'

const parsed = parseEquation('Mg(OH)₂(s) + 2 NH₄⁺(aq) ⇌ Mg²⁺(aq) + 2 NH₃(aq) + 2 H₂O(l)')
const identify = (term: typeof parsed.reactants[number], speciesId: string, nameZh: string) => ({ ...term, speciesId, nameZh })

export const magnesiumHydroxideAmmoniumScene: Flagship = {
  kind: 'magnesium-hydroxide-ammonium',
  reaction: {
    id: 'rx-reviewed-magnesium-hydroxide-ammonium-dissolution',
    revision: 1,
    titleZh: '氢氧化镁在氯化铵溶液中的溶解',
    reactants: [
      identify(parsed.reactants[0]!, 'magnesium-hydroxide', '氢氧化镁(Ⅱ)'),
      identify(parsed.reactants[1]!, 'ammonium', '铵根'),
    ],
    products: [
      identify(parsed.products[0]!, 'magnesium-ion', '镁离子'),
      identify(parsed.products[1]!, 'ammonia', '氨'),
      identify(parsed.products[2]!, 'water', '水'),
    ],
    reversible: true,
    modelKind: 'equilibrium',
    scope: 'classroom_core',
    topics: ['precipitation', 'aqueous-equilibrium', 'ion-reactions'],
    phenomenon: '氢氧化镁在纯水中只微溶并保持碱性；加入氯化铵后铵根消耗氢氧根，固相继续溶解，溶液 pH 明显下降。',
    conditions: ['25 °C、10 mL 固定虚拟体积；Mg(OH)₂ Ksp = 8.9×10⁻¹²（附录 J），NH₃ Kb = 1.8×10⁻⁵（附录 I）；氯化铵按完全电离处理。'],
    limitations: [
      '活度按浓度近似，未引入活度系数、温度修正与离子强度效应。',
      '只考虑 Mg²⁺、NH₄⁺、NH₃、Cl⁻、H⁺、OH⁻ 六种物种；镁的羟合物、碳酸盐与硫酸盐络合未建模。',
      'pH 由电荷平衡求出，氯离子作为唯一旁观阴离子；若改用其他铵盐，阴离子的酸碱行为需另行处理。',
      '播放轴按守恒插值推进，不代表真实溶解速率或成核/传质过程。',
    ],
    sources: [...magnesiumHydroxideAmmonium.sources],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  },
  teaching: '固定 4 µmol 氢氧化镁，逐步加入氯化铵：观察固相是否耗尽、pH 如何从约 10.4 降到约 7.9，并用 NH₃／NH₄⁺ 比例解释缓冲作用。',
  misconception: '“氢氧化镁溶于铵盐”不是铵根直接与固相反应，而是铵根消耗了氢氧化镁溶解产生的氢氧根，使溶解平衡持续右移。',
  template: '氢氧化镁与铵盐溶解',
  defaultParameters: { ...defaults, first: 4, second: 0 },
  quantityUnit: 'µmol',
  amountLabels: ['Mg(OH)₂ 初始固相（µmol）', 'NH₄Cl 总量（µmol）'],
  amountMax: [4, 200],
}