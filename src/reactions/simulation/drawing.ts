import { story, hasIndicatorReference, indicatorReference } from './story'
import { amines, hasAmine, type AmineFrame } from './amineSweep'
import { displacementInventory, displacementPair, type DisplacementPair } from './displacement'
import { paintLattice, paintOrientation } from '../expansion/nacl-hydration/naclHydrationDrawing'
import { isHydrationFrame } from './naclHydrationSweep'
import type { Flagship } from '../data/flagships'
import { calciteMassLedger, calciteMassSpecies } from './calciteMassModel'
import type { SimulationState } from './model'
import { alkalineZincManganeseSpecies, isAlkalineZincManganeseState } from './cell-transport-carrier/alkalineZincManganeseModel'
import { fluoriteIds, isFluoriteState } from './fluorite/fluoriteModel'
import { isMagnesiumHydroxideAmmoniumState } from './magnesium-hydroxide-ammonium/magnesiumHydroxideAmmoniumModel'
import { isAceticAcidDilutionState } from './aceticAcidDilution'
import { isPhosphateTitrationState, phosphateInitialVolumeMl, phosphateTitrantMolarity, phosphateTitrationLimits } from './phosphateTitration'
import { phosphateSpecies } from '../expansion/phosphate-equilibrium/phosphateModel'
import { esterAdditionLimits, esterInventoryLabels, isEsterAdditionState } from './esterAddition'
import { ammoniaBufferTotalMmol, isAmmoniaBufferDosingState } from './ammoniaBufferDosing'
import { isWeakAcidTitrationState, weakTitrationInitialMl, weakTitrationLimits, weakTitrationNaohMolarity } from './weakAcidTitration'
import { isLimewaterCarbonSweepState, limewaterSweepLimits } from './limewaterCarbonSweep'
import { isAluminumAmphotericSweepState } from './aluminumAmphotericSweep'
import { bariumPhaseSpecies } from './barium-sulfate-phase/bariumSulfatePhaseModel'
import { silverExchangeInventory, silverExchangeSpecies } from './silverExchangeInventory'

interface Point { x: number; y: number }
export interface Pickable extends Point { radius: number; speciesId: string }
export interface DrawOptions {
  micro: boolean
  macro: boolean
  labels: boolean
  contrast: boolean
  reduced: boolean
  selected?: string
  panX: number
  panY: number
  zoom: number
}

type ColorPair = { fill: string; edge: string }
const styles: Record<string, ColorPair> = {
  blue: { fill: '#4a80ba', edge: '#245279' },
  orange: { fill: '#e69a4b', edge: '#9e5723' },
  aqua: { fill: '#4fa99e', edge: '#176b64' },
  gray: { fill: '#a2a8ae', edge: '#506370' },
  brown: { fill: '#995d47', edge: '#6b3d2e' },
  white: { fill: '#fbfaf5', edge: '#5c7780' },
  carbon: { fill: '#344858', edge: '#172e3d' },
}
const blend = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)

type Painter = CanvasRenderingContext2D

function label(ctx: Painter, text: string, x: number, y: number, color = '#244753', size = 17, maxWidth?: number) {
  ctx.fillStyle = color
  ctx.font = '600 ' + size + 'px "Microsoft YaHei UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y, maxWidth)
}

function line(ctx: Painter, points: Point[], color: string, width: number, alpha = 1) {
  if (!points.length || alpha <= 0) return
  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.moveTo(points[0]!.x, points[0]!.y)
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke()
  ctx.globalAlpha = 1
}

