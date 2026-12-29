import type { ReactionRecord, Term } from '../core'

type Species = readonly [id: string, formula: string, name: string, structureId?: string]
interface AcidDissociation {
  acid: Species
  base: Species
  name: string
  locator: string
  ka: string
  organicPka?: string
  seed?: string
  course?: boolean
  boundary?: string
}

const dissociations: readonly AcidDissociation[] = [
  { acid: ['acetic-acid', 'C₂H₄O₂', '乙酸', 'mol-qtbsbxvteameqo-uhfffaoysa-n'], base: ['acetate', 'C₂H₃O₂⁻', '乙酸根'],
    name: '乙酸电离平衡', locator: 'acetic', ka: '1.8×10⁻⁵', seed: 'v3-seed-d-02', course: true },
  { acid: ['oxalic-acid', 'H₂C₂O₄', '草酸'], base: ['hydrogen-oxalate', 'HC₂O₄⁻', '草酸氢根'],
    name: '草酸第一步电离', locator: 'oxalic · H₂C₂O₄', ka: '6.0×10⁻²' },
  { acid: ['hydrogen-oxalate', 'HC₂O₄⁻', '草酸氢根'], base: ['oxalate', 'C₂O₄²⁻', '草酸根'],
    name: '草酸第二步电离', locator: 'oxalic · HC₂O₄⁻', ka: '6.1×10⁻⁵' },
  { acid: ['phosphoric-acid', 'H₃PO₄', '磷酸'], base: ['dihydrogen-phosphate', 'H₂PO₄⁻', '磷酸二氢根'],
    name: '磷酸第一步电离', locator: 'phosphoric · H₃PO₄', ka: '7.5×10⁻³', seed: 'v3-seed-d-09', course: true },
  { acid: ['dihydrogen-phosphate', 'H₂PO₄⁻', '磷酸二氢根'], base: ['hydrogen-phosphate', 'HPO₄²⁻', '磷酸氢根'],
    name: '磷酸第二步电离', locator: 'phosphoric · H₂PO₄⁻', ka: '6.2×10⁻⁸', seed: 'v3-seed-d-10', course: true },
  { acid: ['hydrogen-phosphate', 'HPO₄²⁻', '磷酸氢根'], base: ['phosphate', 'PO₄³⁻', '磷酸根'],
    name: '磷酸第三步电离', locator: 'phosphoric · HPO₄²⁻', ka: '4.2×10⁻¹³', seed: 'v3-seed-d-11', course: true },
  { acid: ['phosphorous-acid', 'H₃PO₃', '亚磷酸'], base: ['dihydrogen-phosphite', 'H₂PO₃⁻', '亚磷酸二氢根'],
    name: '亚磷酸第一步电离', locator: 'phosphorous · H₃PO₃', ka: '5×10⁻²',
    boundary: '该表用来定位酸电离常数，结构说明需要独立证据。本记录只处理可定位的两步解离。' },
  { acid: ['dihydrogen-phosphite', 'H₂PO₃⁻', '亚磷酸二氢根'], base: ['hydrogen-phosphite', 'HPO₃²⁻', '亚磷酸氢根'],
    name: '亚磷酸第二步电离', locator: 'phosphorous · H₂PO₃⁻', ka: '2.0×10⁻⁷',
    boundary: '该表用来定位酸电离常数，结构说明需要独立证据。本记录只处理可定位的两步解离。' },
  { acid: ['hypochlorous-acid', 'HClO', '次氯酸'], base: ['hypochlorite', 'ClO⁻', '次氯酸根'],
    name: '次氯酸电离平衡', locator: 'hypochlorous', ka: '2.9×10⁻⁸', seed: 'v3-seed-c-02', course: true,
    boundary: '只描述酸碱形态分布；未建模含氯制剂配伍、氧化反应或消毒性能。' },
  { acid: ['hypobromous-acid', 'HBrO', '次溴酸'], base: ['hypobromite', 'BrO⁻', '次溴酸根'],
    name: '次溴酸电离平衡', locator: 'hypobromous', ka: '2.8×10⁻⁹' },
  { acid: ['hydrogen-peroxide', 'H₂O₂', '过氧化氢', 'mol-mhajpdpjqmaiiy-uhfffaoysa-n'], base: ['hydroperoxide', 'HO₂⁻', '过氧氢根'],
    name: '过氧化氢的酸电离', locator: 'hydrogen peroxide', ka: '2.4×10⁻¹²',
    boundary: '酸电离示意，不涉及过氧化氢的氧化和分解过程。' },
  { acid: ['arsenic-acid', 'H₃AsO₄', '砷酸'], base: ['dihydrogen-arsenate', 'H₂AsO₄⁻', '砷酸二氢根'],
    name: '砷酸第一步电离', locator: 'arsenic · H₃AsO₄', ka: '5.5×10⁻³' },
  { acid: ['dihydrogen-arsenate', 'H₂AsO₄⁻', '砷酸二氢根'], base: ['hydrogen-arsenate', 'HAsO₄²⁻', '砷酸氢根'],
    name: '砷酸第二步电离', locator: 'arsenic · H₂AsO₄⁻', ka: '1.7×10⁻⁷' },
  { acid: ['hydrogen-arsenate', 'HAsO₄²⁻', '砷酸氢根'], base: ['arsenate', 'AsO₄³⁻', '砷酸根'],
    name: '砷酸第三步电离', locator: 'arsenic · HAsO₄²⁻', ka: '3.0×10⁻¹²' },
  { acid: ['arsenous-acid', 'H₃AsO₃', '亚砷酸'], base: ['dihydrogen-arsenite', 'H₂AsO₃⁻', '亚砷酸二氢根'],
    name: '亚砷酸第一步电离', locator: 'arsenous · H₃AsO₃', ka: '5.1×10⁻¹⁰' },
  { acid: ['hydrazoic-acid', 'HN₃', '叠氮酸'], base: ['azide', 'N₃⁻', '叠氮根'],
    name: '叠氮酸电离平衡', locator: 'hydrazoic · HN₃', ka: '2.5×10⁻⁵' },
  { acid: ['hydrogen-selenide', 'H₂Se', '硒化氢'], base: ['hydrogen-selenide-ion', 'HSe⁻', '硒氢根'],
    name: '硒化氢第一步电离', locator: 'hydrogen selenide · H₂Se', ka: '1.29×10⁻⁴' },
  { acid: ['hydrogen-selenide-ion', 'HSe⁻', '硒氢根'], base: ['selenide', 'Se²⁻', '硒离子'],
    name: '硒化氢第二步电离', locator: 'hydrogen selenide · HSe⁻', ka: '1×10⁻¹²' },
  { acid: ['hydrogen-telluride', 'H₂Te', '碲化氢'], base: ['hydrogen-telluride-ion', 'HTe⁻', '碲氢根'],
    name: '碲化氢第一步电离', locator: 'hydrogen telluride · H₂Te', ka: '2.3×10⁻³' },
  { acid: ['hydrogen-telluride-ion', 'HTe⁻', '碲氢根'], base: ['telluride', 'Te²⁻', '碲离子'],
    name: '碲化氢第二步电离', locator: 'hydrogen telluride · HTe⁻', ka: '1.6×10⁻¹¹' },
  { acid: ['isocyanic-acid', 'HNCO', '异氰酸'], base: ['cyanate', 'OCN⁻', '氰酸根'],
    name: '异氰酸电离平衡', locator: 'isocyanic · HCNO', ka: '2×10⁻⁴' },
  { acid: ['hydrocyanic-acid', 'HCN', '氢氰酸'], base: ['cyanide', 'CN⁻', '氰根'],
    name: '氢氰酸电离平衡', locator: 'hydrocyanic · HCN', ka: '4.9×10⁻¹⁰' },
  { acid: ['trifluoroacetic-acid', 'C₂HF₃O₂', '三氟乙酸'], base: ['trifluoroacetate', 'C₂F₃O₂⁻', '三氟乙酸根'],
    name: '三氟乙酸电离平衡', locator: 'CF₃CO₂H', ka: '0.59', organicPka: '0.23' },
  { acid: ['glycolic-acid', 'C₂H₄O₃', '羟基乙酸'], base: ['glycolate', 'C₂H₃O₃⁻', '羟基乙酸根'],
    name: '羟基乙酸电离平衡', locator: 'HOCH₂CO₂H', ka: '1.5×10⁻⁴', organicPka: '3.84' },
  { acid: ['benzoic-acid', 'C₇H₆O₂', '苯甲酸'], base: ['benzoate', 'C₇H₅O₂⁻', '苯甲酸根'],
    name: '苯甲酸电离平衡', locator: 'C₆H₅CO₂H', ka: '6.46×10⁻⁵', organicPka: '4.19' },
  { acid: ['acrylic-acid', 'C₃H₄O₂', '丙烯酸'], base: ['acrylate', 'C₃H₃O₂⁻', '丙烯酸根'],
    name: '丙烯酸电离平衡', locator: 'H₂C=CHCO₂H', ka: '5.6×10⁻⁵', organicPka: '4.25' },
  { acid: ['propanoic-acid', 'C₃H₆O₂', '丙酸'], base: ['propionate', 'C₃H₅O₂⁻', '丙酸根'],
    name: '丙酸电离平衡', locator: 'CH₃CH₂CO₂H', ka: '1.34×10⁻⁵', organicPka: '4.87' },
]

