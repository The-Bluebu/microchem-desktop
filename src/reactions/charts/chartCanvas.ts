import { chartColumnLabel, type ComputedChart } from './chartData'

export const chartColours = ['#08766d', '#a4442b', '#405988', '#764b87'] as const
const dashes = [[], [7, 4], [2, 4], [9, 3, 2, 3]]

export function formatPlotValue(value: number) {
  return value !== 0 && (Math.abs(value) < .001 || Math.abs(value) >= 10_000)
    ? value.toExponential(3)
    : new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4, useGrouping: false }).format(value)
}

function plotBounds(width: number, height: number) {
  return { left: width < 440 ? 45 : 57, top: 21, right: width - 20, bottom: height - 48 }
}

export function chartPointAt(chart: Pick<ComputedChart, 'points'>, x: number, width: number, height: number) {
  const { left, right } = plotBounds(width, height)
  const minimum = chart.points[0]!.x
  const maximum = chart.points.at(-1)!.x
  const target = minimum + (maximum - minimum) * ((x - left) / Math.max(1, right - left))
  return chart.points.reduce((best, point, candidate) =>
    Math.abs(point.x - target) < Math.abs(chart.points[best]!.x - target) ? candidate : best, 0)
}

export function drawChemistryChart(canvas: HTMLCanvasElement, chart: Pick<ComputedChart, 'preset' | 'points' | 'yRange' | 'marker'>, selected: number) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (width < 80 || height < 100) return
  const ratio = Math.min(window.devicePixelRatio || 1, 3)
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
  }

  const context = canvas.getContext('2d')
  if (!context) return
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.fillStyle = '#fcfdfb'
  context.fillRect(0, 0, width, height)
  const { top, left, right, bottom } = plotBounds(width, height)
  const xFirst = chart.points[0]!.x
  const xLast = chart.points.at(-1)!.x
  const [yFirst, yLast] = chart.yRange
  const positionX = (x: number) => left + (right - left) * (x - xFirst) / (xLast - xFirst)
  const positionY = (y: number) => bottom - (bottom - top) * (y - yFirst) / (yLast - yFirst)

  function line(x1: number, y1: number, x2: number, y2: number) {
    context!.beginPath()
    context!.moveTo(x1, y1)
    context!.lineTo(x2, y2)
    context!.stroke()
  }

  context.lineWidth = 1
  context.font = '11px "Microsoft YaHei", system-ui, sans-serif'
  context.strokeStyle = '#dce7df'
  context.fillStyle = '#435e53'
  context.textAlign = 'right'
  context.textBaseline = 'middle'
  for (let i = 0; i <= 5; i += 1) {
    const value = yFirst + (yLast - yFirst) * i / 5
    const at = positionY(value)
    line(left, at, right, at)
    context.fillText(formatPlotValue(value), left - 7, at)
  }

  context.textAlign = 'center'
  context.textBaseline = 'top'
  const xTickCount = width < 440 ? 4 : 5
  for (let i = 0; i <= xTickCount; i += 1) {
    const value = xFirst + (xLast - xFirst) * i / xTickCount
    const at = positionX(value)
    line(at, top, at, bottom)
    context.fillText(formatPlotValue(value), at, bottom + 8)
  }
  context.fillText(chartColumnLabel(chart.preset.x), (left + right) / 2, height - 17)
  context.textAlign = 'left'
  context.fillText(chartColumnLabel(chart.preset.y), left, 3)

  context.strokeStyle = '#9eb5aa'
  line(left, top, left, bottom)
  line(left, bottom, right, bottom)
  if (chart.marker) {
    const x = positionX(chart.marker.x)
    context.setLineDash([4, 4])
    context.strokeStyle = '#9b755b'
    line(x, top, x, bottom)
    context.fillStyle = '#77513a'
    context.fillText(chart.marker.label, Math.min(x + 5, right - 37), top + 7)
  }

  chart.preset.series.forEach((_, index) => {
    context.strokeStyle = chartColours[index]!
    context.lineWidth = 2.5
    context.setLineDash(dashes[index]!)
    context.beginPath()
    chart.points.forEach((point, pointIndex) => {
      const x = positionX(point.x)
      const y = positionY(point.values[index]!)
      if (pointIndex === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
    })
    context.stroke()
  })

  const selectedPoint = chart.points[selected]!
  const markerX = positionX(selectedPoint.x)
  context.setLineDash([])
  context.strokeStyle = '#708982'
  context.lineWidth = 1
  line(markerX, top, markerX, bottom)
  selectedPoint.values.forEach((value, index) => {
    context.beginPath()
    context.fillStyle = chartColours[index]!
    context.arc(markerX, positionY(value), 4, 0, 2 * Math.PI)
    context.fill()
  })
}
