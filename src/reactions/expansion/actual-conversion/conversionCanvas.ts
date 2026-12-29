import type { conversionSeries, ConversionQuantity } from './conversionModel'

const paper = '#fcfdfb'
const grid = '#dce7df'
const text = '#354e43'
export const conversionColors = { observed: '#8d391e', fitted: '#12675e', equilibrium: '#3d5290' }

function bounds(width: number, height: number) {
  return { left: 47, top: 25, right: width - 19, bottom: height - 45 }
}

export function minuteAtCanvasPosition(x: number, width: number, height: number, limit: number) {
  const plot = bounds(width, height)
  return limit * Math.max(0, Math.min(1, (x - plot.left) / Math.max(1, plot.right - plot.left)))
}

export function drawConversionCanvas(
  canvas: HTMLCanvasElement,
  series: ReturnType<typeof conversionSeries>,
  minutes: number,
  quantity: ConversionQuantity,
) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (width < 100 || height < 110) return
  const scale = Math.min(window.devicePixelRatio || 1, 3)
  const bitmapWidth = Math.round(width * scale)
  const bitmapHeight = Math.round(height * scale)
  if (canvas.width !== bitmapWidth || canvas.height !== bitmapHeight) {
    canvas.width = bitmapWidth
    canvas.height = bitmapHeight
  }

  const context = canvas.getContext('2d')
  if (!context) return
  const { left, top, right, bottom } = bounds(width, height)
  const [low, high] = series.yRange
  const x = (minute: number) => left + (right - left) * minute / series.limit
  const y = (value: number) => bottom - (bottom - top) * (value - low) / (high - low)
  const drawLine = (fromX: number, fromY: number, toX: number, toY: number) => {
    context.beginPath()
    context.moveTo(fromX, fromY)
    context.lineTo(toX, toY)
    context.stroke()
  }
  context.setTransform(scale, 0, 0, scale, 0, 0)
  context.fillStyle = paper
  context.fillRect(0, 0, width, height)
  context.font = '11px "Microsoft YaHei", system-ui, sans-serif'
  context.strokeStyle = grid
  context.fillStyle = text
  context.lineWidth = 1
  context.textBaseline = 'middle'
  context.textAlign = 'right'
  const yTick = quantity === 'rotation' ? 12 : 14
  for (let value = low; value <= high; value += yTick) {
    drawLine(left, y(value), right, y(value))
    context.fillText(String(value), left - 7, y(value))
  }
  context.textAlign = 'center'
  const xTicks = width < 520 ? 4 : 5
  for (let step = 0; step <= xTicks; step++) {
    const value = series.limit * step / xTicks
    drawLine(x(value), top, x(value), bottom)
    context.fillText(String(Math.round(value)), x(value), bottom + 14)
  }
  context.fillText('时间（min）', (left + right) / 2, height - 12)
  context.textAlign = 'left'
  context.fillText(quantity === 'conversion' ? '折算转化率（%）' : '仪表读数（°S）', left, 11)
  context.strokeStyle = '#90a59b'
  drawLine(left, top, left, bottom)
  drawLine(left, bottom, right, bottom)

  context.strokeStyle = conversionColors.equilibrium
  context.lineWidth = 1.7
  context.setLineDash([7, 4])
  drawLine(left, y(series.equilibrium), right, y(series.equilibrium))
  context.setLineDash([])
  context.strokeStyle = conversionColors.fitted
  context.lineWidth = 2
  context.beginPath()
  series.fit.forEach(({ minutes: minute, value }, index) => {
    if (index === 0) context.moveTo(x(minute), y(value))
    else context.lineTo(x(minute), y(value))
  })
  context.stroke()

  context.strokeStyle = '#6d8279'
  context.lineWidth = 1
  drawLine(x(minutes), top, x(minutes), bottom)
  context.fillStyle = conversionColors.observed
  for (const point of series.measured) {
    context.beginPath()
    context.arc(x(point.minutes), y(point.value), Math.abs(point.minutes - minutes) < .000001 ? 5 : 3, 0, 2 * Math.PI)
    context.fill()
  }
}
