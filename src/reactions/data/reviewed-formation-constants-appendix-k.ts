import { parseEquation, type ReactionRecord, type Term } from '../core'

const appendixK = 'https://openstax.org/books/chemistry-2e/pages/k-formation-constants-for-complex-ions'

type NamedSpecies = readonly [id: string, nameZh: string]

const species: Readonly<Record<string, NamedSpecies>> = {
  'Cd²⁺': ['cadmium-ii-ion', '镉(Ⅱ)离子'],
  'NH₃': ['ammonia', '氨'],
  '[Cd(NH₃)₄]²⁺': ['tetraamminecadmium-ii', '四氨合镉(Ⅱ)离子'],
  'CN⁻': ['cyanide', '氰根'],
  '[Cd(CN)₄]²⁻': ['tetracyanocadmate-ii', '四氰合镉(Ⅱ)酸根'],
  'Cu⁺': ['copper-i-ion', '铜(Ⅰ)离子'],
  '[Cu(CN)₂]⁻': ['dicyanocuprate-i', '二氰合铜(Ⅰ)酸根'],
  'Cu²⁺': ['cupric', '铜(Ⅱ)离子'],
  '[Cu(CN)₄]²⁻': ['tetracyanocuprate-ii', '四氰合铜(Ⅱ)酸根'],
  'Fe²⁺': ['ferrous', '亚铁离子'],
  '[Fe(CN)₆]⁴⁻': ['hexacyanoferrate-ii', '六氰合铁(Ⅱ)酸根'],
  'Fe³⁺': ['ferric', '三价铁离子'],
  '[Fe(CN)₆]³⁻': ['hexacyanoferrate-iii', '六氰合铁(Ⅲ)酸根'],
  'SCN⁻': ['thiocyanate', '硫氰酸根'],
  '[Fe(SCN)₆]³⁻': ['hexathiocyanatoferrate-iii', '六硫氰酸根合铁(Ⅲ)酸根'],
  'Hg²⁺': ['mercury-ii-ion', '汞(Ⅱ)离子'],
  'Cl⁻': ['chloride', '氯离子'],
  '[HgCl₄]²⁻': ['tetrachloromercurate-ii', '四氯合汞(Ⅱ)酸根'],
  'Ag⁺': ['silver-ion', '银离子'],
  '[Ag(CN)₂]⁻': ['dicyanoargentate-i', '二氰合银(Ⅰ)酸根'],
  '[Ag(SCN)₄]³⁻': ['tetrathiocyanatoargentate-i', '四硫氰酸根合银(Ⅰ)酸根'],
  'Zn²⁺': ['zinc-ion', '锌离子'],
  '[Zn(CN)₄]²⁻': ['tetracyanozincate-ii', '四氰合锌(Ⅱ)酸根'],
  'Pt²⁺': ['platinum-ii-ion', '铂(Ⅱ)离子'],
  '[PtCl₄]²⁻': ['tetrachloroplatinate-ii', '四氯合铂(Ⅱ)酸根'],
}

interface FormationRow {
  id: string
  title: string
  expression: string
  sourceRow: string
  kf: string
  explanation: string
  boundary: string
}

