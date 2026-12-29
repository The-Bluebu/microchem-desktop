import type { CopperRefiningPoint } from './copperRefiningModel'

export const copperCanvasSize = { width: 1080, height: 450 } as const

type Painter = CanvasRenderingContext2D

function caption(ctx: Painter, text: string, x: number, y: number, size = 23, color = '#243f42') {
  ctx.font = '600 ' + size + 'px "Microsoft YaHei UI", sans-serif'
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y)
}

function box(ctx: Painter, x: number, y: number, width: number, height: number, color: string, edge: string) {
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 10)
  ctx.fillStyle = color
  ctx.fill()
  ctx.strokeStyle = edge
  ctx.lineWidth = 1.5
  ctx.stroke()
}

function arrow(ctx: Painter, from: number, to: number, at: number) {
  ctx.strokeStyle = '#395e63'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(from, at)
  ctx.lineTo(to, at)
  ctx.lineTo(to - 10, at - 6)
  ctx.moveTo(to, at)
  ctx.lineTo(to - 10, at + 6)
  ctx.stroke()
}

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3, useGrouping: false })

function formatted(amount: number) {
  return number.format(amount) + ' mmol'
}

export function paintCopperRefining(canvas: HTMLCanvasElement, point: CopperRefiningPoint) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.save()
  ctx.setTransform(canvas.width / copperCanvasSize.width, 0, 0, canvas.height / copperCanvasSize.height, 0, 0)
  ctx.fillStyle = '#fbfdfb'
  ctx.fillRect(0, 0, copperCanvasSize.width, copperCanvasSize.height)

  box(ctx, 48, 38, 984, 72, '#edf4ef', '#cadad0')
  caption(ctx, '阳极出电子', 187, 74, 21)
  arrow(ctx, 272, 412, 72)
  caption(ctx, '外部电源供能', 540, 74, 22)
  arrow(ctx, 665, 806, 72)
  caption(ctx, '阴极得电子', 890, 74, 21)

  box(ctx, 48, 132, 984, 272, '#f0f8f7', '#aacbc5')
  const electrodeTop = 193
  const electrodeHeight = 139
  const anodeAmount = point.remainingAnodeCopperMmol + point.remainingAnodeIronMmol + point.remainingAnodeSilverMmol
  const anodeWidth = 82 * Math.min(1, anodeAmount / 12)
  const cathodeDepositWidth = 78 * Math.min(1, point.copperCathodeMmol / 10)
  caption(ctx, '阳极材料', 186, 162)
  box(ctx, 177, electrodeTop, 18, electrodeHeight, '#e2e8e6', '#a3b0ab')
  if (anodeWidth > 0) {
    ctx.fillStyle = '#c48b5c'
    ctx.fillRect(186 - anodeWidth / 2, electrodeTop, anodeWidth, electrodeHeight)
  }
  caption(ctx, '阴极及净沉积', 892, 162)
  box(ctx, 881, electrodeTop, 22, electrodeHeight, '#d7b39a', '#986e50')
  if (cathodeDepositWidth > 0) {
    ctx.fillStyle = '#a65732'
    ctx.fillRect(881 - cathodeDepositWidth, electrodeTop, cathodeDepositWidth, electrodeHeight)
  }

  caption(ctx, '阳极铜剩 ' + formatted(point.remainingAnodeCopperMmol), 185, 357, 17)
  caption(ctx, '阴极铜净增 ' + formatted(point.copperCathodeMmol), 890, 357, 17)

  box(ctx, 379, 178, 322, 128, '#fff', '#bfd7cc')
  caption(ctx, '水相', 540, 203)
  caption(ctx, 'Cu²⁺  ' + formatted(point.copperSolutionMmol), 540, 241, 21)
  caption(ctx, 'Fe²⁺  ' + formatted(point.dissolvedIronMmol), 540, 275, 21)

  const sludgeWidth = 94 * Math.min(1, point.silverSludgeMmol / 2)
  if (sludgeWidth > 0) {
    ctx.fillStyle = '#848994'
    ctx.fillRect(186 - sludgeWidth / 2, 371, sludgeWidth, 5)
  }
  caption(ctx, '阳极泥中 Ag  ' + formatted(point.silverSludgeMmol), 186, 391, 16)
  caption(ctx, '示意尺寸仅随计量变化', 540, 424, 16, '#465f58')
  ctx.restore()
}