function sphere(ctx: Painter, at: Point, radius: number, color: ColorPair, selected: boolean, alpha = 1) {
  if (alpha <= .004) return
  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.arc(at.x, at.y, radius, 0, Math.PI * 2)
  ctx.fillStyle = color.fill
  ctx.fill()
  ctx.lineWidth = selected ? 3.8 : 1.15
  ctx.strokeStyle = selected ? '#21232b' : color.edge
  ctx.stroke()
  if (selected) {
    ctx.beginPath()
    ctx.arc(at.x, at.y, radius + 5, 0, Math.PI * 2)
    ctx.strokeStyle = '#ffc962'
    ctx.lineWidth = 2.2
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

function wave(ctx: Painter, x: number, y: number, width: number, phase: number, amplit: number) {
  const points = Array.from({ length: 30 }, (_, index) => ({
    x: x + width * index / 29, y: y + amplit * Math.sin(index / 5.5 + phase),
  }))
  line(ctx, points, '#85aaa9', 1.1)
}

function vessel(ctx: Painter, x: number, y: number, width: number, height: number, fill: string, time: number) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(x + 5, y + height * .38, width - 10, height * .61, [0, 0, 15, 15])
  ctx.fill()
  line(ctx, [{ x, y }, { x: x + 3, y: y + height - 12 }, { x: x + 16, y: y + height },
    { x: x + width - 16, y: y + height }, { x: x + width - 3, y: y + height - 12 }, { x: x + width, y }],
  '#688b95', 2.1)
  if (fill !== "#00000000") wave(ctx, x + 5, y + height * .38, width - 10, time * 11, 1.4)
}

function interpolated(points: Point[], offset: number): Point {
  const scaled = (offset - Math.floor(offset)) * (points.length - 1)
  const segment = Math.min(points.length - 2, Math.floor(scaled))
  const first = points[segment]!
  const second = points[segment + 1]!
  return { x: blend(first.x, second.x, scaled - segment), y: blend(first.y, second.y, scaled - segment) }
}

function galvanic(ctx: Painter, state: SimulationState, reduced: boolean) {
  const t = state.time
  const progress = state.endpoint > 0 ? state.fraction : 0
  vessel(ctx, 38, 216, 185, 168, '#e0eef0', reduced ? 0 : t)
  vessel(ctx, 377, 216, 185, 168, 'rgba(75, 160, 214,' + (.32 - progress * .19) + ')', reduced ? 0 : t)
  const electronPath = [{ x: 112, y: 257 }, { x: 112, y: 115 }, { x: 488, y: 115 }, { x: 488, y: 255 }]
  const saltBridge = [{ x: 182, y: 311 }, { x: 182, y: 190 }, { x: 418, y: 190 }, { x: 418, y: 311 }]
  line(ctx, electronPath, '#30515d', 5)
  line(ctx, saltBridge, '#a5b4ae', 13)
  line(ctx, saltBridge, '#e7eee6', 9)
  ctx.fillStyle = '#698691'
  ctx.fillRect(103, 235, 18 - 5 * progress, 110)
  ctx.fillStyle = '#a8623f'
  ctx.fillRect(479, 235, 16 + progress * 12, 110)
  label(ctx, '外电路   e⁻   →', 300, 88)
  label(ctx, '阴离子  ←        盐桥        →  阳离子', 300, 164, '#31544b', 14)
  label(ctx, 'Zn  负极 · 氧化', 130, 419)
  label(ctx, 'Cu  正极 · 还原', 464, 419)
  if (progress > 0 && t < 1) {
    for (let index = 0; index < 7; index += 1) {
      const travel = (reduced ? t : t * 4) + index / 7
      sphere(ctx, interpolated(electronPath, travel), 5, styles.orange!, false, Math.min(1, progress * 8))
    }
    for (let index = 0; index < 3; index += 1) {
      sphere(ctx, interpolated(saltBridge, .5 - ((t + index / 3) % 1) / 2), 4.4, styles.blue!, false)
      sphere(ctx, interpolated(saltBridge, .5 + ((t + index / 3) % 1) / 2), 4.4, styles.orange!, false)
    }
  }
}

const calciteMassSegments = [
  { key: 'calcite', label: '固体 CaCO₃', color: '#356291' },
  { key: 'lime', label: '固体 CaO', color: '#168078' },
  { key: 'gas', label: '气体 CO₂', color: '#98551e' },
] as const

function calcitePhaseMassView(ctx: Painter, state: SimulationState) {
  const { initialMass, retainedMass, accountedMass, mass } = calciteMassLedger(state)
  const width = 454
  let left = 73
  label(ctx, '初始方解石 ' + initialMass.toFixed(3) + ' g', 300, 119, '#173c46', 23)
  ctx.fillStyle = '#dce9e8'
  ctx.fillRect(left, 159, width, 44)
  for (const { key, color } of calciteMassSegments) {
    const span = initialMass > 0 ? width * mass[key] / initialMass : 0
    ctx.fillStyle = color
    ctx.fillRect(left, 159, span, 44)
    left += span
  }

  calciteMassSegments.forEach(({ key, label: name, color }, index) => {
    const y = 234 + 36 * index
    ctx.fillStyle = color
    ctx.fillRect(85, y - 8, 18, 16)
    label(ctx, name, 194, y, '#244753', 20)
    label(ctx, mass[key].toFixed(3) + ' g', 438, y, '#244753', 20)
  })
  label(ctx, '固体留样 ' + retainedMass.toFixed(3) + ' g', 300, 364, '#173c46', 24)
  label(ctx, '固体与气体合计 ' + accountedMass.toFixed(3) + ' g', 300, 402, '#173c46', 21)
  label(ctx, '横条表示初始样品质量的去向', 300, 439, '#426772', 16)
}

const calciteAtomGroups = [
  { key: 'calcite', title: '方解石 CaCO₃', x: 165, y: 247, atoms: [
    ['Ca₁', 'blue'], ['C₁', 'carbon'], ['O₁', 'orange'], ['O₂', 'orange'], ['O₃', 'orange'],
  ] },
  { key: 'lime', title: '固体 CaO', x: 447, y: 163, atoms: [['Ca₁', 'blue'], ['O₁', 'orange']] },
  { key: 'gas', title: '气体 CO₂', x: 447, y: 328, atoms: [['O₂', 'orange'], ['C₁', 'carbon'], ['O₃', 'orange']] },
] as const

function calciteAtomLedgerView(ctx: Painter, state: SimulationState, options: DrawOptions, hits: Pickable[]) {
  label(ctx, '→', 313, 247, '#496972', 39)
  for (const { key, title, x, y, atoms } of calciteAtomGroups) {
    const speciesId = calciteMassSpecies[key]
    const amount = state.amounts[speciesId] ?? 0
    const present = amount > 0
    const selected = options.selected === speciesId
    label(ctx, title, x, y - 54, '#173c46', 22)
    atoms.forEach(([symbol, color], index) => {
      const position = { x: x + 53 * (index - (atoms.length - 1) / 2), y }
      sphere(ctx, position, 21, styles[color]!, selected, present ? 1 : .23)
      if (options.labels || options.contrast) {
        label(ctx, symbol, position.x, position.y, present && color !== 'orange' ? '#fff' : '#26343c', 16)
      }
      if (present) hits.push({ ...position, radius: 25, speciesId })
    })
    label(ctx, amount.toFixed(3) + ' mol', x, y + 48, '#244753', 20)
  }
  label(ctx, '同号原子表示同一个记账身份，位置为示意', 300, 440, '#426772', 16)
}

const silverSpeciesViews = [
  { key: 'agCl', phase: 'solids', name: 'AgCl(s)', x: 166, macroY: 395, microY: 342, tint: '#d7dfe6', border: '#536879', halide: 'Cl⁻' },
  { key: 'agI', phase: 'solids', name: 'AgI(s)', x: 434, macroY: 395, microY: 342, tint: '#eed695', border: '#755521', halide: 'I⁻' },
  { key: 'chloride', phase: 'aqueous', name: 'Cl⁻(aq)', x: 166, macroY: 230, microY: 172, tint: '#8fc8b3', border: '#245f49', halide: 'Cl⁻' },
  { key: 'iodide', phase: 'aqueous', name: 'I⁻(aq)', x: 434, macroY: 230, microY: 172, tint: '#b7a8ce', border: '#69468b', halide: 'I⁻' },
] as const

function silverExchangeVessel(ctx: Painter, state: SimulationState) {
  const inventory = silverExchangeInventory(state)
  vessel(ctx, 41, 93, 518, 165, '#dceff0', 0)
  label(ctx, '同一水相中的两种净式离子', 300, 119, '#173c46', 21)
  label(ctx, '两种固相的独立账目', 300, 281, '#173c46', 21)
  const maximum = Math.max(inventory.inputAgCl, inventory.inputI)
  for (const { key, name, x, macroY, tint, border } of silverSpeciesViews) {
    const amount = state.amounts[silverExchangeSpecies[key]] ?? 0
    const height = maximum ? (amount / maximum) * 76 : 0
    ctx.fillStyle = tint
    ctx.fillRect(x - 52, macroY - height, 104, height)
    line(ctx, [{ x: x - 62, y: macroY }, { x: x + 62, y: macroY }], border, 1.5)
    label(ctx, name + ' · ' + amount.toFixed(3) + ' mol', x, macroY + 17, '#173c46', 15)
  }
  label(ctx, '柱高使用同一物质的量刻度，水位为示意', 300, 447, '#426772', 16)
}

function silverExchangePhaseView(ctx: Painter, state: SimulationState, options: DrawOptions, hits: Pickable[]) {
  const inventory = silverExchangeInventory(state)
  label(ctx, '水相净式离子', 300, 82, '#173c46', 21)
  label(ctx, '固相化学式单位', 300, 252, '#173c46', 21)
  const maximum = Math.max(inventory.inputAgCl, inventory.inputI)
  const slots = 4
  for (const { key, phase, name, x, microY, tint, border, halide } of silverSpeciesViews) {
    const speciesId = silverExchangeSpecies[key]
    const selected = options.selected === speciesId
    const amount = state.amounts[speciesId] ?? 0
    ctx.fillStyle = selected ? '#f1e8c8' : phase === 'aqueous' ? '#e0f1ee' : '#eef1f5'
    ctx.beginPath()
    ctx.roundRect(x - 112, microY - 66, 224, 124, 13)
    ctx.fill()
    label(ctx, name, x, microY - 44, '#173c46', 19)
    const filled = maximum ? amount / maximum * slots : 0
    for (let index = 0; index < slots; index += 1) {
      const at = { x: x + (index - 1.5) * 49, y: microY }
      const weight = Math.max(0, Math.min(1, filled - index))
      sphere(ctx, at, 19, { fill: '#fbfcff', edge: border }, false, .55)
      sphere(ctx, at, 19, { fill: tint, edge: border }, selected, weight)
      if (options.labels || options.contrast) label(ctx, phase === 'solids' ? 'Ag' + halide.slice(0, -1) : halide,
        at.x, at.y, '#23404a', 11)
      if (weight > 0) hits.push({ ...at, radius: 22, speciesId })
    }
    label(ctx, amount.toFixed(3) + ' mol', x, microY + 39, '#244753', 18)
  }
  label(ctx, '圆格填充比例代表库存，符号不模拟真实颗粒', 300, 438, '#426772', 16)
}
function bariumSulfatePhaseView(ctx: Painter, state: SimulationState, options?: DrawOptions, hits?: Pickable[]) {
  const { barium, sulfate, solid } = bariumPhaseSpecies
  const phases = [
    { id: barium, formula: 'Ba²⁺(aq)', x: 168, y: 200, fill: '#9cbde1', edge: '#305a89' },
    { id: sulfate, formula: 'SO₄²⁻(aq)', x: 432, y: 200, fill: '#99d1bf', edge: '#306d60' },
    { id: solid, formula: 'BaSO₄(s)', x: 300, y: 360, fill: '#f2db9f', edge: '#765526' },
  ]
  const maximum = Math.max(state.initial[barium] ?? 0, state.initial[sulfate] ?? 0)
  vessel(ctx, 48, 106, 504, 155, '#e0f2f2', 0)
  label(ctx, '游离水相离子', 300, 134, '#173c46', 21)
  label(ctx, '单独核算的固相', 300, 290, '#173c46', 21)
  for (const { id, formula, x, y, fill, edge } of phases) {
    const amount = state.amounts[id] ?? 0
    const fraction = maximum > 0 ? amount / maximum : 0
    label(ctx, formula, x, y - 31, '#173c46', 17)
    if (options) {
      for (let slot = 0; slot < 5; slot += 1) {
        const at = { x: x + (slot - 2) * 34, y }
        const occupied = Math.max(0, Math.min(1, 5 * fraction - slot))
        sphere(ctx, at, 13, { fill: '#fcfffe', edge }, false, .6)
        sphere(ctx, at, 13, { fill, edge }, options.selected === id, occupied)
        if (occupied > 0) hits?.push({ ...at, radius: 16, speciesId: id })
      }
    } else {
      ctx.fillStyle = '#e9eff0'
      ctx.fillRect(x - 72, y - 11, 144, 22)
      ctx.fillStyle = fill
      ctx.fillRect(x - 72, y - 11, 144 * fraction, 22)
    }
    label(ctx, (amount * 1e6).toFixed(3) + ' µmol', x, y + 35, '#244753', 17)
  }
  label(ctx, options ? '圆格按虚拟库存连续填充，位置为示意' : '水相与固相共用同一物质的量刻度', 300, 442, '#426772', 16)
}

function fluoriteView(ctx: Painter, state: SimulationState, options?: DrawOptions, hits?: Pickable[]) {
  if (!isFluoriteState(state)) return
  const { calcium, fluoride, solid } = fluoriteIds
  const { commonFluorideMol, dissolvedFluorideFromSolidMol } = state.fluorite
  const rows = [
    { id: solid, label: 'CaF₂(s) · 固相剩余', y: 147, amount: state.amounts[solid] ?? 0, fill: '#8067a4', common: 0 },
    { id: calcium, label: 'Ca²⁺(aq) · 水相钙', y: 249, amount: state.amounts[calcium] ?? 0, fill: '#3c897b', common: 0 },
    { id: fluoride, label: 'F⁻(aq) · 水相氟', y: 351, amount: commonFluorideMol + dissolvedFluorideFromSolidMol, fill: '#579aaf', common: commonFluorideMol },
  ]
  const maximum = Math.max(1e-6, 2 * (state.initial[solid] ?? 0) + commonFluorideMol)
  for (const { id, label: title, y, amount, fill, common } of rows) {
    const whole = amount / maximum
    const known = common / maximum
    label(ctx, title, 300, y - 37, '#173c46', 19)
    if (options) {
      for (let i = 0; i < 8; i++) {
        const at = { x: 160 + i * 40, y }
        const tint = Math.max(0, Math.min(1, whole * 8 - i))
        const original = Math.max(0, Math.min(1, known * 8 - i))
        sphere(ctx, at, 14, { fill: '#ffffff', edge: '#64798c' }, false, .55)
        sphere(ctx, at, 14, { fill, edge: '#355369' }, options.selected === id, tint)
        sphere(ctx, at, 14, { fill: '#d29145', edge: '#855623' }, options.selected === id, original)
        if (tint > 0) hits?.push({ ...at, radius: 16, speciesId: id })
      }
    } else {
      ctx.fillStyle = '#e5ecee'
      ctx.fillRect(144, y - 12, 312, 24)
      ctx.fillStyle = fill
      ctx.fillRect(144, y - 12, 312 * whole, 24)
      ctx.fillStyle = '#d29145'
      ctx.fillRect(144, y - 12, 312 * known, 24)
    }
    label(ctx, (amount * 1e6).toFixed(3) + ' µmol', 300, y + 34, '#244753', 18)
  }
  label(ctx, '橙色表示预存氟，蓝色表示来自固相的氟', 300, 438, '#42576b', 16)
}

function alkalineCellView(ctx: Painter, state: SimulationState, hits?: Pickable[]) {
  if (!isAlkalineZincManganeseState(state)) return
  const { zinc, manganeseDioxide, zincOxide, manganeseOxyhydroxide } = alkalineZincManganeseSpecies
  const data = state.carrierLedger
  const anodeX = 164
  const cathodeX = 436
  const fade = state.endpoint > 0 ? .28 + .72 * state.fraction : .28
  line(ctx, [{ x: anodeX, y: 153 }, { x: anodeX, y: 116 }, { x: cathodeX, y: 116 }, { x: cathodeX, y: 153 }], '#365a8f', 4, fade)
  line(ctx, [{ x: cathodeX - 23, y: 107 }, { x: cathodeX, y: 116 }, { x: cathodeX - 23, y: 125 }], '#365a8f', 4, fade)
  label(ctx, '外电路 · e⁻ 向右', 300, 88, '#31588c', 19)
  line(ctx, [{ x: cathodeX, y: 314 }, { x: anodeX, y: 314 }], '#25816f', 4, fade)
  line(ctx, [{ x: anodeX + 23, y: 305 }, { x: anodeX, y: 314 }, { x: anodeX + 23, y: 323 }], '#25816f', 4, fade)
  label(ctx, '水相记账 · OH⁻ 向左', 300, 347, '#24685a', 18)
  const sides = [
    { x: anodeX, label: '负极 · Zn → ZnO', initial: zinc, product: zincOxide, water: data.waterMol.anodeProduced, detail: '产水' },
    { x: cathodeX, label: '正极 · MnO₂ → MnOOH', initial: manganeseDioxide, product: manganeseOxyhydroxide, water: data.waterMol.cathodeConsumed, detail: '耗水' },
  ]
  for (const { x, label: name, initial, product, water, detail } of sides) {
    ctx.fillStyle = '#edf4f5'
    ctx.beginPath()
    ctx.roundRect(x - 119, 163, 238, 132, 10)
    ctx.fill()
    label(ctx, name, x, 186, '#244753', 16)
    const amounts = [state.amounts[initial] ?? 0, state.amounts[product] ?? 0]
    const formulas = [initial === zinc ? 'Zn' : 'MnO₂', product === zincOxide ? 'ZnO' : 'MnOOH']
    for (const [index, value] of amounts.entries()) {
      const at = { x: x + (index === 0 ? -53 : 53), y: 232 }
      sphere(ctx, at, 22, { fill: index === 0 ? '#7395ae' : '#74a98f', edge: '#46616c' }, false, value > 0 ? 1 : .24)
      label(ctx, formulas[index]!, at.x, at.y, '#173941', 12)
      if (hits && value > 0) hits.push({ ...at, radius: 25, speciesId: index === 0 ? initial : product })
      label(ctx, (value * 1e6).toFixed(2) + ' µmol', at.x, 272, '#244753', 13)
    }
    label(ctx, detail + ' ' + (water * 1e6).toFixed(2) + ' µmol', x, 390, '#244753', 17)
  }
  label(ctx, '颜色与连线示意净计量方向', 300, 442, '#496772', 16)
}

function magnesiumHydroxideView(ctx: Painter, state: SimulationState, micro: boolean) {
  if (!isMagnesiumHydroxideAmmoniumState(state)) return
  const detail = state.magnesiumHydroxideAmmonium
  const solid = state.amounts['magnesium-hydroxide'] ?? 0
  const amount = (mol: number) => (mol * 1e6).toFixed(3) + ' µmol'
  if (!micro) {
    const height = solid * 1e6 / 4 * 54
    vessel(ctx, 140, 115, 320, 235, '#deedf0', 0)
    if (height > 0) {
      ctx.fillStyle = '#778c9c'
      ctx.fillRect(160, 331 - height, 280, height)
    }
    label(ctx, 'pH ' + detail.ph.toFixed(2), 300, 237, '#244753', 23)
    label(ctx, '剩余 Mg(OH)₂  ' + amount(solid), 300, 384)
    label(ctx, '固相高度按剩余量示意', 300, 426, '#496772', 15)
    return
  }
  const nitrogen = detail.ammoniaMol + detail.ammoniumMol
  const pools = [
    { name: '剩余 Mg(OH)₂', mol: solid, total: solid + detail.dissolvedMagnesiumMol, color: '#637c90' },
    { name: '溶解 Mg²⁺', mol: detail.dissolvedMagnesiumMol, total: solid + detail.dissolvedMagnesiumMol, color: '#276b9b' },
    { name: 'NH₄⁺', mol: detail.ammoniumMol, total: nitrogen, color: '#23766b' },
    { name: 'NH₃', mol: detail.ammoniaMol, total: nitrogen, color: '#aa562d' },
  ]
  for (const [index, { name, mol, total, color }] of pools.entries()) {
    const y = 132 + index * 75
    label(ctx, name, 135, y)
    ctx.fillStyle = '#e0e9ed'
    ctx.fillRect(220, y - 10, 220, 20)
    ctx.fillStyle = color
    ctx.fillRect(220, y - 10, total > 0 ? 220 * mol / total : 0, 20)
    label(ctx, amount(mol), 510, y, '#244753', 14)
  }
  label(ctx, '每组按投入的镁或总氨分别归一化', 300, 432, '#496772', 15)
}

function ferrousHydroxideView(ctx: Painter, state: SimulationState, micro: boolean) {
  const pools = [
    { name: 'Fe(OH)₂ 固相', id: 'iron-ii-hydroxide', total: state.initial['iron-ii-hydroxide'], color: '#54776e' },
    { name: '理想 Fe(OH)₃', id: 'iron-iii-hydroxide', total: state.initial['iron-ii-hydroxide'], color: '#995d47' },
    { name: '剩余溶解氧', id: 'oxygen', total: state.initial.oxygen, color: '#4a80ba' },
  ]
  for (const [index, { name, id, total = 0, color }] of pools.entries()) {
    const y = 141 + index * 94
    const mol = state.amounts[id] ?? 0
    label(ctx, name, 120, y)
    ctx.fillStyle = '#e0e9ed'
    ctx.fillRect(205, y - 12, 233, 24)
    ctx.fillStyle = color
    ctx.fillRect(205, y - 12, total > 0 ? 233 * mol / total : 0, 24)
    label(ctx, (mol * 1e6).toFixed(3) + ' µmol', 513, y, '#244753', 15)
  }
  label(ctx, micro ? '物种库存示意 · 不表示粒子轨迹' : '固相与溶解氧的计量图 · 颜色仅区分条目', 300, 425, '#496772', 16)
}

function permanganateIronView(ctx: Painter, state: SimulationState, micro: boolean) {
  const rows = micro
    ? [['manganese-ii-ion', '生成 Mn²⁺', state.initial.permanganate],
      ['ferric', '生成 Fe³⁺', state.initial.ferrous], ['proton', '剩余酸当量', state.initial.proton]] as const
    : [['permanganate', '剩余 MnO₄⁻', state.initial.permanganate],
      ['ferrous', '剩余 Fe²⁺', state.initial.ferrous], ['proton', '剩余酸当量', state.initial.proton]] as const
  for (const [index, [id, name, total = 0]] of rows.entries()) {
    const y = 140 + index * 92
    const value = state.amounts[id] ?? 0
    label(ctx, name, 120, y)
    ctx.fillStyle = '#e0e9ed'
    ctx.fillRect(206, y - 12, 230, 24)
    ctx.fillStyle = ['#665589', '#287b70', '#9d592e'][index]!
    ctx.fillRect(206, y - 12, total > 0 ? 230 * value / total : 0, 24)
    label(ctx, (value * 1e6).toFixed(3) + ' µmol', 507, y, '#244753', 15)
  }
  label(ctx, '按初始锰、铁与酸当量分别归一化', 300, 428, '#496772', 15)
}

function ethanolOxidationView(ctx: Painter, state: SimulationState, micro: boolean) {
  const rows = [
    { id: 'ethanol', name: micro ? 'CH₃–CH₂OH · C₂ −1' : '剩余乙醇', max: state.initial.ethanol, color: '#276b9b' },
    { id: 'ethanal', name: micro ? 'CH₃–CHO · C₂ +1' : '生成乙醛', max: state.initial.ethanol, color: '#23766b' },
    { id: 'oxygen', name: '剩余 O₂ 当量', max: state.initial.oxygen, color: '#aa562d' },
  ]
  for (const [index, { id, name, max = 0, color }] of rows.entries()) {
    const y = 140 + index * 92
    const mol = state.amounts[id] ?? 0
    label(ctx, name, 123, y, '#244753', 16)
    ctx.fillStyle = '#e0e9ed'
    ctx.fillRect(222, y - 12, 214, 24)
    ctx.fillStyle = color
    ctx.fillRect(222, y - 12, max > 0 ? 214 * mol / max : 0, 24)
    label(ctx, (mol * 1e6).toFixed(3) + ' µmol', 508, y, '#244753', 15)
  }
  label(ctx, micro ? 'C₂ 是与氧相连的碳 · 甲基碳氧化数不变' : '指定乙醛通道 · 库存按初始投料归一化', 300, 420, '#496772', 15)
}

function aceticAcidDilutionView(ctx: Painter, state: SimulationState, micro: boolean) {
  if (!isAceticAcidDilutionState(state)) return
  const point = state.aceticDilution
  if (!micro) {
    const fill = 216 * point.volumeL / .05
    ctx.fillStyle = '#dcebf0'
    ctx.fillRect(169, 332 - fill, 262, fill)
    line(ctx, [{ x: 168, y: 108 }, { x: 168, y: 332 }, { x: 432, y: 332 }, { x: 432, y: 108 }], '#567787', 2)
    label(ctx, (point.volumeL * 1000).toFixed(2) + ' mL', 300, 365)
    label(ctx, '计算 pH ' + point.pH.toFixed(3), 300, 410, '#244753', 20)
    return
  }
  const ratio = point.acetateFraction
  ctx.fillStyle = '#dce8ed'
  ctx.fillRect(118, 182, 364, 30)
  if (ratio !== null) {
    ctx.fillStyle = '#478d85'
    ctx.fillRect(118, 182, 364 * ratio, 30)
    ctx.fillStyle = '#9a6b48'
    ctx.fillRect(118 + 364 * ratio, 182, 364 * (1 - ratio), 30)
  }
  label(ctx, '乙酸根占酸族比例', 300, 136, '#244753', 20)
  label(ctx, ratio === null ? '未投入酸族' : (ratio * 100).toFixed(2) + '%', 300, 252)
  label(ctx, '乙酸根浓度  ' + point.acetateConcentration.toExponential(3) + ' mol/L', 300, 324)
  label(ctx, '绿色为乙酸根，棕色为未电离乙酸', 300, 409, '#496772', 15)
}

function phosphateTitrationView(ctx: Painter, state: SimulationState, micro: boolean) {
  if (!isPhosphateTitrationState(state)) return
  const point = state.phosphateTitration
  if (!micro) {
    const [maxMmolPerLiter, maxEquivalents] = phosphateTitrationLimits
    const maxVolume = phosphateInitialVolumeMl * (1 + maxEquivalents * maxMmolPerLiter / (1000 * phosphateTitrantMolarity))
    const fillHeight = 220 * point.mixedVolumeMl / maxVolume
    ctx.fillStyle = '#dcebf0'
    ctx.fillRect(169, 332 - fillHeight, 262, fillHeight)
    line(ctx, [{ x: 168, y: 106 }, { x: 168, y: 332 }, { x: 432, y: 332 }, { x: 432, y: 106 }], '#567787', 2)
    label(ctx, 'NaOH ' + point.baseVolume.toFixed(2) + ' mL', 300, 365)
    label(ctx, '计算 pH ' + point.pH.toFixed(3), 300, 410)
    return
  }
  phosphateSpecies.forEach((formula, index) => {
    const fraction = point.total > 0 ? point.fractions[index]! : 0
    const y = 140 + index * 64
    label(ctx, formula, 113, y)
    ctx.fillStyle = '#e0e9ed'
    ctx.fillRect(181, y - 12, 259, 24)
    ctx.fillStyle = ['#96532f', '#356486', '#338073', '#715384'][index]!
    ctx.fillRect(181, y - 12, 259 * fraction, 24)
    label(ctx, point.total > 0 ? (100 * fraction).toFixed(1) + '%' : '—', 505, y)
  })
  label(ctx, '每一帧为独立平衡 · 条长表示总磷比例', 300, 413, '#496772', 15)
}

function esterAdditionView(ctx: Painter, state: SimulationState, micro: boolean) {
  if (!isEsterAdditionState(state)) return
  const point = state.esterAddition
  const total = Object.values(point.mixed).reduce((sum, amount) => sum + amount, 0)
  if (!micro) {
    const fillHeight = 180 * total / (8 + esterAdditionLimits[0] + esterAdditionLimits[1])
    ctx.fillStyle = '#dcebf0'
    ctx.fillRect(176, 305 - fillHeight, 248, fillHeight)
    line(ctx, [{ x: 175, y: 113 }, { x: 175, y: 305 }, { x: 425, y: 305 }, { x: 425, y: 113 }], '#567787', 2)
    label(ctx, '混合即刻 Q/K ' + (10 ** point.mixedLogRatio).toFixed(3), 300, 344)
    label(ctx, '液位示意 · 总量 ' + total.toFixed(2) + ' 份', 300, 405, '#496772', 15)
    return
  }
  esterInventoryLabels.forEach(([key, name], index) => {
    const y = 137 + index * 67
    label(ctx, name, 109, y)
    ctx.fillStyle = '#e0e9ed'
    ctx.fillRect(185, y - 12, 248, 24)
    ctx.fillStyle = ['#96532f', '#356486', '#338073', '#715384'][index]!
    ctx.fillRect(185, y - 12, 248 * point.amounts[key] / total, 24)
    label(ctx, point.amounts[key].toFixed(2) + ' 份', 507, y)
  })
  label(ctx, '新平衡 · 条长表示占当前总量的比例', 300, 415, '#496772', 15)
}

function ammoniaBufferDosingView(ctx: Painter, state: SimulationState, micro: boolean) {
  if (!isAmmoniaBufferDosingState(state)) return
  const point = state.ammoniaBufferDosing
  const rows = micro
    ? [{ label: 'NH₃(aq)', value: point.ammoniaMmol }, { label: 'NH₄⁺(aq)', value: point.ammoniumMmol }]
    : [{ label: '缓冲液 pH', value: point.bufferPH }, { label: '纯水 pH', value: point.waterPH }]
  const max = micro ? ammoniaBufferTotalMmol : 14
  for (const [index, row] of rows.entries()) {
    const y = 168 + index * 105
    label(ctx, row.label, 106, y)
    ctx.fillStyle = '#e0e9ed'
    ctx.fillRect(188, y - 12, 240, 24)
    ctx.fillStyle = index === 0 ? '#356486' : '#9a603a'
    ctx.fillRect(188, y - 12, 240 * Math.min(1, Math.max(0, row.value / max)), 24)
    label(ctx, row.value.toFixed(3) + (micro ? ' mmol' : ''), 503, y)
  }
  label(ctx, micro ? '总氨 5 mmol · 条长表示份额' : '计算 pH · 刻度 0–14', 300, 395, '#496772', 15)
}

function weakAcidTitrationView(ctx: Painter, state: SimulationState, micro: boolean) {
  if (!isWeakAcidTitrationState(state)) return
  const sample = state.weakAcidTitration
  if (!micro) {
    const maxVolume = weakTitrationInitialMl + weakTitrationLimits[0] * weakTitrationLimits[1] / weakTitrationNaohMolarity
    const fillHeight = 213 * sample.mixedVolumeL * 1000 / maxVolume
    ctx.fillStyle = '#dcebf0'
    ctx.fillRect(169, 332 - fillHeight, 262, fillHeight)
    line(ctx, [{ x: 168, y: 110 }, { x: 168, y: 332 }, { x: 432, y: 332 }, { x: 432, y: 110 }], '#567787', 2)
    label(ctx, 'NaOH ' + sample.addedMl.toFixed(2) + ' mL', 300, 369)
    label(ctx, '计算 pH ' + sample.pH.toFixed(3), 300, 411)
    return
  }
  const total = sample.acidMmol + sample.acetateMmol
  const rows = [{ name: '乙酸', amount: sample.acidMmol, color: '#96532f' },
    { name: '乙酸根', amount: sample.acetateMmol, color: '#338073' }]
  for (const [index, row] of rows.entries()) {
    const y = 168 + index * 98
    label(ctx, row.name, 103, y)
    ctx.fillStyle = '#e0e9ed'
    ctx.fillRect(170, y - 12, 265, 24)
    ctx.fillStyle = row.color
    ctx.fillRect(170, y - 12, total > 0 ? 265 * row.amount / total : 0, 24)
    label(ctx, row.amount.toFixed(3) + ' mmol', 510, y)
  }
  label(ctx, '游离 OH⁻  ' + sample.freeHydroxideMolarity.toExponential(3) + ' mol/L', 300, 397, '#496772', 15)
}

function limewaterCarbonSweepView(ctx: Painter, state: SimulationState, micro: boolean) {
  if (!isLimewaterCarbonSweepState(state)) return
  const sample = state.limewaterCarbonSweep
  if (!micro) {
    ctx.fillStyle = '#dcebf0'
    ctx.fillRect(168, 148, 264, 191)
    const layer = 85 * sample.solid * 1000 / limewaterSweepLimits[0]
    ctx.fillStyle = '#faf6e4'
    ctx.fillRect(169, 338 - layer, 262, layer)
    line(ctx, [{ x: 167, y: 132 }, { x: 167, y: 339 }, { x: 433, y: 339 }, { x: 433, y: 132 }], '#567787', 2)
    label(ctx, '投碳 ' + sample.carbonMmolPerL.toFixed(2) + ' mmol/L', 300, 101)
    label(ctx, '固相 ' + (sample.solid * 1000).toFixed(3) + ' mmol/L', 300, 369)
    label(ctx, '固相图层示意 · pH ' + sample.pH.toFixed(3), 300, 414, '#496772', 15)
    return
  }
  const totalC = sample.carbonMmolPerL / 1000
  const rows = [
    { name: '固相钙', amount: sample.solid, total: sample.totalCalcium, color: '#956832' },
    { name: '溶解钙', amount: sample.calcium, total: sample.totalCalcium, color: '#356486' },
    { name: '水相 HCO₃⁻', amount: sample.bicarbonate, total: totalC, color: '#338073' },
  ]
  for (const [index, row] of rows.entries()) {
    const y = 140 + index * 89
    label(ctx, row.name, 107, y)
    ctx.fillStyle = '#e0e9ed'
    ctx.fillRect(186, y - 12, 238, 24)
    ctx.fillStyle = row.color
    ctx.fillRect(186, y - 12, row.total > 0 ? 238 * row.amount / row.total : 0, 24)
    label(ctx, (row.amount * 1000).toFixed(2) + ' mmol/L', 510, y, '#244753', 14)
  }
  label(ctx, '按总钙或总投碳分别归一化', 300, 414, '#496772', 15)
}

function displacementView(ctx: Painter, pair: DisplacementPair, state: SimulationState, micro: boolean) {
  const p = displacementInventory(pair, state)
  const copper = '#ac5830', iron = '#586878', silver = '#99aab6'
  const base = pair.valence === 2 ? iron : copper
  const product = pair.valence === 2 ? copper : silver
  if (!micro) {
    ctx.fillStyle = '#e4f3f6'
    ctx.fillRect(126, 157, 348, 179)
    ctx.fillStyle = 'rgba(50,146,204,' + (state.amounts.cupric ?? 0) / 5 + ')'
    ctx.fillRect(126, 157, 348, 179)
    line(ctx, [{ x: 126, y: 125 }, { x: 126, y: 336 }, { x: 474, y: 336 }, { x: 474, y: 125 }], '#567787', 2)
    ctx.fillStyle = base
    ctx.fillRect(170, 335 - p.metal * 38, 114, p.metal * 38)
    ctx.fillStyle = product
    ctx.fillRect(316, 335 - p.deposit * 38, 114, p.deposit * 38)
    label(ctx, pair.labels[0] + ' 剩余', 227, 365)
    label(ctx, pair.labels[3] + ' 析出', 373, 365)
    label(ctx, '固体按物质的量分列 · 蓝色示意 Cu²⁺', 300, 403)
    return
  }
  label(ctx, '水相阳离子 · 每个圆代表 0.25 mol', 300, 95)
  for (const [row, n] of [p.ion, p.released].entries()) {
    const y = 160 + row * 100
    label(ctx, pair.labels[row + 1] ?? '', 90, y + 15)
    for (let i = 0; i < Math.ceil(4 * n); i++) {
      ctx.beginPath()
      ctx.arc(170 + 38 * (i % 8), y + 34 * Math.floor(i / 8), 13 * Math.sqrt(Math.min(1, 4 * n - i)), 0, Math.PI * 2)
      ctx.fillStyle = row ? base : product
      ctx.fill()
    }
  }
  label(ctx, '正电荷量 ' + p.positive.toFixed(2) + ' mol e', 300, 366)
  label(ctx, '余量按圆面积表示 · 未画旁观离子', 300, 409)
}

function amineView(ctx: Painter, { amine: p }: AmineFrame, micro: boolean) {
  if (micro) {
    label(ctx, '胺族的质子化比例', 300, 112)
    if (p.fraction === null) {
      label(ctx, '当前无胺', 300, 230)
      return
    }
    ctx.fillStyle = '#256c81'
    ctx.fillRect(80, 195, 440, 64)
    ctx.fillStyle = '#b36028'
    ctx.fillRect(80, 195, 440 * p.fraction, 64)
    label(ctx, 'BH⁺  ' + (p.fraction * 100).toFixed(4) + '%', 180, 303, '#994914')
    label(ctx, 'B  ' + ((1 - p.fraction) * 100).toFixed(4) + '%', 425, 303, '#256c81')
    label(ctx, 'B + H₂O ⇌ BH⁺ + OH⁻', 300, 376)
    return
  }
  label(ctx, amines[p.kind].label + '  ' + p.dose.toFixed(2), 300, 108)
  label(ctx, 'pH  ' + p.pH.toFixed(4), 300, 182, '#20556a', 29)
  line(ctx, [{ x: 90, y: 245 }, { x: 510, y: 245 }], '#486979', 3)
  for (const tick of [0, 7, 14]) label(ctx, String(tick), 90 + 30 * tick, 279)
  ctx.fillStyle = '#af5222'
  ctx.fillRect(87 + p.pH * 30, 220, 6, 37)
  label(ctx, '溶液体积 ' + (p.volume * 1000).toFixed(2) + ' mL', 300, 335)
  label(ctx, '25 °C · 每帧独立平衡', 300, 398)
}

function hydrationView(ctx: Painter, state: SimulationState, micro: boolean) {
  if (!isHydrationFrame(state)) return
  const p = state.hydration
  if (micro) {
    label(ctx, '晶格与水合离子 · 路径示意', 300, 88)
    ctx.save()
    ctx.translate(-35, 84)
    ctx.scale(.59, .59)
    paintLattice(ctx, p.ions, '', true)
    ctx.restore()
    if (p.saltG) {
      ctx.save()
      ctx.translate(-410, -36)
      paintOrientation(ctx, 'Na⁺', 587)
      paintOrientation(ctx, 'Cl⁻', 833)
      ctx.restore()
    }
    return
  }
  const solid = 65 * p.solidG / 4
  ctx.fillStyle = '#cfeaf3'
  ctx.fillRect(155, 210 - p.waterG, 290, 130 + p.waterG)
  ctx.fillStyle = '#fffdf6'
  ctx.fillRect(155, 340 - solid, 290, solid)
  line(ctx, [{ x: 155, y: 95 }, { x: 155, y: 340 }, { x: 445, y: 340 }, { x: 445, y: 95 }], '#567787', 2)
  label(ctx, '水 ' + p.waterG.toFixed(2) + ' g', 300, 172)
  label(ctx, '已溶 ' + p.dissolvedG.toFixed(3) + ' g', 300, 241)
  label(ctx, '剩余食盐 ' + p.solidG.toFixed(3) + ' g', 300, 379)
  label(ctx, '液面和固体厚度为示意', 300, 413, '#496772', 15)
}

function aluminumAmphotericSweepView(ctx: Painter, state: SimulationState, micro: boolean) {
  if (!isAluminumAmphotericSweepState(state)) return
  const point = state.aluminumAmphoteric
  if (!micro) {
    ctx.fillStyle = '#dcebf0'
    ctx.fillRect(169, 144, 262, 189)
    const layer = 76 * point.solidAluminum / point.aluminumMmol
    ctx.fillStyle = '#faf7ed'
    ctx.fillRect(169, 332 - layer, 262, layer)
    line(ctx, [{ x: 168, y: 131 }, { x: 168, y: 333 }, { x: 432, y: 333 }, { x: 432, y: 131 }], '#567787', 2)
    label(ctx, '累计酸 ' + point.acidMmol.toFixed(2) + ' · 碱 ' + point.baseMmol.toFixed(2) + ' mmol', 300, 102)
    label(ctx, '固相 ' + point.solidAluminum.toFixed(3) + ' mmol', 300, 372)
    label(ctx, '固相图层示意', 300, 413, '#496772', 15)
    return
  }
  const rows = [
    { name: '固相', amount: point.solidAluminum, color: '#956832' },
    { name: '酸侧 Al³⁺', amount: point.acidAluminum, color: '#356486' },
    { name: '碱侧 [Al(OH)₄]⁻', amount: point.alkalineAluminum, color: '#338073' },
  ]
  for (const [index, row] of rows.entries()) {
    const y = 144 + index * 89
    label(ctx, row.name, 103, y, '#244753', 14)
    ctx.fillStyle = '#e0e9ed'
    ctx.fillRect(192, y - 12, 232, 24)
    ctx.fillStyle = row.color
    ctx.fillRect(192, y - 12, 232 * row.amount / point.aluminumMmol, 24)
    label(ctx, row.amount.toFixed(3) + ' mmol', 507, y, '#244753', 15)
  }
  label(ctx, '各条按同一份总铝归一化', 300, 413, '#496772', 15)
}

// Only illustrate phases explicitly supplied in the equation. No prediction of
// solubility, colour, bubble count, particle trajectories or reaction rate.
function indicatorInset(ctx:Painter, time:number, y:number) {
  const ref=indicatorReference(time)
  label(ctx,'独立滴定参照 · NaOH '+ref.volume.toFixed(2)+' mL',300,y,'#265a66',19)
  ctx.fillStyle=ref.color
  ctx.beginPath()
  ctx.roundRect(142,y+24,316,58,16)
  ctx.fill()
  ctx.strokeStyle='#647a9180'
  ctx.lineWidth=1
  ctx.stroke()
  label(ctx,'酚酞 · '+ref.label+'    pH '+ref.ph.toFixed(2),300,y+53,ref.ph>10?'white':'#193945',20)
}

function phaseIllustration(ctx: Painter, scene: Flagship, state: SimulationState, time: number) {
  const plan = story(scene)
  const p = state.endpoint > 0 ? state.fraction : 0
  const noise = (i:number) => .5 + .5*Math.sin(31.14*i + Math.cos(17*i)*34)
  const amount = (t:typeof plan.left[number]) => Math.max(0,state.amounts[t.speciesId] ?? 0)
  const ratio = (t:typeof plan.left[number]) => amount(t)/Math.max(.00001,state.initial[t.speciesId] || t.coefficient*state.endpoint)
  const all = [...plan.left,...plan.right]
  const ink = all.filter(t=>t.ink)
  if(hasIndicatorReference(scene)) {
    indicatorInset(ctx,state.time,130)
    label(ctx,'独立滴定示例 · 25 °C · 非本式投料 pH',300,350)
    label(ctx,'以等浓度 NaOH 滴定 25 mL 0.1 mol/L HCl',300,383)
    label(ctx,'酚酞变色区间 8.2–10.0 · IUPAC 表 6.1-1',300,417)
    return true
  }
  const gas = plan.gas.reduce((n,t)=>n+amount(t),0)
  const solids = all.filter(t=>t.phase==='s')
  if(!plan.wet && !solids.length) return false
  ctx.save()
  const glass = ctx.createLinearGradient(96,0,504,0)
  for(const [x,c] of [[0,'#9dbbca66'],[.06,'#ffffffcc'],[.16,'#cbe0ed44'],[.79,'#def8ff22'],[.96,'#91b8c555'],[1,'#ffffff']] as const) glass.addColorStop(x,c)
  ctx.fillStyle = glass
  ctx.beginPath()
  ctx.roundRect(96,84,408,282,20)
  ctx.fill()
  vessel(ctx,96,84,408,282,plan.wet?'#dceff3':'#00000000',time)
  if(plan.wet) {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(101,191,398,172,[0,0,16,16])
    ctx.clip()
    for(const t of ink) {
      const intensity = Math.min(1,ratio(t))
      const layer = ctx.createRadialGradient(234+63*Math.sin(time*5),224,1,290,254,295)
      layer.addColorStop(0,t.ink!)
      layer.addColorStop(1,t.ink!+'90')
      ctx.globalAlpha = 1-Math.exp(-2.1*intensity)
      ctx.fillStyle = layer
      ctx.fillRect(101,191,398,172)
    }
    ctx.restore()
    ctx.fillStyle='#ffffff59'
    ctx.beginPath()
    ctx.ellipse(300,191,197,7,0,0,Math.PI*2)
    ctx.fill()
  }
  for(const [j,t] of solids.entries()){
    const deposit=plan.deposit && plan.solid[0]===t
    if(!deposit) {
      const w=330/solids.length
      const grain=ctx.createLinearGradient(0,290,0,360)
      grain.addColorStop(0,'#b6c8d2')
      grain.addColorStop(.48,'#91aab7')
      grain.addColorStop(1,'#536876')
      ctx.fillStyle=grain
      const h=64*Math.sqrt(ratio(t))
      ctx.beginPath()
      ctx.moveTo(135+j*w,359)
      for(let k=0;k<=46;k++) ctx.lineTo(135+j*w+(w-6)*k/46,359-h*(.65+.3*Math.sin(Math.PI*k/46)+.12*noise(k)))
      ctx.lineTo(135+j*w+w-6,359)
      ctx.closePath()
      ctx.fill()
      if(h>8)for(let k=0;k<56;k++){
        const size=Math.min(2.5,h/6)
        sphere(ctx,{x:141+j*w+(w-18)*noise(k*3),y:357-h*(.14+.43*noise(k*4))},size,styles.gray!,false,.4)
      }
      label(ctx,t.displayFormula??t.formula,135+j*w+w/2,164,'#36515d',17,w)
      continue
    }
    for(let i=0;i<166;i++){
      const age=(p-.73*noise(i+55))/.27
      if(age<=0)continue
      const fall=smooth(age)
      const x=300+(noise(i+800)-.5)*(140+209*fall)+12*(1-fall)*Math.sin(time*16+i)
      const y=blend(214+noise(i)*77,342+noise(i+7)*12,fall)
      sphere(ctx,{x,y},(3+noise(i+44)*4)*smooth(age*6),{fill:plan.solidInk!,edge:'#69849888'},false,.86)
    }
  }
  if(gas>0) {
    const count=Math.ceil(18+56*(1-Math.exp(-plan.gas.reduce((n,t)=>n+t.coefficient*state.endpoint,0))))
    for(let i=0;i<count;i++){
      const age=(p-.78*(i+.8*noise(i+13))/count)/(.14+.08*noise(i))
      if(age<=0||age>=1)continue
      const r=(4+7*noise(80+i))*smooth(age*5)
      const x=300+160*Math.sin(i*33.84)+12*Math.sin(i+age*7)
      const y=blend(325-54*noise(i+45),plan.wet?176:85,age**1.25)
      const alpha=smooth((1-age)*7)
      sphere(ctx,{x,y},r,{fill:'#ffffff70',edge:'#4e90a7'},false,alpha)
      sphere(ctx,{x:x-r*.32,y:y-r*.36},r*.23,styles.white!,false,alpha)
      if(age<.48 && i%3===0) sphere(ctx,{x:x+r*(2-4*age),y:y+r},r*.51,styles.white!,false,alpha*smooth((.48-age)*8))
    }
  }
  line(ctx,[{x:90,y:83},{x:510,y:83}],'#7195a5',3)
  line(ctx,[{x:119,y:97},{x:119,y:339}],'#ffffff',6,.62)
  ctx.restore()
  const info = [plan.gas.length ? plan.gas.map(t=>t.displayFormula).join('、')+' ↑ '+Number(gas.toPrecision(3))+' mol':'',
    plan.deposit? plan.solid[0]!.displayFormula+' · 沉淀示意':solids.length?'固相存量示意':'',
    ...ink.map(t=>t.displayFormula+' '+Number(amount(t).toPrecision(3))+' mol')].filter(Boolean)
  label(ctx,info.join('   ')||'水溶液 · 不推断可见现象',300,401,'#18675c',20,538)
  label(ctx,plan.wet?'稀溶液示意 · 不预测实际颜色、速率或平衡':'相态按输入 · 非真实速率或装置',300,436,'#466875',16)
  return true
}
function macroscopic(ctx: Painter, flagship: Flagship, state: SimulationState, options: DrawOptions) {
  const t = options.reduced ? 0 : state.time
  const fraction = state.endpoint > 0 ? state.fraction : 0
  if (flagship.kind === 'net-model') {
    if (phaseIllustration(ctx, flagship, state, t)) return
    const { reactants, products } = flagship.reaction
    const terms = [...reactants, ...products]
    const max = Math.max(.001, ...Object.values(state.initial), ...products.map(p => p.coefficient * state.endpoint))
    const gap = 300 / terms.length
    terms.forEach((term, i) => {
      const y = 90 + gap * (i + .5)
      const amount = state.amounts[term.speciesId] ?? 0
      const color = i < reactants.length ? '#346597' : '#097968'
      label(ctx, (term.displayFormula ?? term.formula) + (term.phase ? '(' + term.phase + ')' : ''), 96, y, color, 18, 148)
      line(ctx, [{ x: 188, y }, { x: 454, y }], '#dbe8e8', 15)
      if (amount > 0) line(ctx, [{ x: 188, y }, { x: 188 + 266 * amount / max, y }], color, 15)
      label(ctx, Number(amount.toPrecision(4)) + ' mol', 525, y, color, 16)
    })
    label(ctx, '理论计量变化 · 不预测反应速率和实际现象', 300, 429, '#466875', 16)
    return
  }
  if (flagship.kind === 'calcite-mass') { calcitePhaseMassView(ctx, state); return }
  if (flagship.kind === 'silver-exchange') { silverExchangeVessel(ctx, state); return }
  if (flagship.kind === 'barium-sulfate-phase') { bariumSulfatePhaseView(ctx, state); return }
  if (flagship.kind === 'fluorite-phase') { fluoriteView(ctx, state); return }
  if (flagship.kind === 'ferrous-hydroxide-oxidation') { ferrousHydroxideView(ctx, state, false); return }
  if (flagship.kind === 'acidic-permanganate-iron') { permanganateIronView(ctx, state, false); return }
  if (flagship.kind === 'ethanol-to-ethanal') { ethanolOxidationView(ctx, state, false); return }
  if (flagship.kind === 'acetic-acid-dilution') { aceticAcidDilutionView(ctx, state, false); return }
  if (flagship.kind === 'phosphate-titration') { phosphateTitrationView(ctx, state, false); return }
  if (flagship.kind === 'ester-addition') { esterAdditionView(ctx, state, false); return }
  if (flagship.kind === 'ammonia-buffer-dosing') { ammoniaBufferDosingView(ctx, state, false); return }
  if (flagship.kind === 'weak-acid-titration') { weakAcidTitrationView(ctx, state, false); return }
  if (flagship.kind === 'limewater-carbon-sweep') { limewaterCarbonSweepView(ctx, state, false); return }
  const pair = displacementPair(flagship.kind)
  if (pair) { displacementView(ctx, pair, state, false); return }
  if (hasAmine(state)) { amineView(ctx, state, false); return }
  if (flagship.kind === 'nacl-hydration') { hydrationView(ctx, state, false); return }
  if (flagship.kind === 'aluminum-amphoteric-sweep') { aluminumAmphotericSweepView(ctx, state, false); return }
  if (flagship.kind === 'magnesium-hydroxide-ammonium') { magnesiumHydroxideView(ctx, state, false); return }
  if (flagship.kind === 'alkaline-zinc-manganese-carrier') { alkalineCellView(ctx, state); return }
  if (flagship.kind === 'galvanic') { galvanic(ctx, state, options.reduced); return }
  if (flagship.kind === 'water-mapping') {
    const water = state.amounts.water ?? 0
    const fillHeight = 112 * Math.min(1, water / 4)
    ctx.strokeStyle = '#6e8f9b'
    ctx.lineWidth = 2
    ctx.strokeRect(154, 135, 292, 246)
    if (fillHeight) {
      ctx.fillStyle = '#8bccd6'
      ctx.fillRect(155, 380 - fillHeight, 290, fillHeight)
      wave(ctx, 155, 380 - fillHeight, 290, options.reduced ? 0 : state.time * 10, Math.min(2, fillHeight / 2))
    }
    label(ctx, '按当前计量产水量绘制的示意液面', 300, 409)
    label(ctx, '未建模燃烧或冷凝过程', 300, 438, '#426772', 14)
    return
  }
  if (flagship.kind === 'ammonia-equilibrium') {
    const initial = (state.initial.nitrogen ?? 0) + (state.initial.hydrogen ?? 0)
    const total = (state.amounts.nitrogen ?? 0) + (state.amounts.hydrogen ?? 0) + (state.amounts.ammonia ?? 0)
    ctx.fillStyle = '#e7f2f3'
    ctx.strokeStyle = '#6e8f9b'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.roundRect(113, 129, 374, 242, 24)
    ctx.fill()
    ctx.stroke()
    label(ctx, '封闭气相 · 体积固定', 300, 192, '#173c46', 22)
    label(ctx, '气体总量 ' + total.toFixed(3) + ' mol', 300, 240, '#173c46', 18)
    line(ctx, [{ x: 176, y: 289 }, { x: 424, y: 289 }], '#adc6c9', 9)
    if (initial > 0 && total > 0) line(ctx, [{ x: 176, y: 289 }, { x: 176 + 248 * total / initial, y: 289 }], '#2c807d', 9)
    label(ctx, '横条表示现有气体总量占初始总量的比例', 300, 415, '#426772', 15)
    return
  }
  if (flagship.kind === 'equilibrium') {
    const initial = state.initial['nitrogen-dioxide'] || 1
    const fractionNO2 = (state.amounts['nitrogen-dioxide'] ?? initial) / initial
    const color = 'rgba(163, 77, 50,' + (.09 + Math.max(0, fractionNO2) * .55) + ')'
    ctx.fillStyle = color
    ctx.strokeStyle = '#668b95'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.roundRect(155, 129, 290, 260, 32)
    ctx.fill(); ctx.stroke()
    line(ctx, [{ x: 191, y: 149 }, { x: 190, y: 352 }], '#fff4e4', 5, .52)
    label(ctx, '固定体积气室 · 定性颜色', 300, 426)
    return
  }
  if (flagship.kind === 'bond-mapping') {
    ctx.strokeStyle = '#6b9299'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.roundRect(98, 159, 400, 145, 32); ctx.stroke()
    line(ctx, [{ x: 69, y: 230 }, { x: 169, y: 230 }], '#40847a', 5)
    line(ctx, [{ x: 431, y: 230 }, { x: 533, y: 230 }], '#40847a', 5)
    label(ctx, '乙烯 + 氢气', 162, 122)
    label(ctx, '乙烷', 441, 122)
    line(ctx, [{ x: 179, y: 230 }, { x: 414, y: 230 }], '#7e9e9a', 2)
    label(ctx, '概念反应区', 300, 264)
    if (fraction > 0) sphere(ctx, { x: blend(184, 409, fraction), y: 230 }, 10, styles.aqua!, false)
    label(ctx, '反应器概念图 · 不含装置与工艺参数', 300, 375)
    return
  }
  if(flagship.kind==='neutralization'){
    indicatorInset(ctx,state.time,78)
    label(ctx,'25 °C · 0.1 M NaOH 滴定 25 mL 0.1 M HCl',300,182)
    vessel(ctx,146,215,308,170,'#dceeea',t)
    label(ctx,'下方为净式计量 · 上方 pH 仅属独立参照',300,418)
    return
  }
  const solution = flagship.kind === 'iron-redox'
    ? 'rgba(172, 120, 61,' + (.31 - fraction * .15) + ')' : '#dceeea'
  vessel(ctx, 146, 145, 308, 240, solution, t)
  if (flagship.kind === 'precipitation') {
    for (let index = 0; index < 34; index += 1) {
      const phase = smooth(fraction * 1.6 - (index % 17) / 26)
      const at = { x: 242 + (index * 41 % 128) + (1 - phase) * Math.sin(index + t * 5) * 55,
        y: blend(246 + index * 31 % 71, 350 + index % 4 * 6, phase) }
      sphere(ctx, at, 3.4 + phase * 2, styles.white!, false, phase)
    }
  }
  if (flagship.kind === 'iron-redox') {
    ctx.fillStyle = '#63777d'
    ctx.fillRect(188, 227, 29 - fraction * 14, 133)
  }
  label(ctx, flagship.kind === 'iron-redox' ? '金属和水溶液 · 颜色为示意' : '局部生成并聚集的固体', 300, 418)
}

function portrait(ctx:Painter, scene:Flagship, state:SimulationState, options:DrawOptions, hits:Pickable[]) {
  const plan=story(scene)
  const p=state.endpoint>0?state.fraction:0
  const t=options.reduced?0:state.time*14
  const palette:Record<string,string>={H:'#f8fbff',O:'#e34840',C:'#344558',N:'#417ed5',Cl:'#69b64e',Br:'#a44231',I:'#814b9f',S:'#edb83a',Cu:'#bf7352'}
  function atom(el:string,pt:Point,r:number,caption:string,selected=false){
    const color=palette[el]??'#329995'
    sphere(ctx,pt,r,{fill:color,edge:'#28425380'},selected)
    const shine=ctx.createRadialGradient(pt.x-r*.34,pt.y-r*.49,0,pt.x,pt.y,r)
    shine.addColorStop(0,'#ffffffa6')
    shine.addColorStop(.55,'#ffffff00')
    shine.addColorStop(1,'#09263644')
    ctx.fillStyle=shine
    ctx.beginPath()
    ctx.arc(pt.x,pt.y,r,0,2*Math.PI)
    ctx.fill()
    if(options.labels && r>=9)label(ctx,caption,pt.x,pt.y+1,['H','S','Cl'].includes(el)?'#133545':'white',Math.min(19,r),r*1.8)
  }
  function bond(a:Point,b:Point,order:number,alpha=1){
    const angle=Math.atan2(b.y-a.y,b.x-a.x)
    for(let k=0;k<order;k++){
      const delta=(k-(order-1)/2)*6
      line(ctx,[a,b].map(v=>({x:v.x-Math.sin(angle)*delta,y:v.y+Math.cos(angle)*delta})),'#466175',4,alpha)
    }
  }
  const map=plan.map
  if(map && state.endpoint>0){
    const u=smooth((p-.18)/.64)
    const pts=map.from.map((a,i)=>({
      x:blend(a.x,map.to[i]!.x,u),y:blend(a.y,map.to[i]!.y,u)+Math.sin(Math.PI*u)*51*Math.sin(i*2.4),
    }))
    // Keep terminal atoms on their unchanged parent instead of pulling a
    // conserved bond across the canvas during a change of orientation.
    for(const [i,a] of map.from.entries()){
      if(a.el!=='H')continue
      const edge=map.before.find(e=>e.a===i||e.b===i)
      if(!edge)continue
      const j=edge.a===i?edge.b:edge.a
      if(map.from[j]!.el==='H'||!map.after.some(e=>e.a===i&&e.b===j||e.a===j&&e.b===i))continue
      const vectors=[map.from,map.to].map(group=>({x:group[i]!.x-group[j]!.x,y:group[i]!.y-group[j]!.y}))
      const start=vectors[0]!, end=vectors[1]!
      const turn=Math.atan2(start.x*end.y-start.y*end.x,start.x*end.x+start.y*end.y)
      const theta=Math.atan2(start.y,start.x)+turn*u
      const r=blend(Math.hypot(start.x,start.y),Math.hypot(end.x,end.y),u)
      pts[i]={x:pts[j]!.x+r*Math.cos(theta),y:pts[j]!.y+r*Math.sin(theta)}
    }
    // Resolve projected overlaps deterministically, including after backwards seeks.
    for(let pass=0;pass<10;pass++) for(const [i,a] of pts.entries())for(const b of pts.slice(i+1)){
      const dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy)
      if(d>=40)continue
      const off=(40-d)/2
      a.x+=off*(d?dx/d:1); b.x-=off*(d?dx/d:1)
      a.y+=off*(d?dy/d:0); b.y-=off*(d?dy/d:0)
    }
    for(const point of pts)point.y=Math.min(368,Math.max(119,point.y))
    for(const [i,edges] of [map.before,map.after].entries()) for(const edge of edges){
      const common=(i?map.before:map.after).find(e=>(e.a===edge.a && e.b===edge.b)||(e.a===edge.b && e.b===edge.a))
      if(common && common.order===edge.order && i) continue
      if(!common||common.order!==edge.order) {
        const emphasis=i?smooth((u-.65)/.35):1-smooth(u/.35)
        line(ctx,[pts[edge.a]!,pts[edge.b]!],i?'#38ab87':'#e9a043',18,.34*emphasis)
      }
      const opacity=common && common.order===edge.order ? 1 : i?smooth((u-.78)/.22):1-smooth(u/.22)
      if(common && common.order!==edge.order && !i && u>0 && u<1)bond(pts[edge.a]!,pts[edge.b]!,Math.min(edge.order,common.order))
      if(opacity>0)bond(pts[edge.a]!,pts[edge.b]!,edge.order,opacity)
    }
    for(const [i,a] of map.from.entries()) atom(a.el,pts[i]!,a.el==='H'?16:20,a.id)
    label(ctx,u===0?'反应前 · 键连接':u===1?'反应后 · 键连接':'按元素对应 · 中间画面不表示物种',300,81,'#177265',19)
    label(ctx,'橙 / 绿标出变化键 · 编号按一组配比示意，非机理',300,430,'#466875',16)
  } else {
    for(const [row,terms] of [plan.left,plan.right].entries()) for(const [i,v] of terms.entries()){
      const width=548/terms.length
      const drift=v.phase==='s'?1:v.phase==='g'?12:6
      const x=26+(i+.5)*width+drift*Math.sin(i*4+t*1.5)
      const y=129+row*183+drift*Math.cos(t*1.3+i)
      const live=state.amounts[v.speciesId]??0
      const capacity=state.initial[v.speciesId]||v.coefficient*state.endpoint
      const scale=Math.min(50,width*.31)*(.5+.5*Math.sqrt(live/Math.max(.00001,capacity)))
      const sel=options.selected===v.speciesId
      hits.push({x,y,radius:scale,speciesId:v.speciesId})
      ctx.save()
      const strength=smooth(live/Math.max(.00001,capacity)*14)
      if(strength<1)ctx.filter='grayscale('+(1-strength)+') opacity('+(.24+.76*strength)+')'
      if(v.mesh){
        const max=Math.max(.6,...v.mesh.atoms.map(([,a,b,c])=>Math.hypot(a,b,c)))
        const angle=.38+.24*Math.sin(t*.45)
        const pts=v.mesh.atoms.map(([,a,b,c])=>({x:x+scale*a/max,y:y+scale*(b*Math.cos(angle)+c*Math.sin(angle))/max}))
        for(const [a,b,n] of v.mesh.bonds)bond(pts[a]!,pts[b]!,n)
        v.mesh.atoms.forEach(([el],j)=>atom(el,pts[j]!,scale*(pts.length===1?.74:el==='H'?.22:.34),el,sel))
      }else{
        ctx.fillStyle=sel?'#ffedbd':row?'#d5eee7':'#dae9f6'
        ctx.beginPath()
        ctx.roundRect(x-width*.39,y-26,width*.78,52,16)
        ctx.fill()
        label(ctx,v.displayFormula??v.formula,x,y,'#234653',24,width*.72)
      }
      ctx.restore()
      if(options.labels)label(ctx,(v.mesh?(v.displayFormula??v.formula)+'  ':'')+Number(live.toPrecision(3))+' mol',26+(i+.5)*width,204+row*183,'#244753',17,width-5)
    }
    label(ctx,'反应物    ↓    生成物',300,237,'#177265',16)
    label(ctx,'构型投影 / 化学式卡片 · 近零时淡显',300,430,'#466875',16)
  }
  line(ctx,[{x:80,y:411},{x:520,y:411}],'#dbe8e8',5)
  if(p)line(ctx,[{x:80,y:411},{x:80+440*p,y:411}],'#15836d',5)
  if(plan.electrons.length)label(ctx,'形式收支 / 每式   '+plan.electrons.join('    '),300,459,'#975124',17,544)
}

