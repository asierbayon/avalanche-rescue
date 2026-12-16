import * as T from 'three'
import { contact, digStroke, release } from '../sim/dig.ts'
import type { Rescue } from '../sim/rescue.ts'
import { clamp, mix, offset, randomSequence, smooth } from '../sim/terrain.ts'
import { black, block, fabric, metal, oval, rigid, rod, shell } from './models.ts'

const rubber = 0x1b242c
const orange = 0xff5e19
const clasp = 0x596c79

function shovel() {
  const grip = [
    rod([0, -0.337, 0], [0, 0.14, 0], 0.017, metal),
    rod([0, -0.11, 0], [0, 0.084, 0], 0.022, rubber),
    rod([0, 0.059, 0], [0, 0.071, 0], 0.023, orange),
    rod([0, 0.13, 0], [0, 0.206, 0.012], 0.025, black),
    rod([0, 0.181, 0.011], [0, 0.235, 0.023], 0.026, shell),
  ]
  for (const s of [-1, 1]) {
    grip.push(
      rod([s * 0.052, 0.216, 0.003], [s * 0.052, 0.348, -0.002], 0.005, 0xc33f12, 0.003),
      rod([s * 0.048, 0.261, 0.001], [s * 0.048, 0.261, 0.009], 0.005, clasp),
    )
    grip.push(rod([0, -0.329, 0], [s * 0.066, -0.405, 0], 0.013, black))
  }
  grip.push(rod([-0.066, -0.405, 0], [0.066, -0.405, 0], 0.017, black))
  const group = new T.Group()
  const pos = [],
    idx = [],
    colors = []
  const widths = [0.064, 0.109, 0.116, 0.116, 0.107, 0.1]
  const levels = [0.171, 0.22, 0.292, 0.366, 0.395, 0.403]
  for (let j = 0; j < levels.length; j++) {
    for (let i = 0; i <= 16; i++) {
      const t = (i - 8) / 8
      const ridge = Math.cos(4 * Math.PI * t) * 0.004
      const index = pos.length / 3
      pos.push(widths[j] * t, levels[j], -0.021 + (j - 2) ** 2 * 0.003 + t * t * 0.05 + ridge)
      const c = new T.Color(j === 5 ? metal : j === 4 ? 0xc83b0b : shell)
      colors.push(c.r, c.g, c.b)
      if (j && i) idx.push(index - 18, index - 17, index, index - 18, index, index - 1)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(idx)
  geometry.computeVertexNormals()
  const blade = new T.Mesh(
    geometry,
    new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: 29 }),
  )
  group.add(blade, rigid(...grip))
  return group
}

// Local +Y runs from the D grip to the cutting edge, +Z is the open face.
// Bend the fingers around the bar and attach the sleeve independently at the wrist.
function mitten() {
  const parts = [
    oval([0.059, 0.045, 0.043], [0, -0.022, 0.018], rubber),
    block([0.1, 0.066, 0.035], [0, -0.014, 0.036], black, 0.016),
    block([0.064, 0.035, 0.008], [0, -0.019, 0.055], 0x314354, 0.004),
  ]
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.025
    parts.push(
      block([0.025, 0.035, 0.07], [x, 0.019, 0.009], rubber, 0.012),
      oval([0.014, 0.026, 0.015], [x, 0.006, -0.024], black),
      block([0.022, 0.017, 0.01], [x, 0.015, 0.042], 0x273742, 0.005),
    )
  }
  const thumb = oval([0.023, 0.041, 0.023], [-0.047, -0.018, -0.011], rubber)
  thumb.rotation.z = 0.5
  return rigid(...parts, thumb)
}

function sleeve() {
  return rigid(
    fabric(
      [
        [0.07, 0.063, 0.062],
        [0.14, 0.081, 0.075],
        [0.19, 0.076, 0.072],
        [0.22, 0.084, 0.083],
        [0.42, 0.098, 0.093],
        [0.47, 0.093, 0.09],
        [0.52, 0.105, 0.1],
        [1, 0.13, 0.13],
      ],
      0x15516b,
      0.055,
    ),
    rod([0, 0, 0], [0, 0.12, 0], 0.044, black, 0.067, 16),
    rod([0, 0.073, 0], [0, 0.1, 0], 0.067, 0x2c3943, 0.071, 16),
    rod([0, 0.13, 0], [0, 0.153, 0], 0.084, 0x0f364c, 0.083, 16),
    rod([0, 0.153, 0], [0, 0.179, 0], 0.083, 0x206581, 0.08, 16),
  )
}

