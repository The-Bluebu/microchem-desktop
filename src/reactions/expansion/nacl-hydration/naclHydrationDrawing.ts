import {
  projectedPosition, waterAroundIon, type HydrationState, type NaClSpecies, type ProjectedIon,
} from './naclHydrationModel'

export const canvasSize = { width: 1080, height: 462 } as const
export const numberLabel = (value: number) => value.toLocaleString('zh-CN', { maximumFractionDigits: 4 })
const colours: Record<NaClSpecies, string> = { 'Na⁺': '#6c4b99', 'Cl⁻': '#198361' }
const neutralInk = '#204450'

function dot(context: CanvasRenderingContext2D, x: number, y: number, radius: number, fill: string) {
  context.fillStyle = fill
  context.beginPath()
  context.arc(x, y, radius, 0, 2 * Math.PI)
  context.fill()
}

function legend(context: CanvasRenderingContext2D, species: NaClSpecies, x: number, y: number) {
  dot(context, x, y - 5, 6, colours[species])
  context.fillStyle = neutralInk
  context.fillText(species, x + 13, y)
}

function waterGlyph(context: CanvasRenderingContext2D, x: number, y: number, species: NaClSpecies,
  angle: number, distance: number, bond: number, scale: number) {
  const { oxygen, hydrogens } = waterAroundIon(species, angle, distance, bond)
  context.save()
  context.translate(x, y)
  context.beginPath()
  context.strokeStyle = '#9a7070'
  context.lineWidth = Math.max(1.2, 2 * scale)
  context.moveTo(hydrogens[0].x, hydrogens[0].y)
  context.lineTo(oxygen.x, oxygen.y)
  context.lineTo(hydrogens[1].x, hydrogens[1].y)
  context.stroke()
  dot(context, oxygen.x, oxygen.y, 4.6 * scale, '#b65752')
  hydrogens.forEach((p) => {
    dot(context, p.x, p.y, 3.3 * scale, '#769bb1')
  })
  context.restore()
}

function paintVessel(context: CanvasRenderingContext2D, state: HydrationState) {
  const fillY = 255 - 100 * state.waterG / 100
  context.fillStyle = '#e2f3f5'
  context.fillRect(32, fillY, 91, 264 - fillY)
  context.strokeStyle = '#6f9c9e'
  context.lineWidth = 1.8
  context.beginPath()
  context.moveTo(30, 146)
  context.lineTo(30, 262)
  context.quadraticCurveTo(30, 267, 36, 267)
  context.lineTo(119, 267)
  context.quadraticCurveTo(125, 267, 125, 263)
  context.lineTo(125, 146)
  context.stroke()
  if (state.solidG > 0) {
    const y = 263 - 23 * Math.sqrt(state.solidG / 30)
    context.fillStyle = '#9688b0'
    context.beginPath()
    context.moveTo(36, 263)
    context.lineTo(53, y + (263 - y) / 2)
    context.lineTo(68, y)
    context.lineTo(83, y + 4 * (263 - y) / 10)
    context.lineTo(102, y + 7 * (263 - y) / 10)
    context.lineTo(117, 263)
    context.fill()
  }
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillStyle = neutralInk
  context.fillText('水 ' + numberLabel(state.waterG) + ' g', 35, 289)
  context.fillText('固盐 ' + numberLabel(state.solidG) + ' g', 35, 311)
}

