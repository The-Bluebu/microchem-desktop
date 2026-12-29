import { doseAt, targetAt, type BufferPoint, type PartitionPoint } from './ammoniaModel'

export const canvasSize = { width: 1100, height: 406 } as const
const palette = ['#197c70', '#40599a', '#9e4d24']
const ink = '#234854'
export function displayAmount(value: number) {
  return value !== 0 && Math.abs(value) < .001 ? value.toExponential(3) : value.toLocaleString('zh-CN', { maximumFractionDigits: 4 })
}

type Stage = {
  variant: 'buffer'
  sample: BufferPoint
  points: readonly BufferPoint[]
} | {
  variant: 'gas'
  sample: PartitionPoint
  points: readonly PartitionPoint[]
}
function rounds(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, colour: string) {
  if (width <= 0) return
  context.beginPath()
  context.roundRect(x, y, width, height, 4)
  context.fillStyle = colour
  context.fill()
}

function plotLines(context: CanvasRenderingContext2D, values: readonly number[][], current: readonly number[],
  progress: number, yRange: readonly [number, number], xTick: (position: number) => string, label: string,
  captions: readonly string[]) {
  const g = { x: 71, y: 153, width: 975, height: 166 }
  const xx = (position: number) => g.x + g.width * position
  const yy = (value: number) => g.y + (yRange[1] - value) * g.height / (yRange[1] - yRange[0])
  const dashes = [[], [7, 5], [3, 4]]
  context.fillStyle = ink
  context.font = '700 17px "Microsoft YaHei UI", sans-serif'
  context.fillText(label, 23, 132)
  captions.forEach((text, index) => {
    const x = 580 + index * 150
    context.beginPath()
    context.strokeStyle = palette[index]!
    context.lineWidth = 2.5
    context.setLineDash(dashes[index]!)
    context.moveTo(x, 126)
    context.lineTo(x + 22, 126)
    context.stroke()
    context.fillStyle = ink
    context.font = '13px "Microsoft YaHei UI", sans-serif'
    context.fillText(text, x + 27, 131)
  })
  context.setLineDash([])
  for (let index = 0; index <= 4; index += 1) {
    const p = index / 4
    const tick = yRange[1] - (yRange[1] - yRange[0]) * p
    const y = yy(tick)
    context.strokeStyle = tick === 0 ? '#b3cac9' : '#d9e8e7'
    context.lineWidth = 1
    context.beginPath()
    context.moveTo(g.x, y)
    context.lineTo(g.x + g.width, y)
    context.stroke()
    context.fillStyle = ink
    context.fillText(displayAmount(tick), 16, y + 4)
    context.textAlign = 'center'
    context.fillText(xTick(p), xx(p), g.y + g.height + 18)
    context.textAlign = 'start'
  }
  context.strokeStyle = '#52767b'
  context.setLineDash([4, 4])
  context.beginPath()
  context.moveTo(xx(progress), g.y)
  context.lineTo(xx(progress), g.y + g.height)
  context.stroke()

  for (let s = 0; s < current.length; s += 1) {
    context.strokeStyle = palette[s]!
    context.fillStyle = palette[s]!
    context.lineWidth = 2.4
    context.setLineDash(dashes[s]!)
    context.beginPath()
    values.forEach((row, index) => {
      const x = xx(index / (values.length - 1))
      const y = yy(row[s]!)
      if (index) context.lineTo(x, y)
      else context.moveTo(x, y)
    })
    context.stroke()
    context.beginPath()
    context.arc(xx(progress), yy(current[s]!), 4.3, 0, 2 * Math.PI)
    context.fill()
  }
}

export function paintAmmonia(canvas: HTMLCanvasElement, stage: Stage, progress: number, total: number) {
  const context = canvas.getContext('2d')
  if (!context) return
  context.save()
  context.scale(canvas.width / canvasSize.width, canvas.height / canvasSize.height)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvasSize.width, canvasSize.height)
  context.fillStyle = ink
  context.font = '700 22px "Microsoft YaHei UI", sans-serif'
  context.fillText(stage.variant === 'buffer' ? '氨与铵根 · 水相缓冲' : '氨与铵根 · 封闭体系气液分配', 22, 31)
  context.font = '14px "Microsoft YaHei UI", sans-serif'
  context.fillText('总氨 ' + displayAmount(total) + ' mmol · 298.15 K（25 °C）· 横轴为独立平衡样点', 22, 57)
  const fractions = [
    stage.sample.ammoniaMmol, stage.sample.ammoniumMmol, stage.variant === 'gas' ? stage.sample.gasMmol : 0,
  ]
  const barWidth = 1015
  let nextX = 26
  fractions.forEach((amount, index) => {
    const width = amount / total * barWidth
    rounds(context, nextX, 69, width, 22, palette[index]!)
    nextX += width
  })
  context.fillStyle = ink
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillText('水相 NH₃ ' + displayAmount(fractions[0]!) + ' mmol · NH₄⁺ ' + displayAmount(fractions[1]!) + ' mmol' +
    (stage.variant === 'gas' ? ' · 气相 NH₃ ' + displayAmount(fractions[2]!) + ' mmol' : ''), 26, 107)

  if (stage.variant === 'buffer') {
    const extract = (p: BufferPoint) => [p.bufferDeltaPH, p.waterDeltaPH]
    const values = stage.points.map(extract)
    const high = Math.max(4, Math.ceil(Math.max(...values.flat().map(Math.abs))))
    plotLines(context, values, extract(stage.sample), progress, [-high, high], (p) => displayAmount(doseAt(p)),
      '相对各自起点的 pH 变化', ['缓冲液', '纯水对照'])
  } else {
    const extract = (p: PartitionPoint) => [p.ammoniaMmol, p.ammoniumMmol, p.gasMmol].map((amount) => amount / total * 100)
    plotLines(context, stage.points.map(extract), extract(stage.sample), progress, [0, 100],
      (p) => displayAmount(targetAt(p)), '各形态占总氨的比例（%）', ['NH₃(aq)', 'NH₄⁺(aq)', 'NH₃(g)'])
  }
  context.fillStyle = ink
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillText(stage.variant === 'buffer' ? '虚拟酸碱当量（正值为酸扰动，负值为碱扰动）' : '设定 pH（由理想背景电荷维持）', 71, 360)
  context.font = '12px "Microsoft YaHei UI", sans-serif'
  context.fillText('理想平衡计算 · OpenStax Chemistry 2e §14.2、§14.6、表 I1' +
    (stage.variant === 'gas' ? ' · 氨的 Henry 常数依据 Sander 汇编，CAS 7664-41-7' : ''), 25, 384)
  context.restore()
}
