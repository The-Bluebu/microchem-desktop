import type { AmphotericPoint } from './amphotericModel'

export const canvasSize = { width: 1100, height: 469 } as const
export const measure = (value: number) => value.toLocaleString('zh-CN', { maximumFractionDigits: 4 })
const ink = '#1c4350'
const palette = { solidAluminum: '#566b91', acidAluminum: '#9a4a33', alkalineAluminum: '#13806c' }
const fields = ['solidAluminum', 'acidAluminum', 'alkalineAluminum'] as const
const labels = { solidAluminum: 'Al(OH)₃(s)', acidAluminum: 'Al³⁺(aq)', alkalineAluminum: '[Al(OH)₄]⁻(aq)' }

function rounded(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, fill: string) {
  if (width <= 0 || height <= 0) return
  context.beginPath()
  context.roundRect(x, y, width, height, 5)
  context.fillStyle = fill
  context.fill()
}

export function paintAmphoteric(canvas: HTMLCanvasElement, point: AmphotericPoint, points: readonly AmphotericPoint[]) {
  const context = canvas.getContext('2d')
  if (!context) return
  context.save()
  context.scale(canvas.width / canvasSize.width, canvas.height / canvasSize.height)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvasSize.width, canvasSize.height)
  context.fillStyle = ink
  context.font = '700 22px "Microsoft YaHei UI", sans-serif'
  context.fillText('Al(OH)₃ 两性 · 同一样本的计量路径', 20, 30)
  context.font = '14px "Microsoft YaHei UI", sans-serif'
  context.fillText('累计酸 ' + measure(point.acidMmol) + ' mmol · 累计碱 ' + measure(point.baseMmol) +
    ' mmol · 净酸当量 ' + measure(point.equivalents) + ' equiv/Al', 20, 54)

  rounded(context, 20, 71, 220, 116, '#eef4f7')
  rounded(context, 38, 102, 184, 53, '#ddeeee')
  rounded(context, 38, 155 - 37 * (point.solidAluminum / point.aluminumMmol), 184, 37 * (point.solidAluminum / point.aluminumMmol), palette.solidAluminum)
  context.fillStyle = ink
  context.font = '700 15px "Microsoft YaHei UI", sans-serif'
  context.fillText('宏观固相份额示意', 38, 91)
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillText('固相铝 ' + measure(point.solidAluminum) + ' mmol', 38, 176)

  context.fillText('三种铝形态（同一标尺）', 272, 85)
  fields.forEach((field, index) => {
    const y = 93 + index * 31
    context.fillStyle = ink
    context.font = '700 14px "Microsoft YaHei UI", sans-serif'
    context.fillText(labels[field], 272, y + 16)
    rounded(context, 422, y, 534, 20, '#e8f4f4')
    rounded(context, 422, y, 534 * point[field] / point.aluminumMmol, 20, palette[field])
    context.fillStyle = ink
    context.fillText(measure(point[field]) + ' mmol', 968, y + 16)
  })

  const plot = { x: 68, y: 237, w: 982, h: 155 }
  const xx = (position: number) => plot.x + plot.w * position
  const yy = (fraction: number) => plot.y + plot.h * (1 - fraction)
  const lineStyles = [[], [8, 5], [2, 4]]
  context.fillStyle = ink
  context.font = '700 17px "Microsoft YaHei UI", sans-serif'
  context.fillText('铝形态占总铝比例（%）', 19, 217)
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillText('实线 · 固相　长虚线 · 酸侧铝　点线 · 碱侧铝', 732, 217)

  for (let index = 0; index <= 4; index += 1) {
    const position = index / 4
    const y = yy(1 - position)
    context.strokeStyle = '#d6e4e4'
    context.beginPath()
    context.moveTo(plot.x, y)
    context.lineTo(plot.x + plot.w, y)
    context.stroke()
    context.fillText(String(100 - index * 25), 26, y + 4)
    context.textAlign = 'center'
    context.fillText(index * 25 + '%', xx(position), plot.y + plot.h + 19)
    context.textAlign = 'start'
  }
  context.setLineDash([3, 4])
  context.strokeStyle = '#55727a'
  context.beginPath()
  context.moveTo(xx(point.progress), plot.y)
  context.lineTo(xx(point.progress), plot.y + plot.h)
  context.stroke()

  fields.forEach((field, index) => {
    context.strokeStyle = palette[field]
    context.fillStyle = palette[field]
    context.lineWidth = 2.2
    context.setLineDash(lineStyles[index]!)
    context.beginPath()
    points.forEach((position, row) => {
      const x = xx(position.progress)
      const y = yy(position[field] / position.aluminumMmol)
      if (row) context.lineTo(x, y)
      else context.moveTo(x, y)
    })
    context.stroke()
    context.beginPath()
    context.arc(xx(point.progress), yy(point[field] / point.aluminumMmol), 4.5, 0, Math.PI * 2)
    context.fill()
  })

  context.fillStyle = ink
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillText('加料进度（课堂轴） · 正当量指酸侧，负当量指碱侧；0 当量为理想固相基准。', 19, 433)
  context.font = '12px "Microsoft YaHei UI", sans-serif'
  context.fillText('理想计量 · 来源 OpenStax Chemistry 2e §15.3。图线未求真实水相的 pH 或络合平衡。', 19, 454)
  context.restore()
}