export function paintLattice(context: CanvasRenderingContext2D, ions: readonly ProjectedIon[], focused: string, showWaters: boolean) {
  const bySite = new Map(ions.map((ion) => [ion.id, ion]))
  context.strokeStyle = '#b2bdc7'
  context.lineWidth = 1
  for (const ion of ions) {
    const p = projectedPosition(ion)
    for (const [layer, row, column] of [[ion.layer + 1, ion.row, ion.column],
      [ion.layer, ion.row + 1, ion.column], [ion.layer, ion.row, ion.column + 1]]) {
      const neighbour = bySite.get('ion-' + layer + '-' + row + '-' + column)
      if (!neighbour) continue
      const q = projectedPosition(neighbour)
      context.globalAlpha = 1 - Math.max(ion.displaced, neighbour.displaced)
      context.beginPath()
      context.moveTo(p.x, p.y)
      context.lineTo(q.x, q.y)
      context.stroke()
    }
  }
  context.globalAlpha = 1
  for (const ion of [...ions].sort((a, b) => b.layer - a.layer)) {
    const { x, y } = projectedPosition(ion)
    const focus = ion.id === focused
    if (focus) {
      context.beginPath()
      context.strokeStyle = '#193c49'
      context.lineWidth = 2
      context.arc(x, y, 12.5, 0, 2 * Math.PI)
      context.stroke()
    }
    dot(context, x, y, 8.5, colours[ion.species])
    if (showWaters && ion.displaced > .25) {
      context.globalAlpha = Math.min(1, (ion.displaced - .25) / .75)
      waterGlyph(context, x, y, ion.species, ion.layer + ion.row + ion.column + .55, 15, 5.7, .61)
      context.globalAlpha = 1
    }
  }
}

export function paintOrientation(context: CanvasRenderingContext2D, species: NaClSpecies, x: number) {
  const y = 384
  dot(context, x, y, 14, colours[species])
  waterGlyph(context, x, y, species, .35, 30, 15, 1.25)
  waterGlyph(context, x, y, species, Math.PI + .35, 30, 15, 1.25)
  context.font = '700 13px "Microsoft YaHei UI", sans-serif'
  context.fillStyle = '#fff'
  context.textAlign = 'center'
  context.fillText(species, x, y + 4)
  context.fillStyle = neutralInk
  context.fillText(species === 'Na⁺' ? 'O δ− 朝向 Na⁺' : 'H δ+ 朝向 Cl⁻', x, y + 35)
  context.textAlign = 'start'
}

export function paintNaclHydration(canvas: HTMLCanvasElement, state: HydrationState, focused: string, showWaters: boolean) {
  const context = canvas.getContext('2d')
  if (!context) return
  context.save()
  context.scale(canvas.width / canvasSize.width, canvas.height / canvasSize.height)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvasSize.width, canvasSize.height)
  context.fillStyle = neutralInk
  context.font = '700 23px "Microsoft YaHei UI", sans-serif'
  context.fillText('NaCl 溶解与水合', 23, 33)
  context.font = '14px "Microsoft YaHei UI", sans-serif'
  context.fillText('25 °C · 已溶 ' + numberLabel(state.dissolvedG) + ' g · 固盐 ' + numberLabel(state.solidG) + ' g · 示意进度 ' + Math.round(state.progress * 100) + '%', 23, 57)
  context.fillStyle = '#eef6f7'
  context.beginPath()
  context.roundRect(21, 76, 1038, 258, 9)
  context.fill()
  context.fillStyle = '#e4f1f1'
  context.beginPath()
  context.roundRect(395, 85, 652, 240, 7)
  context.fill()
  context.font = '700 15px "Microsoft YaHei UI", sans-serif'
  context.fillStyle = neutralInk
  context.fillText('宏观', 37, 106)
  context.fillText('晶格投影 · ' + state.layers + ' 层', 146, 106)
  context.fillText('水相示意', 410, 104)
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  legend(context, 'Na⁺', 920, 104)
  legend(context, 'Cl⁻', 985, 104)
  paintVessel(context, state)
  paintLattice(context, state.ions, focused, showWaters)
  context.fillStyle = neutralInk
  context.font = '14px "Microsoft YaHei UI", sans-serif'
  context.fillText('水合取向抽样', 24, 363)
  context.font = '12px "Microsoft YaHei UI", sans-serif'
  context.fillText('一对图标代表等量 Na⁺、Cl⁻ 份额；加层不改变计算值。', 24, 388)
  context.fillText('O 用红色，H 用蓝色。下图只强调哪一端朝向离子。', 24, 408)
  paintOrientation(context, 'Na⁺', 587)
  paintOrientation(context, 'Cl⁻', 833)
  context.fillStyle = '#426870'
  context.font = '12px "Microsoft YaHei UI", sans-serif'
  context.fillText('教学插值 · 取向 OpenStax §11.2 · 容量 PubChem CID 5234（25 °C）· 岩盐结构 COD 9003308', 23, 445)
  context.restore()
}
