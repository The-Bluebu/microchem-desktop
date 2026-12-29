export const naclReferences = [
  { title: 'OpenStax Chemistry 2e §11.2', locator: 'Figure 11.7：离子–偶极作用和水分子对阳离子、阴离子的取向示意',
    url: 'https://openstax.org/books/chemistry-2e/pages/11-2-electrolytes#CNX_Chem_11_02_waterions' },
  { title: 'Crystallography Open Database 9003308', locator: '岩盐型 NaCl 的晶体结构；本图以交替立方位点作投影示意',
    url: 'https://www.crystallography.net/cod/9003308.html' },
  { title: 'PubChem CID 5234 · Solubility', locator: '水溶解度条目：25 °C、每 100 g 水约溶解 36.0 g 氯化钠',
    url: 'https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/5234/JSON?heading=Solubility' },
  { title: 'PubChem CID 5234 · Molecular Weight', locator: '化学式量采用 58.44 g/mol 对应的数值',
    url: 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/5234/property/MolecularWeight/JSON' },
] as const

export const molarMass = 58.44
export const saturationGPer100GWater = 36
export const dissolutionModel = 'nacl-hydration-continuous-illustration-v1'
export const dissolutionEquation = 'NaCl(s) → Na⁺(aq) + Cl⁻(aq)'
export const naclBoundary = '25 °C、纯水与氯化钠。终点按质量溶解度近似，中间进度为课堂计量示意。图中路径、离子间距、取向样本和水分子数量不代表真实分子动力学或配位数。'

export type NaClSpecies = 'Na⁺' | 'Cl⁻'
export type Layers = 1 | 2 | 3
export interface HydrationParameters { saltG: number; waterG: number; layers: Layers }

export const defaultHydration = { saltG: 8, waterG: 40, layers: 2 } as const satisfies HydrationParameters
export const defaultIonId = 'ion-0-0-1'

export interface LatticeSite {
  id: string
  species: NaClSpecies
  layer: number
  row: number
  column: number
  pairIndex: number
}

function pairDepth(row: number, column: number) {
  const edge = row === 0 || row === 3 ? -10 : 0
  return edge + (row % 2 ? column : 1 - column)
}

const planePairs = Array.from({ length: 4 }, (_, row) => [0, 1].map((pairColumn) => ({ row, pairColumn })))
  .flat()
  .sort((left, right) => pairDepth(left.row, left.pairColumn) - pairDepth(right.row, right.pairColumn) || left.row - right.row)

export function latticeSites(layers: Layers): LatticeSite[] {
  if (![1, 2, 3].includes(layers)) throw new RangeError('晶格投影可使用 1、2 或 3 层。')
  return Array.from({ length: layers }, (_, layer) =>
    planePairs.flatMap(({ row, pairColumn }, pairIndex) => [pairColumn * 2, pairColumn * 2 + 1].map((column) => ({
      id: 'ion-' + layer + '-' + row + '-' + column,
      species: (layer + row + column) % 2 === 0 ? 'Cl⁻' as const : 'Na⁺' as const,
      layer, row, column, pairIndex: layer * planePairs.length + pairIndex,
    }))),
  ).flat()
}

const sampleLayers = { 1: latticeSites(1), 2: latticeSites(2), 3: latticeSites(3) } as const

export function hydrateState(parameters: HydrationParameters, progress: number) {
  const { saltG, waterG, layers } = parameters
  if (!(saltG >= 0 && saltG <= 30) || !(waterG >= 10 && waterG <= 100) || !(progress >= 0 && progress <= 1)) {
    throw new RangeError('盐量须在 0–30 g、水量须在 10–100 g，进度须在 0–1。')
  }
  const capacityG = waterG * saturationGPer100GWater / 100
  const dissolvedG = Math.min(saltG, capacityG) * progress
  const solidG = saltG - dissolvedG
  const initialMmol = 1000 * saltG / molarMass
  const dissolvedMmol = 1000 * dissolvedG / molarMass
  const solidMmol = 1000 * solidG / molarMass
  const dissolutionFraction = saltG ? dissolvedG / saltG : 0
  const lattice = sampleLayers[layers]
  if (!lattice) throw new RangeError('晶格投影可使用 1、2 或 3 层。')
  const ions = saltG === 0 ? [] : lattice.map((site) => ({
    ...site,
    displaced: Math.max(0, Math.min(1, planePairs.length * dissolutionFraction - site.pairIndex % planePairs.length)),
  }))
  const sodiumMmol = dissolvedMmol
  const chlorideMmol = dissolvedMmol
  return {
    ...parameters, progress, capacityG, dissolutionFraction, dissolvedG, solidG, initialMmol, solidMmol, ions,
    sodiumMmol, chlorideMmol, molality: (dissolvedMmol / 1000) / (waterG / 1000),
    saltResidualG: saltG - (solidG + dissolvedG), gramFormulaResidualMmol: initialMmol - (solidMmol + dissolvedMmol),
    liquidChargeMmol: sodiumMmol - chlorideMmol, saturatedAtEnd: saltG >= capacityG,
  }
}

export type HydrationState = ReturnType<typeof hydrateState>
export type ProjectedIon = HydrationState['ions'][number]

export function waterAroundIon(species: NaClSpecies, angle: number, distance: number, bondLength: number) {
  const oxygen = { x: distance * Math.cos(angle), y: distance * Math.sin(angle) }
  const towardHydrogens = angle + (species === 'Na⁺' ? 0 : Math.PI)
  const hydrogenAngle = 52.25 * Math.PI / 180
  function offset(sign: -1 | 1) {
    const direction = towardHydrogens + sign * hydrogenAngle
    return { x: oxygen.x + bondLength * Math.cos(direction), y: oxygen.y + bondLength * Math.sin(direction) }
  }
  return { oxygen, hydrogens: [offset(-1), offset(1)] as const }
}

export function projectedPosition(site: ProjectedIon) {
  const startX = 165 + site.column * 39 + 24 * site.layer
  const startY = 136 + site.row * 30 - 13 * site.layer
  const index = site.layer * 16 + site.row * 4 + site.column
  const column = (5 * index) % 8
  const row = Math.floor(index / 8)
  const endX = 410 + 80 * column + 5 * Math.sin(1.73 * index)
  const endY = 135 + 31 * row + 5 * Math.cos(1.39 * index)
  const t = site.displaced * site.displaced * (3 - 2 * site.displaced)
  return { x: startX + (endX - startX) * t, y: startY + (endY - startY) * t - (13 + 4 * (index % 4)) * Math.sin(t * Math.PI) }
}

export function naclHydrationCsv(parameters: HydrationParameters) {
  const header = [
    '模型,' + dissolutionModel, '条件,' + naclBoundary, '温度 °C,25', '盐量 g,' + parameters.saltG,
    '水量 g,' + parameters.waterG, '显示层数,' + parameters.layers,
    '基准溶解度 g/100g 水,' + saturationGPer100GWater, 'NaCl 摩尔质量 g/mol,' + molarMass,
    ...naclReferences.map(({ title, url }) => '来源,' + title + ',' + url), '',
  ]
  const columns = ['进度 %', '剩余 NaCl g', '已溶 NaCl g', 'Na⁺ mmol', 'Cl⁻ mmol', '溶质质量摩尔浓度 mol/kg',
    '盐质量残差 g', '分析物质的量残差 mmol', '水相净电荷 mmol'].join(',')
  const data = Array.from({ length: 101 }, (_, index) => {
    const p = hydrateState(parameters, index / 100)
    return [index, p.solidG, p.dissolvedG, p.sodiumMmol, p.chlorideMmol, p.molality,
      p.saltResidualG, p.gramFormulaResidualMmol, p.liquidChargeMmol].map((value) => value === 0 ? '0' : value.toPrecision(11)).join(',')
  })
  return '\uFEFF' + [...header, columns, ...data].join('\r\n') + '\r\n'
}