function particleView(
  ctx: Painter, flagship: Flagship, state: SimulationState, options: DrawOptions, hits: Pickable[],
) {
  const { reaction, kind } = flagship
  const magnitude = state.endpoint > 0 ? state.fraction : 0
  const termA = reaction.reactants[0]!
  const termB = reaction.reactants[1] ?? termA
  const product = reaction.products[0]!
  if (kind === 'net-model') return portrait(ctx, flagship, state, options, hits)
  const movement = options.reduced ? 0 : state.time * 14
  const count = options.reduced ? 12 : 22
  for (let index = 0; index < count; index += 1) {
    const col = index % 6
    const row = Math.floor(index / 6)
    const event = smooth((magnitude - index / (count + 6) * .66) * 2.6)
    const first = index % 2 === 0
    const term = first ? termA : termB
    if ((state.initial[term.speciesId] ?? 0) === 0) continue
    const consumed = (state.amounts[term.speciesId] ?? 0) / state.initial[term.speciesId]!
    const actual = index % 7 / 7 >= consumed || consumed <= 0 ? event : 0
    const target = { x: 280 + index * 19 % 76, y: kind === 'precipitation' ? 360 + index % 4 * 6 : 222 + index * 29 % 132 }
    const start = { x: 86 + col * 84 + Math.sin(index * 2.7 + movement) * 13,
      y: 107 + row * 78 + Math.cos(index * 2.5 + movement) * 15 }
    const position = { x: blend(start.x, target.x, actual), y: blend(start.y, target.y, actual) }
    const next = kind === 'galvanic' && !first ? reaction.products[1] ?? product : product
    const display = actual >= .56 ? next : term
    if (kind === 'equilibrium' && actual >= .56 && !first) {
      position.x = blend(position.x, 280 + (index - 1) * 19 % 76, actual)
      position.y = blend(position.y, 222 + (index - 1) * 29 % 132, actual)
    }
    const color = first ? styles.blue! : styles.orange!
    const selected = options.selected === display.speciesId
    const outcome = kind === 'precipitation' ? styles.white! : styles.aqua!
    sphere(ctx, position, 13, color, selected, 1 - actual)
    sphere(ctx, position, 13, outcome, selected, actual)
    if ((options.labels || options.contrast) && (index < 8 || selected)) {
      label(ctx, display.displayFormula || display.formula, position.x, position.y - 23, '#25404e', 14)
    }
    hits.push({ ...position, radius: 23, speciesId: display.speciesId })
  }
  label(ctx, kind === 'iron-redox' ? '价态变化的粒子采样示意'
    : kind === 'galvanic' ? '反应粒子采样 · 真实电荷方向见宏观层'
      : '示意粒子采样 · 数量不用于求物质的量', 300, 429, '#466875', 14)
}