const rows: readonly FormationRow[] = [
  { id: 'tetraamminecadmium-formation', title: '四氨合镉(Ⅱ)的总生成平衡',
    expression: 'Cd²⁺(aq) + 4 NH₃(aq) ⇌ [Cd(NH₃)₄]²⁺(aq)', sourceRow: 'Cd²⁺ + 4 NH₃ ⇌ [Cd(NH₃)₄]²⁺',
    kf: '1.3 × 10⁷', explanation: '四份氨与游离镉(Ⅱ)逐级配位，总式只写最终四配位产物。',
    boundary: '总生成常数不拆分逐级常数；低配位中间体、氨质子化与氢氧化镉固相需另外建模。' },
  { id: 'tetracyanocadmate-formation', title: '四氰合镉(Ⅱ)酸根的总生成平衡',
    expression: 'Cd²⁺(aq) + 4 CN⁻(aq) ⇌ [Cd(CN)₄]²⁻(aq)', sourceRow: 'Cd²⁺ + 4 CN⁻ ⇌ [Cd(CN)₄]²⁻',
    kf: '3 × 10¹⁸', explanation: '四份氰根配位把游离镉(Ⅱ)转化为带两个负电荷的配阴离子。',
    boundary: '氰根水解、低配位氰合物与硫化镉等固相另计；常数不说明配位交换速率。' },
  { id: 'dicyanocuprate-i-formation', title: '二氰合铜(Ⅰ)酸根的总生成平衡',
    expression: 'Cu⁺(aq) + 2 CN⁻(aq) ⇌ [Cu(CN)₂]⁻(aq)', sourceRow: 'Cu⁺ + 2 CN⁻ ⇌ [Cu(CN)₂]⁻',
    kf: '1.0 × 10¹⁶', explanation: '铜保持 +1 价，两份氰根配位后净电荷为 −1。',
    boundary: 'Cu(Ⅰ) 与 Cu(Ⅱ) 的氧化还原、氰根的质子化以及氰化亚铜固相均不在本式内。' },
  { id: 'tetracyanocuprate-ii-formation', title: '四氰合铜(Ⅱ)酸根的总生成平衡',
    expression: 'Cu²⁺(aq) + 4 CN⁻(aq) ⇌ [Cu(CN)₄]²⁻(aq)', sourceRow: 'Cu²⁺ + 4 CN⁻ ⇌ [Cu(CN)₄]²⁻',
    kf: '1.0 × 10²⁵', explanation: '教材将四配位铜(Ⅱ)氰合物作为总生成平衡列出，铜仍记为 +2 价。',
    boundary: '该物种在强配位环境中可能伴随还原，本式只记录表列水相平衡，不预测氧化还原产物。' },
  { id: 'hexacyanoferrate-ii-formation', title: '六氰合铁(Ⅱ)酸根的总生成平衡',
    expression: 'Fe²⁺(aq) + 6 CN⁻(aq) ⇌ [Fe(CN)₆]⁴⁻(aq)', sourceRow: 'Fe²⁺ + 6 CN⁻ ⇌ [Fe(CN)₆]⁴⁻',
    kf: '1.5 × 10³⁵', explanation: '六配位氰合亚铁酸根的净电荷为 −4，铁保持 +2 价。',
    boundary: '铁(Ⅱ)氧化为铁(Ⅲ)、氰根水解和亚铁氰化物固相须独立处理。' },
  { id: 'hexacyanoferrate-iii-formation', title: '六氰合铁(Ⅲ)酸根的总生成平衡',
    expression: 'Fe³⁺(aq) + 6 CN⁻(aq) ⇌ [Fe(CN)₆]³⁻(aq)', sourceRow: 'Fe³⁺ + 6 CN⁻ ⇌ [Fe(CN)₆]³⁻',
    kf: '2 × 10⁴³', explanation: '同一配位数下铁(Ⅲ)产物少一个负电荷，常数比铁(Ⅱ)行更大。',
    boundary: '只描述水相配位；普鲁士蓝类混合价固相、光化学与氰根水解均未纳入。' },
  { id: 'hexathiocyanatoferrate-iii-formation', title: '六硫氰酸根合铁(Ⅲ)酸根的总生成平衡',
    expression: 'Fe³⁺(aq) + 6 SCN⁻(aq) ⇌ [Fe(SCN)₆]³⁻(aq)', sourceRow: 'Fe³⁺ + 6 SCN⁻ ⇌ [Fe(SCN)₆]³⁻',
    kf: '3.2 × 10³', explanation: '六份硫氰酸根配位后净电荷为 −3，教材同时列出逐级显色物种。',
    boundary: '本行是六配位总式，不能替代一配位显色平衡；颜色深浅还取决于各物种浓度与光程。' },
  { id: 'tetrachloromercurate-formation', title: '四氯合汞(Ⅱ)酸根的总生成平衡',
    expression: 'Hg²⁺(aq) + 4 Cl⁻(aq) ⇌ [HgCl₄]²⁻(aq)', sourceRow: 'Hg²⁺ + 4 Cl⁻ ⇌ [HgCl₄]²⁻',
    kf: '1.1 × 10¹⁶', explanation: '四份氯配位把汞(Ⅱ)转化为稳定的四氯合汞酸根。',
    boundary: '低配位氯合物、汞的水解与氯化亚汞/氯化汞固相另计；高氯浓度下活度修正不可忽略。' },
  { id: 'dicyanoargentate-formation', title: '二氰合银(Ⅰ)酸根的总生成平衡',
    expression: 'Ag⁺(aq) + 2 CN⁻(aq) ⇌ [Ag(CN)₂]⁻(aq)', sourceRow: 'Ag⁺ + 2 CN⁻ ⇌ [Ag(CN)₂]⁻',
    kf: '1 × 10²¹', explanation: '二配位氰合银(Ⅰ)的常数远大于二氨合银，解释氰化法提银的络合驱动力。',
    boundary: '只记录水相配位；氰化银固相、氰根水解与安全处置不属于本平衡。' },
  { id: 'tetracyanozincate-formation', title: '四氰合锌(Ⅱ)酸根的总生成平衡',
    expression: 'Zn²⁺(aq) + 4 CN⁻(aq) ⇌ [Zn(CN)₄]²⁻(aq)', sourceRow: 'Zn²⁺ + 4 CN⁻ ⇌ [Zn(CN)₄]²⁻',
    kf: '2.1 × 10¹⁹', explanation: '四份氰根配位形成带两个负电荷的锌配阴离子。',
    boundary: '锌的羟合、氰化锌固相与氰根质子化须另算；总式不区分逐级配位中间体。' },
  { id: 'tetrathiocyanatoargentate-formation', title: '四硫氰酸根合银(Ⅰ)酸根的总生成平衡',
    expression: 'Ag⁺(aq) + 4 SCN⁻(aq) ⇌ [Ag(SCN)₄]³⁻(aq)', sourceRow: 'Ag⁺ + 4 SCN⁻ ⇌ [Ag(SCN)₄]³⁻',
    kf: '1.2 × 10¹⁰', explanation: '四份硫氰酸根配位后银(Ⅰ)形成带三个负电荷的配阴离子。',
    boundary: '硫氰酸银固相与低配位水相物种另计；本行不说明沉淀溶解的实际速率。' },
  { id: 'tetrachloroplatinate-formation', title: '四氯合铂(Ⅱ)酸根的总生成平衡',
    expression: 'Pt²⁺(aq) + 4 Cl⁻(aq) ⇌ [PtCl₄]²⁻(aq)', sourceRow: 'Pt²⁺ + 4 Cl⁻ ⇌ [PtCl₄]²⁻',
    kf: '1 × 10¹⁶', explanation: '平面四配位铂(Ⅱ)氯合物，净电荷为 −2，铂保持 +2 价。',
    boundary: '只记录水相总生成；铂的顺反异构、水解产物与还原为金属铂的过程不在本式内。' },
]

