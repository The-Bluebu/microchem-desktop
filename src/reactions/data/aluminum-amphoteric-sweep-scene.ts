import { amphotericBoundary, amphotericReference, defaultAmphoteric } from '../expansion/aluminum-amphoteric/amphotericModel'
import { aluminumSweepLimits, aluminumSweepTotalMmol } from '../simulation/aluminumAmphotericSweep'
import { defaults } from '../simulation/model'
import type { Flagship } from './flagships'
import { reviewedMineralAqueous } from './reviewed-mineral-aqueous'

const basic = reviewedMineralAqueous.find(({ id }) => id === 'rx-reviewed-aluminium-hydroxide-basic-dissolution')
const acidic = reviewedMineralAqueous.find(({ id }) => id === 'rx-reviewed-aluminium-hydroxide-acid-dissolution')
if (!basic || !acidic) throw new Error('缺少氢氧化铝两侧溶解的来源复核记录。')

export const aluminumAmphotericSweepScene: Flagship = {
  kind: 'aluminum-amphoteric-sweep',
  reaction: {
    ...basic,
    modelKind: 'stoichiometry',
    titleZh: '氢氧化铝的两性转化',
    aliases: [...(basic.aliases ?? []), basic.titleZh, '氢氧化铝两性', '回析'],
    conditions: ['取 ' + aluminumSweepTotalMmol + ' mmol Al(OH)₃(s) 的虚拟样本，按酸先、碱后的顺序计入虚拟当量。'],
    limitations: [...(basic.limitations ?? []), amphotericBoundary],
    sources: [...(basic.sources ?? []), ...(acidic.sources ?? []),
      { id: 'al-amphoteric-sweep-coupled', ...amphotericReference }],
  },
  teaching: '先预测加酸完全溶解后，需要多少碱才能回到固相。再继续推进，核对固相是否转入碱侧水相。',
  misconception: '酸侧消耗 3 当量，碱侧消耗 1 当量。固相重新出现时以虚拟净当量记账。',
  template: '酸侧溶解、回析与碱侧再溶',
  defaultParameters: { ...defaults, first: defaultAmphoteric.firstEquivalents, second: defaultAmphoteric.oppositeEquivalents },
  amountLabels: ['初段加酸（当量）', '后段加碱（当量）'],
  amountMax: aluminumSweepLimits,
}
