import type { ReactionRecord, Term } from '../core'
import { oxidationBoundary, oxidationReactions, oxidationSources } from '../expansion/ethanol-oxidation/ethanolOxidationModel'
import { defaults } from '../simulation/model'
import type { Flagship } from './flagships'

const names: Record<string, Partial<Term>> = {
  ethanol: { nameZh: '乙醇', displayFormula: 'CH₃CH₂OH', structureId: 'mol-lfqscwfljhtthz-uhfffaoysa-n' },
  ethanal: { nameZh: '乙醛', displayFormula: 'CH₃CHO', structureId: 'mol-ikhguxgnuitlkf-uhfffaoysa-n' },
  acid: { speciesId: 'acetic-acid', nameZh: '乙酸', displayFormula: 'CH₃COOH', structureId: 'mol-qtbsbxvteameqo-uhfffaoysa-n' },
  oxygen: { nameZh: '氧化当量', displayFormula: 'O₂' },
  water: { nameZh: '水', structureId: 'h2o' },
}
const identify = (term: Term): Term => ({ ...term, ...names[term.speciesId] })

function record(stage: 0 | 1): ReactionRecord {
  const { reactants, products } = oxidationReactions[stage]
  const titleZh = stage === 0 ? '乙醇氧化到乙醛' : '乙醛氧化到乙酸'
  const source = oxidationSources[stage + 1]!
  return {
    id: stage === 0 ? 'rx-reviewed-ethanol-to-ethanal-equivalents' : 'rx-reviewed-ethanal-to-acetic-acid-equivalents',
    revision: 1, titleZh, reactants: reactants.map(identify), products: products.map(identify),
    reversible: false, modelKind: 'stoichiometry', scope: 'classroom_core', topics: ['organic', 'redox'],
    conditions: ['指定有机产物后，以 O₂ 当量写出配平的净计量关系。教材出处支持官能团转化。'],
    limitations: [oxidationBoundary],
    phenomenon: stage === 0 ? '连接羟基的碳从形式氧化数 −1 变为 +1。' : '羰基碳从形式氧化数 +1 变为 +3。',
    sources: [{ ...source, id: 'openstax-oxidation-step-' + (stage + 1), kind: 'textbook' }],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
}

export const ethanalToAceticAcid = record(1)

export const ethanolOxidationScene: Flagship = {
  kind: 'ethanol-to-ethanal',
  reaction: record(0),
  teaching: '固定 4 µmol 乙醇，先预测 1 µmol 与 3 µmol 的 O₂ 当量各能支持生成多少乙醛。比较终点后，用同一个碳的氧化数变化解释每份乙醛对应的形式电子数。',
  misconception: '本场景预先指定乙醛为产物。真实选择性还取决于氧化剂、催化和反应条件，不能单凭当量判断。',
  template: '乙醇至乙醛的官能团与当量',
  defaultParameters: { ...defaults, first: 4, second: 1 },
  quantityUnit: 'µmol',
  amountLabels: ['乙醇初始量（µmol）', 'O₂ 氧化当量（µmol）'],
}