function organicView(ctx: Painter, state: SimulationState, options: DrawOptions, hits: Pickable[]) {
  const extent = state.endpoint > 0 ? state.fraction : 0
  const carbons = [{ x: 259, y: 246 }, { x: 342, y: 246 }]
  const attached = [{ x: 204, y: 182 }, { x: 204, y: 302 }, { x: 397, y: 182 }, { x: 397, y: 302 }]
  const incoming = [
    { x: blend(266, 246, extent), y: blend(111, 155, extent) },
    { x: blend(333, 354, extent), y: blend(111, 155, extent) },
  ]
  line(ctx, [{ x: 259, y: 246 + 6 * (1 - extent) }, { x: 342, y: 246 + 6 * (1 - extent) }], '#52727d', 5)
  line(ctx, [{ x: 259, y: 238 }, { x: 342, y: 238 }], '#52727d', 4, 1 - extent)
  attached.forEach((hydrogen, index) => line(ctx, [carbons[index < 2 ? 0 : 1]!, hydrogen], '#668490', 4))
  line(ctx, incoming, '#668490', 4, 1 - extent)
  incoming.forEach((hydrogen, index) => line(ctx, [carbons[index]!, hydrogen], '#1b8d78', 4, extent))
  const existingSpecies = extent < .5 ? 'ethene' : 'ethane'
  const incomingSpecies = extent < .5 ? 'hydrogen' : 'ethane'
  const atom = (point: Point, name: string, radius: number, color: ColorPair, speciesId: string) => {
    sphere(ctx, point, radius, color, options.selected === speciesId)
    label(ctx, name, point.x, point.y, name === 'C' ? '#fff' : '#1d4752', 17)
    hits.push({ ...point, radius: radius + 8, speciesId })
  }
  carbons.forEach((p) => atom(p, 'C', 24, styles.carbon!, existingSpecies))
  attached.forEach((p) => atom(p, 'H', 14, styles.white!, existingSpecies))
  incoming.forEach((p) => atom(p, 'H', 15, styles.orange!, incomingSpecies))
  label(ctx, '2 个 C + 6 个 H · C=C → C–C', 300, 365)
  label(ctx, '橙色氢保留相同原子身份 · 过渡位置是示意', 300, 400, '#426772', 14)
}

