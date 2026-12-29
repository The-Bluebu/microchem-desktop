import { createStandardEnthalpyRecord } from './standardEnthalpyReference'

type Entry = readonly [id: string, title: string, equation: string, limitation: string]
const formation: readonly Entry[] = [
  ['barium-oxide', '氧化钡的标准态生成', '2 Ba(s) + O₂(g) → 2 BaO(s)',
    '产物取 BaO(s)。与 BaSO₄(s) 的定义式使用同一钡参照，可比较两种不同组成的每摩尔产物焓值。'],
  ['calcium-oxide', '氧化钙的标准态生成', '2 Ca(s) + O₂(g) → 2 CaO(s)',
    '参照态元素为 Ca(s) 和 O₂(g)。石灰石制氧化钙有另一条以 CaCO₃ 为起点的净式。'],
  ['cobalt-ii-oxide', '氧化钴(Ⅱ)的标准态生成', '2 Co(s) + O₂(g) → 2 CoO(s)',
    '产物按表列 CoO(s) 的式量计。用 Co₃O₄(s) 比较时可先换算到相同钴原子数。'],
  ['cobalt-ii-iii-oxide', '四氧化三钴的标准态生成', '3 Co(s) + 2 O₂(g) → Co₃O₄(s)',
    '表列 Co₃O₄(s) 每个式量含三个钴。若按每摩尔钴比较，生成焓须再除以 3。'],
  ['cementite', '渗碳体的标准态生成', '3 Fe(s) + C(s) → Fe₃C(s)',
    '碳参照取石墨。表列 Fe₃C(s) 的生成焓为正。钢中的相分数及稳定性需要进一步的相图与自由能信息。'],
  ['iron-ii-oxide', '氧化亚铁的标准态生成', '2 Fe(s) + O₂(g) → 2 FeO(s)',
    '沿用 G1 的 FeO(s) 化学计量标签。真实维氏体可偏离理想铁氧比，涉及缺陷时须另用对应的组成数据。'],
  ['boric-acid', '固体硼酸的标准态生成', '2 B(s) + 3 H₂(g) + 3 O₂(g) → 2 H₃BO₃(s)',
    '使用固体 H₃BO₃ 标准生成焓。溶液里的酸碱平衡与硼酸根分布有各自的平衡式。'],
  ['potassium-chloride', '氯化钾的标准态生成', '2 K(s) + Cl₂(g) → 2 KCl(s)',
    '产物是固态氯化钾。溶解和水合离子是另一组状态和净式。'],
  ['lithium-fluoride', '氟化锂的标准态生成', '2 Li(s) + F₂(g) → 2 LiF(s)',
    '产物以固体 LiF 的式量计。此条标准生成焓同时包含标准态元素转为晶体的总焓差。'],
  ['manganese-dioxide', '二氧化锰的标准态生成', 'Mn(s) + O₂(g) → MnO₂(s)',
    'G1 行列出 MnO₂(s) 且未细分晶型。电极放电式应另行标明价态、质子或水及电荷收支。'],
  ['tin-ii-oxide', '氧化亚锡的标准态生成', '2 Sn(s) + O₂(g) → 2 SnO(s)',
    '锡用 G1 固体零参照。产物为 SnO(s)，与 SnO₂(s) 的终态及耗氧量不同。'],
  ['titanium-dioxide', '二氧化钛的标准态生成', 'Ti(s) + O₂(g) → TiO₂(s)',
    'G1 以 TiO₂(s) 记载，未给具体晶型。用此数值比较金红石和锐钛矿会缺少对应的相别证据。'],
  ['tungsten-trioxide', '三氧化钨的标准态生成', '2 W(s) + 3 O₂(g) → 2 WO₃(s)',
    '指定表列 WO₃(s) 的计量终态。缺氧氧化物、氧化层厚度和晶型转变需要额外资料。'],
  ['zinc-chloride', '氯化锌的标准态生成', 'Zn(s) + Cl₂(g) → ZnCl₂(s)',
    '产物取 G1 的固体 ZnCl₂。溶液中的游离离子、氯配合物和水合物需另计。'],
  ['zinc-sulfide', '硫化锌的标准态生成', '8 Zn(s) + S₈(s) → 8 ZnS(s)',
    '硫用斜方硫 S₈ 的零参考值，G1 的 ZnS(s) 行未注明晶型。整数净式相对每摩尔产物定义式放大八倍。'],
  ['zinc-sulfate', '无水硫酸锌的标准态生成', '8 Zn(s) + S₈(s) + 16 O₂(g) → 8 ZnSO₄(s)',
    '终态为无水固体 ZnSO₄。水相中的 ZnSO₄ 离子对和特定水合物取各自的数值。'],
]

const hess: readonly Entry[] = [
  ['magnetite-oxygen-uptake', '四氧化三铁向氧化铁(Ⅲ)转化的标准焓差',
    '4 Fe₃O₄(s) + O₂(g) → 6 Fe₂O₃(s)',
    '同一铁原子数下比较两种表列固相。氧化层的相组成、扩散和速率需要另行确定。'],
  ['cobalt-oxide-oxygen-uptake', '氧化钴(Ⅱ)向四氧化三钴转化的标准焓差',
    '6 CoO(s) + O₂(g) → 2 Co₃O₄(s)',
    '两端各含 6 mol 钴原子每摩尔反应。表列相之间的状态焓差可与两条钴氧化物的定义式交叉核对。'],
  ['calcium-sulfite-hydrate-oxygen-uptake', '指定一水合亚硫酸钙与石膏的标准焓差',
    '2 CaSO₃·H₂O(s) + O₂(g) + 2 H₂O(l) → 2 CaSO₄·2H₂O(s)',
    '反应物为表列一水合亚硫酸钙、氧气和液态水，终态为二水合硫酸钙。半水合相或水相离子参与时应更换状态数据。'],
]

export const reviewedThermochemicalExtension = [
  ...formation.map(([id, title, equation, limitation]) => createStandardEnthalpyRecord({
    id: id + '-from-elements', title, equation, limitation, kind: 'formation',
  })),
  ...hess.map(([id, title, equation, limitation]) => createStandardEnthalpyRecord({
    id: id + '-hess', title, equation, limitation, kind: 'hess',
  })),
]
