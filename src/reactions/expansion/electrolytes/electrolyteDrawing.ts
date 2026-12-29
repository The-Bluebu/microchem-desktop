import type { DilutionPoint } from './electrolyteModel'

export const electrolyteCanvas = { width: 1160, height: 540 } as const
export type ElectrolyteMode = 'comparison' | 'dilution'
export type ElectrolytePlot = 'pH' | 'fraction' | 'anion'

const strongColor = '#175d8e'
const weakColor = '#9c471e'
const hydrogenColor = '#7b3392'
const neutralColor = '#4c6b64'
const weakSpeciesColor = '#8a461e'

function centered(context: CanvasRenderingContext2D, text: string, x: number, y: number) {
  context.save()
  context.textAlign = 'center'
  context.fillText(text, x, y)
  context.restore()
}

function speciesDot(context: CanvasRenderingContext2D, x: number, y: number, kind: 'acid' | 'anion' | 'hydrogen', color: string) {
  context.fillStyle = color
  if (kind === 'anion') {
    context.fillRect(x - 4, y - 4, 8, 8)
  } else {
    context.beginPath()
    context.arc(x, y, kind === 'acid' ? 5 : 4, 0, 2 * Math.PI)
    context.fill()
  }
  if (kind !== 'acid') {
    context.fillStyle = '#fff'
    context.fillRect(x - 2, y - .6, 4, 1.2)
    if (kind === 'hydrogen') context.fillRect(x - .6, y - 2, 1.2, 4)
  }
}

function vessel(context: CanvasRenderingContext2D, x: number, y: number, width: number, point: DilutionPoint, strong: boolean) {
  const innerWidth = width - 28
  context.save()
  context.translate(x, y)
  context.fillStyle = '#f1f8f8'
  context.strokeStyle = '#c8dfdc'
  context.beginPath()
  context.roundRect(0, 0, width, 174, 9)
  context.fill()
  context.stroke()
  context.fillStyle = strong ? strongColor : weakColor
  context.font = '700 19px "Microsoft YaHei UI", sans-serif'
  context.fillText(strong ? 'A · 盐酸 HCl' : 'B · 乙酸 CH₃COOH', 15, 28)
  context.font = '14px "Microsoft YaHei UI", sans-serif'
  const sample = strong ? point.strong : point.weak
  const anion = strong ? point.strong.chloride : point.weak.acetate
  context.fillText('pH ' + sample.pH.toFixed(3) + '   ·   α ' + (100 * sample.fraction).toFixed(2) + '%   ·   ' +
    (strong ? '[Cl⁻] ' : '[CH₃COO⁻] ') + anion.toExponential(3) + ' mol/L', 15, 48)
  context.fillStyle = '#e5f2f4'
  context.beginPath()
  context.roundRect(14, 61, innerWidth, 83, 5)
  context.fill()

  const samples = 24
  const ratio = strong ? 1 : point.weak.fraction
  const rows = 3
  for (let index = 0; index < samples; index += 1) {
    const column = index % (samples / rows)
    const row = Math.floor(index / (samples / rows))
    const phase = index * 2.399963 + point.progress * 24
    const spotX = 14 + innerWidth * (column + .5) / (samples / rows) + 3 * Math.cos(phase)
    const spotY = 61 + 83 * (row + .5) / rows + 3 * Math.sin(phase * .73)
    const order = (index * 13) % samples
    const weight = Math.min(1, Math.max(0, ratio * samples - order))
    context.globalAlpha = 1 - weight
    speciesDot(context, spotX, spotY, 'acid', neutralColor)
    context.globalAlpha = weight
    speciesDot(context, spotX - 6 * weight, spotY, 'anion', strong ? strongColor : weakSpeciesColor)
    speciesDot(context, spotX + 7 * weight, spotY - 4 * weight, 'hydrogen', hydrogenColor)
  }
  context.globalAlpha = 1
  context.fillStyle = '#375b60'
  context.fillText(strong ? '■ Cl⁻　● H₃O⁺（酸组分）' : '● CH₃COOH　■ CH₃COO⁻　● H₃O⁺（酸组分）', 15, 163)
  context.restore()
}

const plotFields = {
  pH: {
    title: 'pH',
    values: (point: DilutionPoint) => [point.strong.pH, point.weak.pH],
    limits: (curve: readonly DilutionPoint[]) => [Math.max(0, Math.floor(curve[0]!.strong.pH)), 7],
    tick: (value: number) => value.toFixed(1),
  },
  fraction: {
    title: '酸族电离比例（%）',
    values: (point: DilutionPoint) => [100, 100 * point.weak.fraction],
    limits: () => [0, 100],
    tick: (value: number) => value.toFixed(0),
  },
  anion: {
    title: '共轭阴离子浓度（mol/L，对数轴）',
    values: (point: DilutionPoint) => [Math.log10(point.strong.chloride), Math.log10(point.weak.acetate)],
    limits: (curve: readonly DilutionPoint[]) => [
      Math.floor(Math.log10(curve.at(-1)!.weak.acetate)), Math.ceil(Math.log10(curve[0]!.analytical)),
    ],
    tick: (value: number) => '10^' + value.toFixed(1),
  },
}