const up = new T.Vector3(0, 1, 0)
const across = new T.Vector3(1, 0, 0)
const edge = new T.Vector3(0, 0.403, 0.01)
// The lip steepens as the pit opens. Sample both the cut and the snow
// under the shaft so that the wrists stay above the near wall.
export function digSurface(g: Rescue, height: (x: number, z: number) => number) {
  const reach = g.strike ? clamp(1.75 + g.pitch, 0.41, 1.1) : 0.46
  // Work beside a planted probe, or on the marked spot for a blind dig.
  const side = g.strike ? -0.22 * smooth(0.8, 0.41, reach) : 0.15
  const origin = offset(g.player, g.yaw + Math.PI / 2, side - 0.15)
  const at = (distance: number) => {
    const p = offset(origin, g.yaw, distance)
    return height(p.x, p.z)
  }
  const y = at(reach)
  return { reach, side, y, slope: Math.atan2(at(reach - 0.36) - y, 0.36) }
}

export type DigSurface = ReturnType<typeof digSurface>

// Animate the edge, not the middle of the shaft. The handle lowers to lever
// out the cut, then both hands sweep left and roll the loaded blade over.
function pose(tool: T.Object3D, phase: number, index: number) {
  const drive = smooth(0.035, contact + 0.09, phase)
  const pry = smooth(0.28, 0.5, phase)
  const lift = smooth(0.37, 0.65, phase)
  const cast = smooth(0.51, 0.74, phase)
  const roll = smooth(0.54, 0.75, phase)
  const active = 1 - smooth(0.73, 1, phase)
  const work = drive * active
  const variation = Math.sin(index * 2.4)
  const x = -0.11 + (variation * 0.076 - 0.04) * work - (0.47 + variation * 0.05) * cast * active
  const y = 0.28 - 0.355 * work + (0.11 * pry + 0.46 * lift - 0.17 * cast) * active
  const z = 0.09 - 0.19 * work + (0.16 * pry + 0.085 * lift - 0.19 * cast) * active
  const dip = 0.24 + 0.27 * work - (0.27 * pry + 0.13 * lift - 0.055 * cast) * active
  const yaw = 0.67 + (-0.13 * drive + 0.12 * lift + 0.52 * cast) * active - variation * 0.05 * work
  tool.rotation.set(-Math.PI / 2 - dip, yaw, 0, 'YXZ')
  // Roll about the shaft, after setting its direction.
  tool.rotateY(-0.08 + (0.13 * pry - 1.23 * roll) * active)
  tool.position.copy(edge).applyQuaternion(tool.quaternion).negate()
  tool.position.x += x
  tool.position.y += y
  tool.position.z += z
}

