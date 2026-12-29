import type { Vec3 } from '../../../crystals/schema'
import { polarityMolecules, projectVector, vectorConstruction, type MoleculeId } from './structurePropertyModel'

type Point = [number, number]
const bondColors = ['#24688e', '#7540a0', '#067365', '#8d532a']

function line(ctx: CanvasRenderingContext2D, start: Point, end: Point, color: string, width: number) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(...start)
  ctx.lineTo(...end)
  ctx.stroke()
}

function arrow(ctx: CanvasRenderingContext2D, start: Point, end: Point, color: string, width = 2.5) {
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const size = Math.hypot(dx, dy)
  if (size < 2) return
  const angle = Math.atan2(dy, dx)
  const cap = Math.min(9, size / 2)
  line(ctx, start, end, color, width)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(...end)
  ctx.lineTo(end[0] - cap * Math.cos(angle - .52), end[1] - cap * Math.sin(angle - .52))
  ctx.lineTo(end[0] - cap * Math.cos(angle + .52), end[1] - cap * Math.sin(angle + .52))
  ctx.closePath()
  ctx.fill()
}

function atom(ctx: CanvasRenderingContext2D, label: string, at: Point, radius: number) {
  ctx.fillStyle = label === 'C' ? '#26364b' : label === 'H' ? '#526477' : '#1d725c'
  ctx.beginPath()
  ctx.arc(at[0], at[1], radius, 0, Math.PI * 2)
  ctx.fill()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '600 13px system-ui'
  ctx.fillStyle = '#fff'
  ctx.fillText(label, ...at)
}

export function drawPolarityDiagram(canvas: HTMLCanvasElement, molecule: MoleculeId, yaw: number, progress: number, composition: boolean) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (width < 1 || height < 1) return
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const backingWidth = Math.round(width * ratio)
  const backingHeight = Math.round(height * ratio)
  if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
    canvas.width = backingWidth
    canvas.height = backingHeight
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const center: Point = [width / 2, height / 2]
  const scale = Math.min(width / 3.15, height / 2.55)
  const point = (vector: Vec3): Point => {
    const [x, y] = projectVector(vector, yaw)
    return [center[0] + x * scale, center[1] - y * scale]
  }

  const shape = polarityMolecules[molecule]
  const construction = vectorConstruction(molecule, progress)
  ctx.lineCap = 'round'
  if (composition) {
    ctx.setLineDash([4, 5])
    line(ctx, [12, center[1]], [width - 12, center[1]], '#c5d1db', 1)
    line(ctx, [center[0], 10], [center[0], height - 10], '#c5d1db', 1)
    ctx.setLineDash([])
    construction.segments.forEach(({ start, end }, index) =>
      arrow(ctx, point(start), point(end), bondColors[index]!))
    arrow(ctx, center, point(construction.total), '#9f3325', 3.5)
    ctx.fillStyle = '#31485e'
    ctx.beginPath()
    ctx.arc(center[0], center[1], 3, 0, Math.PI * 2)
    ctx.fill()
    return
  }

  shape.bonds.forEach(({ direction }) => line(ctx, center, point(direction), '#a1b0bb', 3))
  shape.bonds.forEach(({ ligand, direction }) => atom(ctx, ligand, point(direction), 13))
  atom(ctx, shape.center, center, 16)

  shape.bonds.forEach(({ direction, weight }, index) => {
    const [x, y] = projectVector(direction, yaw)
    const ratioOnBond = construction.segments[index]!.contribution
    const distance = Math.hypot(x, y)
    if (distance < .05) return
    // Offset the arrow alongside the bond so its direction remains visible.
    const offset: Point = [-y / distance * 12, -x / distance * 12]
    const at = (factor: number): Point => [
      center[0] + offset[0] + x * scale * factor,
      center[1] + offset[1] - y * scale * factor,
    ]
    const start = weight > 0 ? .24 : .83
    arrow(ctx, at(start), at(start + .6 * weight * ratioOnBond), bondColors[index]!)
  })
}