function plot(context: CanvasRenderingContext2D, curve: readonly DilutionPoint[], point: DilutionPoint, mode: ElectrolyteMode, id: ElectrolytePlot) {
  const frame = { x: 90, y: 300, width: 1010, height: 157 }
  const { title, values, limits, tick } = plotFields[id]
  const [low, high] = limits(curve) as [number, number]
  const scaleX = (progress: number) => frame.x + progress * frame.width
  const scaleY = (value: number) => frame.y + ((high - value) / (high - low)) * frame.height
  const series = mode === 'comparison' ? [0, 1] : [1]
  context.fillStyle = '#1e4a54'
  context.font = '700 17px "Microsoft YaHei UI", sans-serif'
  context.fillText(title, frame.x, frame.y - 17)
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillText(mode === 'comparison' ? '实线 · 盐酸　　虚线 · 乙酸' : '虚线 · 乙酸', 792, frame.y - 17)

  for (let mark = 0; mark <= 4; mark += 1) {
    const yValue = high - (high - low) * mark / 4
    const y = scaleY(yValue)
    context.strokeStyle = '#dbe7e7'
    context.beginPath()
    context.moveTo(frame.x, y)
    context.lineTo(frame.x + frame.width, y)
    context.stroke()
    context.fillText(tick(yValue), 18, y + 4)
    const x = scaleX(mark / 4)
    const exponent = curve.at(-1)!.dilutionExponent * mark / 4
    centered(context, '10^' + exponent.toFixed(2).replace(/\.?0+$/, ''), x, frame.y + frame.height + 19)
  }
  centered(context, '稀释倍数（对数间隔）', frame.x + frame.width / 2, frame.y + frame.height + 42)

  context.save()
  context.strokeStyle = '#79999d'
  context.beginPath()
  context.moveTo(scaleX(point.progress), frame.y)
  context.lineTo(scaleX(point.progress), frame.y + frame.height)
  context.setLineDash([4, 4])
  context.stroke()
  for (const index of series) {
    const color = index ? weakColor : strongColor
    context.beginPath()
    context.setLineDash(index ? [7, 5] : [])
    context.lineWidth = 2.6
    context.strokeStyle = color
    curve.forEach((entry, sample) => {
      const x = scaleX(entry.progress)
      const y = scaleY(values(entry)[index]!)
      if (sample) context.lineTo(x, y)
      else context.moveTo(x, y)
    })
    context.stroke()
    context.beginPath()
    context.fillStyle = color
    context.arc(scaleX(point.progress), scaleY(values(point)[index]!), 5, 0, 2 * Math.PI)
    context.fill()
  }
  context.restore()
}

export function paintElectrolytes(canvas: HTMLCanvasElement, curve: readonly DilutionPoint[], point: DilutionPoint,
  mode: ElectrolyteMode, plotId: ElectrolytePlot) {
  const context = canvas.getContext('2d')
  if (!context) return
  context.save()
  context.scale(canvas.width / electrolyteCanvas.width, canvas.height / electrolyteCanvas.height)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, electrolyteCanvas.width, electrolyteCanvas.height)
  context.fillStyle = '#193c46'
  context.font = '700 22px "Microsoft YaHei UI", sans-serif'
  context.fillText(mode === 'comparison' ? '等分析浓度 · 强弱电解质' : '一元弱酸 · 乙酸稀释平衡', 20, 34)
  context.font = '16px "Microsoft YaHei UI", sans-serif'
  context.fillText('25 °C · C = ' + point.analytical.toExponential(3) + ' mol/L · 稀释 ' + point.dilution.toPrecision(4) + ' 倍', 20, 59)
  if (mode === 'comparison') {
    vessel(context, 20, 73, 547, point, true)
    vessel(context, 592, 73, 547, point, false)
  } else vessel(context, 20, 73, 1119, point, false)
  context.fillStyle = '#3c636b'
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillText('微粒按酸族比例归一化，省略溶剂和水自电离产生的离子；图示不代表导电率或真实分子运动。', 20, 263)
  plot(context, curve, point, mode, plotId)
  context.fillStyle = '#496d70'
  context.font = '12px "Microsoft YaHei UI", sans-serif'
  context.fillText('理想水溶液连续平衡扫描 · Kₐ/K_w 来源 OpenStax Chemistry 2e §14.2–14.3／表 H1', 20, 524)
  context.restore()
}