const ammoniaCloudGroups = [
  { id: 'nitrogen', formula: 'N₂', color: 'blue' },
  { id: 'hydrogen', formula: 'H₂', color: 'orange' },
  { id: 'ammonia', formula: 'NH₃', color: 'aqua' },
] as const

function ammoniaCloud(ctx: Painter, state: SimulationState, options: DrawOptions, hits: Pickable[]) {
  ammoniaCloudGroups.forEach(({ id, formula, color }, groupIndex) => {
    const origin = 18 + 190 * groupIndex
    const visibleSlots = Math.max(0, (state.amounts[id] ?? 0) * 4)
    const motion = options.reduced ? 0 : state.time * 12
    label(ctx, formula, origin + 93, 108, '#173c46', 22)
    ctx.strokeStyle = '#a9c4ca'
    ctx.lineWidth = 1.2
    ctx.strokeRect(origin + 3, 143, 180, 219)
    for (let index = 0; index < 16; index += 1) {
      const alpha = Math.min(1, visibleSlots - index)
      if (alpha <= .004) break
      const position = {
        x: origin + 24 + index % 4 * 45 + Math.sin(motion + index) * 4,
        y: 173 + Math.floor(index / 4) * 51 + Math.sin(motion + index * 1.7) * 4,
      }
      const selected = options.selected === id
      sphere(ctx, position, 11, styles[color]!, selected, alpha)
      if (alpha > .15) {
        if (options.contrast || (options.labels && (index === 0 || selected))) label(ctx, formula, position.x, position.y, '#173c46', 9)
        hits.push({ ...position, radius: 17, speciesId: id })
      }
    }
  })
  label(ctx, '三种分子按量取样，分栏仅为便于比较', 300, 412, '#426772', 15)
}