function namedTerm(term: ReturnType<typeof parseEquation>['reactants'][number]): Term {
  const identity = species[term.formula]
  if (!identity) throw new Error('附录 K 物种未登记：' + term.formula)
  const [speciesId, nameZh] = identity
  return { ...term, speciesId, nameZh }
}

export const reviewedFormationConstantsAppendixK: ReactionRecord[] = rows.map((row) => {
  const parsed = parseEquation(row.expression)
  return {
    id: 'rx-reviewed-' + row.id, revision: 1, titleZh: row.title, aliases: [row.expression],
    reactants: parsed.reactants.map(namedTerm), products: parsed.products.map(namedTerm),
    reversible: parsed.reversible, modelKind: 'equilibrium', scope: 'advanced_reference',
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    conditions: ['OpenStax Chemistry 2e 附录 K 表列总生成常数 Kf = ' + row.kf + '；表内未逐行标注温度与离子强度，按 25 °C、稀水溶液、活度以浓度近似的教学口径使用。'],
    phenomenon: row.explanation,
    topics: ['aqueous-equilibrium', 'ion-reactions', 'complex-ion'],
    limitations: [row.boundary, '只核对原表的方向、系数、电荷与常数，不据此预测真实溶液的物种分布或反应速率。'],
    sources: [{
      id: 'openstax-k1-' + row.id, title: 'OpenStax Chemistry 2e · Appendix K', kind: 'textbook',
      url: appendixK, locator: '附录 K · Formation Constants for Complex Ions · ' + row.sourceRow + ' · Kf = ' + row.kf,
    }],
  }
})