export const supersededAcidSeeds = new Set(dissociations.flatMap(({ seed }) => seed ? [seed] : []))
const water: Term = { speciesId: 'water', formula: 'H₂O', nameZh: '水', phase: 'l', coefficient: 1, structureId: 'h2o' }
const hydronium: Term = { speciesId: 'hydronium', formula: 'H₃O⁺', nameZh: '水合氢离子', phase: 'aq', coefficient: 1 }

function withWaterPhase([speciesId, formula, nameZh, structureId]: Species): Term {
  return { speciesId, formula, nameZh, structureId, coefficient: 1, phase: 'aq' }
}

export const reviewedAcidDissociations: ReactionRecord[] = dissociations.map(({ acid, base, name, locator, ka, organicPka, seed, course, boundary }) => {
  const shorthandAcid = acid[0] === 'acetic-acid' ? 'CH₃COOH' : acid[1]
  const shorthandBase = base[0] === 'acetate' ? 'CH₃COO⁻' : base[1]
  const shorthand = shorthandAcid + ' ⇌ H⁺ + ' + shorthandBase
  return {
    id: 'rx-reviewed-proton-transfer-' + acid[0], revision: 1, titleZh: name,
    aliases: [acid[2], base[2], shorthand],
    reactants: [withWaterPhase(acid), water], products: [hydronium, withWaterPhase(base)],
    modelKind: 'equilibrium', reversible: true,
    conditions: [organicPka
      ? '表 20.3 给出水相 Kₐ = ' + ka + '、pKₐ = ' + organicPka + '。'
      : '表 H1 在 25 °C 给出对应步骤的 Kₐ = ' + ka + '。'],
    topics: ['ion-reactions', 'aqueous-equilibrium'],
    phenomenon: '该步转移一个质子，酸形态与共轭碱形态可在水相共存。',
    limitations: ['各形态比例取决于水相酸度和共存物种。单步平衡式不描述混合溶液的完整组成。', ...(boundary ? [boundary] : [])],
    equationVariants: [{ id: seed ?? acid[0] + '-proton-shorthand', kind: 'net-ionic', expression: shorthand, titleZh: '使用 H⁺ 的课堂简式' }],
    sources: [organicPka ? {
      id: 'openstax-organic-table20-3-' + acid[0], title: 'OpenStax Organic Chemistry · Table 20.3',
      url: 'https://openstax.org/books/organic-chemistry/pages/20-2-structure-and-properties-of-carboxylic-acids#table-00002',
      locator: 'Acidity of Some Carboxylic Acids · ' + locator + ' 行 · Kₐ = ' + ka + '，pKₐ = ' + organicPka, kind: 'textbook',
    } : {
      id: 'openstax-h1-' + acid[0], title: 'OpenStax Chemistry 2e · Table H1',
      url: 'https://openstax.org/books/chemistry-2e/pages/h-ionization-constants-of-weak-acids',
      locator: '25 °C 酸电离常数表 · ' + locator + ' 行', kind: 'textbook',
    }],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    scope: course ? 'classroom_core' : 'advanced_reference',
  }
})