const waterAtomLayout = [
  { id: 'H1', element: 'H', start: { x: 148, y: 125 }, end: { x: 121, y: 281 } },
  { id: 'H2', element: 'H', start: { x: 210, y: 125 }, end: { x: 239, y: 281 } },
  { id: 'H3', element: 'H', start: { x: 390, y: 125 }, end: { x: 361, y: 281 } },
  { id: 'H4', element: 'H', start: { x: 452, y: 125 }, end: { x: 479, y: 281 } },
  { id: 'O1', element: 'O', start: { x: 268, y: 240 }, end: { x: 180, y: 234 } },
  { id: 'O2', element: 'O', start: { x: 332, y: 240 }, end: { x: 420, y: 234 } },
] as const

function waterAtomView(ctx: Painter, state: SimulationState, options: DrawOptions, hits: Pickable[]) {
  if (state.endpoint <= 0) {
    label(ctx, '至少一种反应物为零，无法形成水', 300, 230)
    label(ctx, '调整氢气与氧气初始量，查看原子映射', 300, 265, '#426772', 14)
    return
  }
  const fraction = state.fraction
  const points = waterAtomLayout.map(({ start, end }, index) => ({
    x: blend(start.x, end.x, fraction),
    y: blend(start.y, end.y, fraction) + Math.sin(fraction * Math.PI) * (index % 2 ? 15 : -15),
  }))
  const initialBond = 1 - smooth(fraction / .55)
  const finalBond = smooth((fraction - .42) / .58)
  for (const [a, b] of [[0, 1], [2, 3], [4, 5]] as const) line(ctx, [points[a]!, points[b]!], '#526e75', 5, initialBond)
  line(ctx, [points[4]!, points[5]!].map((p) => ({ x: p.x, y: p.y + 6 })), '#526e75', 3, initialBond)
  for (const [a, b] of [[0, 4], [1, 4], [2, 5], [3, 5]] as const) line(ctx, [points[a]!, points[b]!], '#1b8d78', 5, finalBond)
  waterAtomLayout.forEach(({ id, element }, index) => {
    const oxygen = element === 'O'
    const speciesId = fraction >= .55 ? 'water' : oxygen ? 'oxygen' : 'hydrogen'
    const position = points[index]!
    const radius = oxygen ? 25 : 19
    sphere(ctx, position, radius, oxygen ? styles.brown! : styles.white!, options.selected === speciesId)
    if (options.labels) label(ctx, id, position.x, position.y, oxygen ? '#fff' : '#1d4752', 14)
    hits.push({ ...position, radius: radius + 7, speciesId })
  })
  label(ctx, '4 个氢原子 · 2 个氧原子', 300, 358)
  label(ctx, '一个反应计量单位的映射 · 物质的量和余量见定量层', 300, 399, '#426772', 14)
}

