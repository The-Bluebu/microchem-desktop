import type { ThermalPoint } from './thermalModel'

interface PlotRoute {
  title: string
  color: string
  dash: number[]
  sample: (coordinate: number) => ThermalPoint
}

export interface ThermalPlotModel {
  routes: readonly [PlotRoute, PlotRoute]
  active: 0 | 1
  landmarks: readonly ThermalPoint[]
  axisLabels: readonly string[]
  energyLabel: string
  maximum: number
  minimum: number
}

function circle(context: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  context.beginPath()
  context.arc(x, y, radius, 0, 2 * Math.PI)
}

export function drawThermalPlot(canvas: HTMLCanvasElement, model: ThermalPlotModel, progress: number) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!width || !height) return
  const density = Math.min(window.devicePixelRatio || 1, 2)
  const pixelsWide = Math.round(width * density)
  const pixelsHigh = Math.round(height * density)
  if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
    canvas.width = pixelsWide
    canvas.height = pixelsHigh
  }
  const context = canvas.getContext('2d')
  if (!context) return
  context.setTransform(density, 0, 0, density, 0, 0)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)

  const left = Math.min(65, width * .23)
  const right = width - left / 2
  const top = 29
  const bottom = height - 37
  const y = (energy: number) => bottom - (bottom - top) * (energy - model.minimum) / (model.maximum - model.minimum)
  const x = (coordinate: number) => left + coordinate * (right - left)
  context.font = '12px system-ui, sans-serif'
  context.textBaseline = 'middle'
  context.textAlign = 'left'
  context.fillStyle = '#46594f'
  context.fillText(model.energyLabel, 10, 14)
  context.lineWidth = 1
  context.textAlign = 'right'
  const step = (model.maximum - model.minimum) / 4
  for (let i = 0; i <= 4; i += 1) {
    const tick = model.minimum + step * i
    const ordinate = y(tick)
    context.strokeStyle = '#dee7df'
    context.beginPath()
    context.moveTo(left, ordinate)
    context.lineTo(right, ordinate)
    context.stroke()
    context.fillText(String(tick), left - 8, ordinate)
  }
  context.textAlign = 'center'
  model.axisLabels.forEach((label, index) => context.fillText(label, x(index / (model.axisLabels.length - 1)), bottom + 19))

  model.routes.forEach(({ color, dash, sample }, index) => {
    context.strokeStyle = color
    context.lineWidth = model.active === index ? 3 : 2
    context.setLineDash(dash)
    context.beginPath()
    for (let i = 0; i <= 64; i += 1) {
      const point = sample(i / 64)
      if (i) context.lineTo(x(point.coordinate), y(point.energy))
      else context.moveTo(x(point.coordinate), y(point.energy))
    }
    context.stroke()
  })
  context.setLineDash([])
  context.fillStyle = '#25483c'
  for (const point of model.landmarks) {
    circle(context, x(point.coordinate), y(point.energy), 3.5)
    context.fill()
  }
  const marker = model.routes[model.active].sample(progress)
  circle(context, x(marker.coordinate), y(marker.energy), 6)
  context.fillStyle = model.routes[model.active].color
  context.fill()
  context.strokeStyle = '#fff'
  context.lineWidth = 1.5
  context.stroke()
}
