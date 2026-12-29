import { pathways, type Bond, type PathwayId, type TrackedAtom } from './organicPathwayModel'

type Point = readonly [number, number]
const width = 432
const height = 228

const startingPositions: Record<string, Point> = {
  C1: [49, 126], C2: [119, 87], C3: [187, 126], C4: [254, 87], Br: [120, 34],
  H2: [118, 145], H31: [187, 180], O: [314, 163], HO: [350, 193], E1: [355, 135], E2: [400, 165],
}

const endOverrides: Record<PathwayId, Record<string, Point>> = {
  substitution: { Br: [360, 78], O: [117, 36], HO: [151, 20] },
  elimination: { Br: [360, 65], H31: [284, 199] },
}

function edge(
  context: CanvasRenderingContext2D, first: Point, last: Point, order: number, colour: string, opacity: number, dotted: boolean,
) {
  if (opacity <= 0) return
  const separation = order === 2 ? 3 : 0
  const theta = Math.atan2(last[1] - first[1], last[0] - first[0])
  context.globalAlpha = opacity
  context.strokeStyle = colour
  context.lineWidth = 2.4
  context.lineCap = 'round'
  context.setLineDash(dotted ? [4, 4] : [])
  for (const offset of order === 2 ? [-separation, separation] : [0]) {
    const dx = -Math.sin(theta) * offset
    const dy = Math.cos(theta) * offset
    context.beginPath()
    context.moveTo(first[0] + dx, first[1] + dy)
    context.lineTo(last[0] + dx, last[1] + dy)
    context.stroke()
  }
  context.globalAlpha = 1
  context.setLineDash([])
}

export function drawPathway(canvas: HTMLCanvasElement, id: PathwayId, selected: TrackedAtom, progress: number) {
  const context = canvas.getContext('2d')
  if (!context) return
  const bounds = canvas.getBoundingClientRect()
  const density = Math.min(2, window.devicePixelRatio || 1)
  const screenWidth = Math.round((bounds.width || width) * density)
  const screenHeight = Math.round((bounds.height || height) * density)
  if (canvas.width !== screenWidth) canvas.width = screenWidth
  if (canvas.height !== screenHeight) canvas.height = screenHeight
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
  context.fillStyle = '#f6faf6'
  context.fillRect(0, 0, width, height)

  const blend = progress * progress * (3 - 2 * progress)
  const pathway = pathways[id]
  const positions = new Map<string, Point>()
  for (const { id: name } of pathway.start.atoms) {
    const start = startingPositions[name]
    if (!start) continue
    const end = endOverrides[id][name] ?? start
    positions.set(name, [start[0] + blend * (end[0] - start[0]), start[1] + blend * (end[1] - start[1])])
  }

  function drawEdge({ a, b, order }: Bond, colour: string, opacity = 1, dotted = false) {
    const first = positions.get(a)
    const last = positions.get(b)
    if (first && last) edge(context!, first, last, order, colour, opacity, dotted)
  }

  function renderEndpointEdges(bonds: readonly Bond[], endpoint: 'from' | 'to', alpha: number) {
    for (const item of bonds) {
      const changed = pathway.changes.some(({ a, b, ...change }) =>
        change[endpoint] === item.order && ((a === item.a && b === item.b) || (a === item.b && b === item.a)))
      const highlight = item.a === selected || item.b === selected
      if (changed) drawEdge(item, endpoint === 'from' ? '#963c32' : '#126c5e', alpha, progress > 0 && progress < 1)
      else if (endpoint === 'from') drawEdge(item, highlight ? '#293a60' : '#577069')
    }
  }

  renderEndpointEdges(pathway.start.bonds, 'from', 1 - blend)
  renderEndpointEdges(pathway.end.bonds, 'to', blend)
  for (const { id: name, element } of pathway.start.atoms) {
    const position = positions.get(name)
    if (!position) continue
    const [x, y] = position
    const hydrogen = element === 'H'
    const radius = hydrogen ? 15 : 19
    context.beginPath()
    context.arc(x, y, radius, 0, Math.PI * 2)
    context.fillStyle = hydrogen ? '#fff' : element === 'O' ? '#f8ddd5' : element === 'Br' ? '#f4e1cc' : '#d9ebe3'
    context.fill()
    context.strokeStyle = name === selected ? '#293a60' : '#61786f'
    context.lineWidth = name === selected ? 3.4 : 1.4
    context.stroke()
    context.fillStyle = '#172f27'
    context.font = `600 ${hydrogen ? 10 : 13}px system-ui, sans-serif`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    const charge = (progress === 0 && name === 'O') || (progress === 1 && name === 'Br') ? '⁻' : ''
    context.fillText(name + charge, x, y + .5)
  }
}
