import * as T from 'three'
import type { Rescue } from '../sim/rescue.ts'
import { distance, mix } from '../sim/terrain.ts'

// A soft cut into the powder with a lighter lip and compressed tread.
function sole() {
  const canvas = document.createElement('canvas')
  canvas.width = 192
  canvas.height = 180
  const ctx = canvas.getContext('2d')!
  const shape = new Path2D(
    'M19 50 Q17 18 42 15 Q71 12 76 40 L71 84 Q62 99 68 124 L67 149 Q66 165 48 165 Q28 164 27 147 L26 122 Q32 105 23 82 Z',
  )
  ctx.filter = 'blur(5px)'
  ctx.lineWidth = 11
  ctx.strokeStyle = '#ffffffbd'
  ctx.stroke(shape)
  ctx.fillStyle = '#345686'
  ctx.fill(shape)
  ctx.filter = 'blur(1.5px)'
  const shade = ctx.createLinearGradient(17, 10, 79, 14)
  shade.addColorStop(0, '#cedff4')
  shade.addColorStop(0.35, '#779cc5')
  shade.addColorStop(0.88, '#43658f')
  shade.addColorStop(1, '#b3cbe8')
  ctx.fillStyle = shade
  ctx.fill(shape)
  ctx.strokeStyle = '#bed7f377'
  ctx.lineWidth = 4
  for (let i = 0; i < 8; i++) {
    const y = 34 + i * 14 + (i > 4 ? 12 : 0)
    ctx.beginPath()
    ctx.moveTo(31, y)
    ctx.lineTo(46, y - 8)
    ctx.lineTo(63, y)
    ctx.stroke()
  }
  ctx.filter = 'blur(2px)'
  ctx.fillStyle = '#54769a'
  ctx.fillRect(124, 0, 40, 180)
  ctx.fillStyle = '#c9dded'
  ctx.fillRect(122, 0, 5, 180)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

const limit = 420,
  columns = 3,
  rows = 6,
  nodes = (columns + 1) * (rows + 1)
const triangles = columns * rows * 2
export class Footprints {
  private positions = new T.BufferAttribute(new Float32Array(limit * nodes * 3), 3).setUsage(
    T.DynamicDrawUsage,
  )
  readonly mesh: T.Mesh
  private trail?: Rescue['trail']
  private index = 0
  private next = 0
  private stride = 0
  private left = false
  private dug = false
  private height: (x: number, z: number) => number

  constructor(height: (x: number, z: number) => number) {
    this.height = height
    const uv = [],
      indices = []
    const geometry = new T.BufferGeometry()
    for (let n = 0; n < limit; n++)
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i <= columns; i++) {
          const a = n * nodes + j * (columns + 1) + i
          uv.push(i / columns, j / rows)
          if (i && j) indices.push(a - columns - 2, a - columns - 1, a, a - columns - 2, a, a - 1)
        }
    geometry.setIndex(indices)
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geometry.setAttribute('position', this.positions)
    geometry.setDrawRange(0, 0)
    this.mesh = new T.Mesh(
      geometry,
      new T.MeshBasicMaterial({ map: sole(), transparent: true, depthWrite: false, opacity: 0.59 }),
    )
    this.mesh.frustumCulled = false
  }

  private stamp(x: number, z: number, angle: number, skis = false) {
    const first = (this.next++ % limit) * nodes
    const cos = Math.cos(angle),
      sin = Math.sin(angle)
    const uv = this.mesh.geometry.getAttribute('uv') as T.BufferAttribute
    let index = first
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= columns; i++) {
        const side = (i / columns - 0.5) * (skis ? 0.14 : 0.235)
        const front = (j / rows - 0.5) * (skis ? 0.48 : 0.44)
        const u = x + cos * side + sin * front,
          v = z - sin * side + cos * front
        uv.setXY(index, (i / columns) * 0.5 + (skis ? 0.5 : 0), j / rows)
        this.positions.setXYZ(index++, u, this.height(u, v) + 0.011, -v)
      }
    uv.needsUpdate = true
    this.positions.addUpdateRange(first * 3, nodes * 3)
  }

  update(g: Rescue) {
    if (this.trail !== g.trail || this.dug !== !!g.digging) {
      this.trail = g.trail
      this.dug = !!g.digging
      this.index = this.next = 0
      this.left = false
      this.stride = 0.28
      this.mesh.geometry.setDrawRange(0, 0)
    }
    const before = this.next
    while (this.index + 1 < this.trail.length) {
      const a = this.trail[this.index++],
        b = this.trail[this.index]
      const length = distance(a, b)
      if (!length) {
        this.stride = 0
        continue
      }
      const speed = (length * g.options.rate) / (b.at - a.at)
      while (this.stride < length) {
        const f = this.stride / length
        const skis = a.mode === 'skis'
        const side = skis ? 0 : this.left ? -0.11 : 0.11
        const x = mix(a.x, b.x, f) + Math.cos(b.yaw) * side
        const z = mix(a.z, b.z, f) - Math.sin(b.yaw) * side
        if (!this.dug || distance({ x, z }, g.target) > 2.6) {
          if (skis) {
            for (const edge of [-0.19, 0.19])
              this.stamp(x + Math.cos(b.yaw) * edge, z - Math.sin(b.yaw) * edge, b.yaw, true)
          } else this.stamp(x, z, b.yaw + side)
        }
        this.stride += skis ? 0.32 : speed < 1.5 ? 0.43 : 0.74
        this.left = !this.left
      }
      this.stride -= length
    }
    if (this.next === before) return
    this.mesh.geometry.setDrawRange(0, Math.min(limit, this.next) * triangles * 3)
    this.positions.needsUpdate = true
  }
}
