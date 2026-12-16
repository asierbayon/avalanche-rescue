import { formatTime, labels, type Rescue } from '../sim/rescue.ts'
import { replayPosition } from '../sim/replay.ts'
import { clamp, distance, ground, slideMask, type Point } from '../sim/terrain.ts'

const width = 464,
  height = 216,
  scale = 4
const x = (p: Point) => 34 + p.z * scale
const y = (p: Point) => height / 2 + p.x * scale
const mint = '#7ff1d2',
  yellow = '#ffda68',
  orange = '#ff702f'

// A shaded plan of the same snow surface used by the game. Downhill is to the
// right, so the whole slide fits a phone without shrinking the route markers.
let relief: HTMLCanvasElement | undefined
function terrain() {
  if (relief) return relief
  const base = document.createElement('canvas')
  base.width = width
  base.height = height
  const ctx = base.getContext('2d')!
  const map = ctx.createImageData(width, height)
  const previous = new Float32Array(width)
  for (let row = 0; row < height; row++) {
    let left = 0
    const across = (row - height / 2) / scale
    for (let col = 0; col < width; col++) {
      const z = (col - 34) / scale
      const altitude = ground(across, z)
      const slope = clamp((altitude - left + 0.75 * (previous[col] - altitude)) * 3, -1, 1)
      const band = Math.floor(altitude / 2)
      const contour = band !== Math.floor(previous[col] / 2) || band !== Math.floor(left / 2)
      const ice = slideMask(across, z)
      const light = 18 + (contour ? 11 : 0) + slope * 13
      const i = (row * width + col) * 4
      map.data[i] = light + ice * 16
      map.data[i + 1] = light + 18 + ice * 26
      map.data[i + 2] = light + 34 + ice * 40
      map.data[i + 3] = 255
      previous[col] = left = altitude
    }
  }
  ctx.putImageData(map, 0, 0)
  relief = base
  return base
}

function draw(ctx: CanvasRenderingContext2D, g: Rescue, at: number) {
  const p = replayPosition(g, at)
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.drawImage(terrain(), 0, 0)
  ctx.lineJoin = ctx.lineCap = 'round'
  const route = new Path2D()
  route.moveTo(x(g.trail[0]), y(g.trail[0]))
  for (let i = 1; i <= p.index; i++) route.lineTo(x(g.trail[i]), y(g.trail[i]))
  route.lineTo(x(p), y(p))
  ctx.strokeStyle = '#07192d'
  ctx.lineWidth = 5
  ctx.stroke(route)
  ctx.lineWidth = 2.8
  ctx.strokeStyle = orange
  ctx.stroke(route)
  const disc = (point: Point, radius: number, fill: string) => {
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.arc(x(point), y(point), radius, 0, Math.PI * 2)
    ctx.fill()
  }
  const label = (point: Point, text: string, dy: number, color = '#fff') => {
    ctx.font = 'bold 15px Inter, sans-serif'
    ctx.textAlign = 'center'
    const horizontal = clamp(x(point), 35, width - 35)
    const vertical = clamp(y(point) + dy, 17, height - 9)
    ctx.lineWidth = 3.5
    ctx.strokeStyle = '#0b1d31'
    ctx.strokeText(text, horizontal, vertical)
    ctx.fillStyle = color
    ctx.fillText(text, horizontal, vertical)
  }
  const start = g.trail[0]
  disc(start, 5, 'white')
  label(start, 'Start', -16)
  ctx.beginPath()
  ctx.moveTo(x(g.lastSeen), y(g.lastSeen) - 6)
  ctx.lineTo(x(g.lastSeen) + 6, y(g.lastSeen))
  ctx.lineTo(x(g.lastSeen), y(g.lastSeen) + 6)
  ctx.lineTo(x(g.lastSeen) - 6, y(g.lastSeen))
  ctx.closePath()
  ctx.fillStyle = '#afc6e1'
  ctx.fill()
  label(g.lastSeen, 'Last seen', -17, '#c1d7ec')
  if (g.sighting) {
    disc(g.sighting, 6, '#091f31')
    disc(g.sighting, 4, '#ffca9c')
    label(g.sighting, 'Your mark', g.sighting.x > 16 ? -20 : 26, '#ffca9c')
  }
  disc(g.target, 10, '#081d31')
  disc(g.target, 7, mint)
  const nearHead = distance(p, { x: g.target.x - 4, z: g.target.z }) < 5
  label(g.target, 'Léo', nearHead ? 26 : -17, mint)
  const bag = p.current.pack
  if (bag) {
    ctx.fillStyle = yellow
    ctx.fillRect(x(bag) - 6, y(bag) - 6, 12, 12)
    label(bag, 'Pack', bag.x > 16 ? -18 : 27, yellow)
  }
  disc(p, 6, 'white')
  disc(p, 4, orange)
  ctx.strokeStyle = 'white'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(x(p), y(p), 11, 0, Math.PI * 2)
  ctx.stroke()
  ctx.textAlign = 'left'
  ctx.font = 'bold 13px monospace'
  ctx.fillStyle = '#d9e9fb'
  ctx.fillText('DOWNHILL →', 15, 23)
  ctx.fillRect(width - 60, height - 16, 10 * scale, 1.5)
  ctx.fillText('10 m', width - 55, height - 21)
  return p.current
}

export function reviewMarkup(g: Rescue) {
  return `<details id="review"><summary>Review search route and timeline</summary>
    ${g.sighting ? '<p class="note">Your mark was ' + distance(g.sighting, g.lastSeen).toFixed(1) + ' m from the last sighting.</p>' : ''}
    <div class="review-meta"><span>${Math.round(g.travelled)} m travelled</span><span>${g.depth.toFixed(1)} m deep</span><span>${g.options.rate}× clock</span></div>
    <canvas width="${width * 2}" height="${height * 2}" role="img" aria-label="Your search route in orange, from the ridge past the last sighting. Léo’s burial site is green."></canvas>
    <div class="scrub"><time></time><input type="range" min="0" step="any" max="${g.elapsed}" value="${g.elapsed}" aria-label="Replay search route"><time>${formatTime(g.elapsed)}</time></div>
    <ol class="timeline">${g.log.map(({ id, at }) => `<li><button type="button"><span>${labels[id]}</span><time>${formatTime(at)}</time></button></li>`).join('')}</ol>
  </details>`
}

export function connectReview(root: HTMLElement, g: Rescue) {
  const review = root.querySelector<HTMLDetailsElement>('#review')!
  const slider = review.querySelector('input')!
  const current = review.querySelector('time')!
  const canvas = review.querySelector('canvas')!
  const buttons = review.querySelectorAll('button')
  const refresh = () => {
    const at = slider.valueAsNumber
    const entry = draw(canvas.getContext('2d')!, g, at)
    current.textContent = formatTime(at)
    slider.setAttribute('aria-valuetext', formatTime(at) + ' · ' + labels[entry.id])
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(g.log[i] === entry)))
  }
  buttons.forEach((button, i) =>
    button.addEventListener('click', () => {
      slider.value = String(g.log[i].at)
      refresh()
      canvas.scrollIntoView({ block: 'nearest' })
    }),
  )
  slider.addEventListener('input', refresh)
  review.addEventListener('toggle', () => {
    if (review.open) {
      refresh()
      review.querySelector('.scrub')!.scrollIntoView({ block: 'nearest' })
    }
  })
}