// Packed chunks ride in the scoop. On release they retain the edge's lateral
// motion and separate under gravity, with finer grains spreading further.
function snowLoad() {
  const random = randomSequence(271)
  const pieces = Array.from({ length: 120 }, (_, i) => {
    const spray = i < 36
    const fine = spray || i >= 64
    const x = random() * 0.158 - 0.079
    const y = random() * 0.142 + 0.235
    const mound = Math.max(0, 1 - (x / 0.09) ** 2 - ((y - 0.31) / 0.1) ** 2)
    return {
      spray,
      local: spray
        ? new T.Vector3(x, 0.397, 0.016)
        : new T.Vector3(x, y, 0.025 + random() * 0.044 * mound),
      radius: fine ? 0.003 + random() * 0.009 : 0.018 + random() * 0.023,
      velocity: spray
        ? new T.Vector3(x * 12, 0.6 + random(), -random() * 0.8)
        : new T.Vector3(
            -1.7 - random() * 1.2,
            0.7 + random() * (fine ? 1.6 : 0.8),
            random() * 1.2 - 0.6,
          ),
      spin: random() * 12,
    }
  })
  // Break up the silhouette while keeping coincident triangle corners together.
  const ice = new T.IcosahedronGeometry(1, 1)
  const points = ice.getAttribute('position')
  const vertex = new T.Vector3()
  for (let i = 0; i < points.count; i++) {
    vertex.fromBufferAttribute(points, i)
    vertex.multiplyScalar(1 + 0.24 * Math.sin(11 * vertex.x + 19 * vertex.y - 7 * vertex.z))
    points.setXYZ(i, vertex.x, vertex.y, vertex.z)
  }
  const mesh = new T.InstancedMesh(ice, new T.MeshLambertMaterial({ color: 0xd6e7fa }), pieces.length)
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const chunk = new T.Object3D()
  const impact = new T.Object3D()
  const launch = new T.Object3D()
  function update(tool: T.Object3D, stroke: ReturnType<typeof digStroke>) {
    const { phase, index, period } = stroke
    mesh.visible = phase >= contact
    if (!mesh.visible) return
    pose(impact, contact, index)
    pose(launch, release, index)
    const loadSize = smooth(0.26, 0.41, phase) * (1 - smooth(0.86, 1, phase))
    const spraySize = 1 - smooth(0.33, 0.45, phase)
    mesh.count = 0
    for (const p of pieces) {
      const size = p.radius * (p.spray ? spraySize : loadSize)
      if (!size) continue
      const age = Math.max(0, (phase - (p.spray ? contact : release)) * period)
      const source = p.spray ? impact : age ? launch : tool
      chunk.position.copy(p.local).applyQuaternion(source.quaternion).add(source.position)
      chunk.position.addScaledVector(p.velocity, age)
      chunk.position.y -= 4.905 * age * age
      chunk.rotation.set(p.spin + age * 9, p.spin * age, p.spin)
      chunk.scale.set(size, size * 0.79, size * 1.12)
      chunk.updateMatrix()
      mesh.setMatrixAt(mesh.count++, chunk.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  return { mesh, update }
}

export class Shovel {
  root = new T.Group()
  private tool = shovel()
  private load = snowLoad()
  private arms = [sleeve(), sleeve()]
  private hands = [mitten(), mitten()]
  private direction = new T.Vector3()

  private lastDig = -Infinity
  private lastRoot = new T.Object3D()
  private lastTool = new T.Object3D()

  constructor() {
    const [left, right] = this.hands
    left.position.set(0, -0.008, 0)
    left.rotation.set(0, -1.95, -Math.PI / 2, 'YXZ')
    right.position.set(0, -0.405, 0)
    this.tool.add(left, right)
    this.root.add(this.tool, this.load.mesh, ...this.arms)
  }

  bladePosition(out: T.Vector3) {
    return this.tool.localToWorld(out.set(0, 0.315, 0))
  }

  update(
    g: Rescue,
    camera: T.PerspectiveCamera,
    cut: DigSurface | null,
    narrow: number,
    breath: number,
    swing: number,
  ) {
    const task = g.task?.kind === 'dig' ? g.task : null
    const stroke = task ? digStroke(task) : null
    const work = task ? smooth(0, 0.27, task.elapsed) : 0
    const idle = 1 - narrow * 0.28
    this.root.position.set(
      (0.4 - 0.19 * narrow + swing * 0.018) * idle,
      -0.19 * idle + breath,
      -1.21 * idle,
    )
    this.root.rotation.set(0.81, 0, 0)
    this.root.scale.setScalar(idle)
    if (cut) {
      const gap = camera.position.y - cut.y
      const scale = (Math.hypot(gap, cut.reach) / 1.33) * (1 - 0.16 * narrow)
      const target = this.direction
        .set(cut.side, -gap, -cut.reach)
        .applyAxisAngle(across, -camera.rotation.x)
      this.root.position.lerp(target, work)
      this.root.scale.setScalar(mix(idle, scale, work))
      this.root.rotation.x = mix(0.81, clamp(-camera.rotation.x - cut.slope * 0.78, 0.48, 0.87), work)
    }
    pose(this.tool, stroke?.phase ?? 0, stroke?.index ?? 0)
    if (stroke) {
      this.load.update(this.tool, stroke)
      this.lastDig = g.seconds
      this.lastRoot.position.copy(this.root.position)
      this.lastRoot.rotation.copy(this.root.rotation)
      this.lastRoot.scale.copy(this.root.scale)
      this.lastTool.position.copy(this.tool.position)
      this.lastTool.quaternion.copy(this.tool.quaternion)
    } else {
      this.load.mesh.visible = false
      const elapsed = g.seconds - this.lastDig
      if (elapsed >= 0 && elapsed < 0.26) {
        const weight = 1 - smooth(0, 0.26, elapsed)
        this.root.position.lerp(this.lastRoot.position, weight)
        this.root.rotation.x = mix(this.root.rotation.x, this.lastRoot.rotation.x, weight)
        this.root.scale.lerp(this.lastRoot.scale, weight)
        this.tool.position.lerp(this.lastTool.position, weight)
        this.tool.quaternion.slerp(this.lastTool.quaternion, weight)
      }
    }
    for (const [i, arm] of this.arms.entries()) {
      arm.position
        .copy(this.hands[i].position)
        .applyQuaternion(this.tool.quaternion)
        .add(this.tool.position)
      // Elbows stay down and out as the wrists turn the shaft.
      const toElbow = this.direction
        .set(i === 0 ? -0.58 : 0.63, -0.64, -0.04)
        .sub(this.root.position)
        .divideScalar(this.root.scale.x)
        .applyAxisAngle(across, -this.root.rotation.x)
        .sub(arm.position)
      arm.scale.y = toElbow.length()
      arm.quaternion.setFromUnitVectors(up, toElbow.normalize())
    }
  }
}
