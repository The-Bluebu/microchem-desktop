import { ironHydroxideReaction } from '../expansion/iron-hydroxide/ironHydroxideModel'
import { defaults } from '../simulation/model'
import type { Flagship } from './flagships'

export const ironHydroxideScene: Flagship = {
  kind: 'ferrous-hydroxide-oxidation',
  reaction: ironHydroxideReaction,
  teaching: '固定氢氧化亚铁为 4 µmol，先预测 0.5 µmol 与 2 µmol 溶解氧分别会先耗尽哪种物质。播放到终点，比较剩余固相和氧量，再用 4:1 的计量关系解释结果。',
  misconception: '颜色只能辅助观察。计量图中的铁(Ⅲ)固相按教材净式表示，实际固相还取决于酸度、供氧及共存物种。',
  template: '氢氧化亚铁氧化与限量试剂',
  defaultParameters: { ...defaults, first: 4, second: .5 },
  quantityUnit: 'µmol',
  amountLabels: ['Fe(OH)₂ 初始固相（µmol）', 'O₂ 初始溶解量（µmol）'],
  amountMax: [4, 3],
}