export function drawSimulation(
  canvas: HTMLCanvasElement, flagship: Flagship, state: SimulationState, options: DrawOptions,
): Pickable[] {
  const ctx = canvas.getContext('2d')
  if (!ctx || !canvas.width || !canvas.height) return []
  const hitPoints: Pickable[] = []
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#f1f7f7'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const layers = (options.macro ? 1 : 0) + (options.micro ? 1 : 0)
  if (!layers) {
    label(ctx, '可单独打开宏观或微观层', canvas.width / 2, canvas.height / 2)
    return hitPoints
  }
  const paneWidth = canvas.width / layers
  const scale = Math.min(paneWidth / 600, canvas.height / 475)
  for (let pane = 0; pane < layers; pane += 1) {
    const centerX = paneWidth * (pane + .5)
    const x = centerX - 300 * scale
    const y = (canvas.height - 475 * scale) / 2
    const macro = options.macro && pane === 0
    ctx.save()
    ctx.beginPath()
    ctx.rect(paneWidth * pane, 0, paneWidth, canvas.height)
    ctx.clip()
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    label(ctx, flagship.kind === 'net-model' ? (macro ? '反应示意' : '微观与计量') : macro ? '宏观' : '微观', 300, 45, '#173c46', 24)
    if (macro) {
      macroscopic(ctx, flagship, state, options)
    } else {
      const dragX = options.panX * paneWidth / scale
      const dragY = options.panY * canvas.height / scale
      ctx.translate(300 + dragX, 240 + dragY)
      ctx.scale(options.zoom, options.zoom)
      ctx.translate(-300, -240)
      const hits: Pickable[] = []
      if (flagship.kind === 'ammonia-equilibrium') ammoniaCloud(ctx, state, options, hits)
      else if (flagship.kind === 'water-mapping') waterAtomView(ctx, state, options, hits)
      else if (flagship.kind === 'bond-mapping') organicView(ctx, state, options, hits)
      else if (flagship.kind === 'calcite-mass') calciteAtomLedgerView(ctx, state, options, hits)
      else if (flagship.kind === 'silver-exchange') silverExchangePhaseView(ctx, state, options, hits)
      else if (flagship.kind === 'barium-sulfate-phase') bariumSulfatePhaseView(ctx, state, options, hits)
      else if (flagship.kind === 'fluorite-phase') fluoriteView(ctx, state, options, hits)
      else if (flagship.kind === 'ferrous-hydroxide-oxidation') ferrousHydroxideView(ctx, state, true)
      else if (flagship.kind === 'acidic-permanganate-iron') permanganateIronView(ctx, state, true)
      else if (flagship.kind === 'ethanol-to-ethanal') ethanolOxidationView(ctx, state, true)
      else if (flagship.kind === 'acetic-acid-dilution') aceticAcidDilutionView(ctx, state, true)
      else if (flagship.kind === 'phosphate-titration') phosphateTitrationView(ctx, state, true)
      else if (flagship.kind === 'ester-addition') esterAdditionView(ctx, state, true)
      else if (flagship.kind === 'ammonia-buffer-dosing') ammoniaBufferDosingView(ctx, state, true)
      else if (flagship.kind === 'weak-acid-titration') weakAcidTitrationView(ctx, state, true)
      else if (flagship.kind === 'limewater-carbon-sweep') limewaterCarbonSweepView(ctx, state, true)
      else if (hasAmine(state)) amineView(ctx, state, true)
      else if (flagship.kind === 'nacl-hydration') hydrationView(ctx, state, true)
      else if (flagship.kind === 'aluminum-amphoteric-sweep') aluminumAmphotericSweepView(ctx, state, true)
      else if (flagship.kind === 'magnesium-hydroxide-ammonium') magnesiumHydroxideView(ctx, state, true)
      else if (flagship.kind === 'alkaline-zinc-manganese-carrier') alkalineCellView(ctx, state, hits)
      else {
        const pair = displacementPair(flagship.kind)
        if (pair) displacementView(ctx, pair, state, true)
        else particleView(ctx, flagship, state, options, hits)
      }
      hitPoints.push(...hits.map((hit) => ({
        ...hit,
        x: x + scale * (300 + dragX + (hit.x - 300) * options.zoom),
        y: y + scale * (240 + dragY + (hit.y - 240) * options.zoom),
        radius: hit.radius * scale * options.zoom,
      })))
    }
    ctx.restore()
    if (pane > 0) line(ctx, [{ x: paneWidth * pane, y: 22 }, { x: paneWidth * pane, y: canvas.height - 22 }], '#c7dadb', 1)
  }
  return hitPoints
}
