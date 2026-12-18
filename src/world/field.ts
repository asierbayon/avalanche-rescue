import * as T from 'three'
import { Footprints } from './footprints.ts'
import { Powder } from './powder.ts'
import type { Rescue } from '../sim/rescue.ts'
import { PROBE_LENGTH } from '../sim/probe.ts'
import {
  BURIED,
  ground,
  mix,
  noise,
  randomSequence,
  skiLine,
  smooth,
  type Point,
} from '../sim/terrain.ts'
import { slopeNormal, up } from './landscape.ts'
import { rescuePack, black, block, glove, helmet, navy, oval, rigid, rod, shell, ski } from './models.ts'
import { boot, jacket, plantedProbe } from './skier.ts'

function surfacePatch(radius: number, color: number, strength: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 80
  const ctx = canvas.getContext('2d')!
  const ramp = ctx.createRadialGradient(40, 40, 0, 40, 40, 40)
  ramp.addColorStop(0, 'white')
  ramp.addColorStop(0.48, 'rgba(255,255,255,.77)')
  ramp.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = ramp
  ctx.fillRect(0, 0, 80, 80)
  const material = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(canvas),
    color,
    transparent: true,
    opacity: strength,
    depthWrite: false,
    side: T.DoubleSide,
  })
  return new T.Mesh(new T.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2), material)
}

function snowDrift(face: boolean) {
  const w = face ? 0.42 : 1.68,
    h = face ? 0.34 : 2.16
  const vertices = [],
    indices = [],
    pieces = face ? 24 : 64
  for (let j = 0; j <= pieces; j++)
    for (let i = 0; i <= pieces; i++) {
      const u = i / pieces - 0.5,
        v = j / pieces - 0.5
      const x = u * w,
        y = v * h + (face ? 0.29 : -0.43)
      const edge = smooth(0.5, 0.38, Math.abs(u)) * smooth(0.5, 0.38, Math.abs(v))
      const rough =
        noise(i * 0.18, j * 0.23) + 0.46 * noise(i * 0.69, j * 0.62) + 0.28 * noise(i * 1.31, j * 1.28)
      const legs = smooth(1.05, 0.56, Math.hypot(x * 1.36, (y + 0.902) * 1.8))
      const side =
        smooth(0.23, 0.35, Math.abs(x)) * smooth(0.89, 0.55, Math.abs(x)) * smooth(0.55, 0.15, y)
      const pile = face
        ? 0.45 * smooth(0.58, 0.22, Math.hypot(u, v * 1.33)) + 0.033 * rough
        : legs * 0.32 + side * 0.24 + 0.088 * rough
      vertices.push(x, y, 0.16 - pile * edge)
      const k = i + j * (pieces + 1)
      if (i && j) indices.push(k - pieces - 2, k, k - pieces - 1, k - pieces - 2, k - 1, k)
    }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return new T.Mesh(geometry, new T.MeshLambertMaterial({ color: 0x9fb8d2 }))
}

function patient() {
  const torso = jacket()
  torso.position.set(0, -0.28, 0)
  const hood = oval([0.173, 0.132, 0.118], [0, 0.298, 0.011], shell)
  const head = helmet(true)
  head.position.set(0, 0.395, -0.038)
  head.rotation.y = -0.19
  const pieces = [torso, hood, head]
  for (const s of [-1, 1]) {
    const hand = glove()
    hand.position.set(s * 0.35, -0.25, -0.143)
    hand.rotation.x = 0.58
    pieces.push(
      rod([s * 0.211, 0.137, 0], [s * 0.31, -0.061, -0.006], 0.094, shell, 0.08),
      oval([0.094, 0.087, 0.084], [s * 0.302, -0.082, -0.023], shell),
      rod([s * 0.303, -0.09, -0.018], [s * 0.35, -0.231, -0.1], 0.083, shell, 0.072),
      oval([0.1, 0.097, 0.101], [s * 0.186, 0.119, 0.005], shell),
      rod([s * 0.339, -0.2, -0.08], [s * 0.345, -0.227, -0.104], 0.074, black),
      rod([s * 0.091, -0.325, 0.015], [s * 0.139, -0.866, -0.069], 0.125, navy, 0.093),
      oval([0.1, 0.109, 0.102], [s * 0.134, -0.84, -0.06], navy),
      rod([s * 0.134, -0.837, -0.064], [s * 0.162, -1.26, 0.006], 0.091, navy, 0.076),
      block([0.149, 0.171, 0.263], [s * 0.165, -1.265, -0.07], black, 0.044),
      block([0.159, 0.035, 0.221], [s * 0.165, -1.24, -0.057], shell, 0.012),
      hand,
    )
  }
  const model = rigid(...pieces)
  model.material = model.material.clone()
  model.material.color.set(0xd1ddee)
  const snow = snowDrift(true)
  const root = new T.Group()
  root.add(model, snow, snowDrift(false))
  // Supine, across the fall line, with the head slightly above the torso.
  root.quaternion.setFromRotationMatrix(
    new T.Matrix4().makeBasis(new T.Vector3(0, 0, -1), new T.Vector3(1, 0, 0), new T.Vector3(0, -1, 0)),
  )
  root.rotateZ(0.13)
  return { root, snow, model }
}

function ring(radius: number, width: number, color: number) {
  const material = new T.MeshBasicMaterial({
    color,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    opacity: 0.94,
  })
  return new T.Mesh(new T.RingGeometry(radius - width, radius, 52).rotateX(-Math.PI / 2), material)
}

function probeMark() {
  const group = new T.Group()
  group.add(
    ring(0.134, 0.012, 0x142437),
    ring(0.122, 0.018, 0xff511f),
    ring(0.104, 0.009, 0xffffff),
    ring(0.012, 0.012, 0xff511f),
  )
  return group
}

function marks(n: number, size: number, ink: number, opacity: number) {
  const dot = surfacePatch(size, ink, opacity)
  const mesh = new T.InstancedMesh(dot.geometry, dot.material, n)
  mesh.frustumCulled = false
  mesh.count = 0
  return mesh
}

function clearingPowder() {
  const rand = randomSequence(3261)
  const n = 95
  const geometry = new T.BufferGeometry()
  const particles = Array.from({ length: n }, () => ({
    u: rand() - 0.5,
    upward: rand() * 0.8 + 0.4,
    outward: rand() * 1.26,
    age: rand() * 0.21,
  }))
  const positions = new T.Float32BufferAttribute(new Float32Array(n * 3), 3)
  geometry.setAttribute('position', positions)
  const material = new T.PointsMaterial({
    color: 0xe0f1ff,
    size: 0.011,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  })
  const cloud = new T.Points(geometry, material)
  cloud.frustumCulled = false
  const update = (g: Rescue) => {
    const job = g.task
    cloud.visible = job?.kind === 'clear'
    if (job?.kind !== 'clear') return
    const t = job.elapsed % 0.81
    const { x, z } = g.target
    const y = ground(x, z) - g.digging * g.depth + 0.32 - job.elapsed * 0.065
    const force = 0.39
    const sin = Math.sin(g.yaw),
      cos = Math.cos(g.yaw)
    for (let i = 0; i < n; i++) {
      const p = particles[i]
      const a = Math.max(0, t - p.age - 0.11)
      const forward = (-1.78 - p.outward) * a * force
      const right = (p.u * 0.39 + a * (1.35 + p.u)) * force
      positions.setXYZ(
        i,
        x + sin * forward + cos * right + 0.32,
        y + 0.03 + a * (p.upward * 3.1 + g.digging * 1.55) * force - 4.905 * a * a,
        -z - cos * forward + sin * right,
      )
    }
    positions.needsUpdate = true
  }
  return { cloud, update }
}

export class Field {
  root = new T.Group()
  readonly probeGrip = new T.Vector3()
  private prints: Footprints
  private pack = rescuePack()
  private packOcclusion = surfacePatch(0.46, 0x18334c, 0.62)
  private pin = plantedProbe()
  private spot = probeMark()
  readonly playerSkis = new T.Group()
  private boots = new T.Group()
  private clue = ski(0xf54f16)
  private holeMarks = marks(40, 0.57, 0x426187, 0.64)
  private touches = marks(80, 0.047, 0x071a38, 0.9)
  private patient = patient()
  private spray = clearingPowder()
  private breath = new Powder(12)
  private next = new T.Object3D()
  private height: (x: number, z: number) => number

  constructor(height: (x: number, z: number) => number) {
    this.height = height
    for (const side of [-1, 1]) {
      const board = ski(0x1b8899)
      board.position.x = side * 0.19
      this.playerSkis.add(board)
      const foot = boot()
      foot.position.x = side * 0.19
      this.boots.add(foot)
    }
    this.playerSkis.add(this.boots)
    this.prints = new Footprints(height)
    this.root.add(
      this.prints.mesh,
      this.pack.root,
      this.packOcclusion,
      this.pin,
      this.spot,
      this.clue,
      this.holeMarks,
      this.touches,
      this.patient.root,
      this.breath.mesh,
      this.spray.cloud,
    )
    this.clue.rotation.set(1.23, 0.32, 0.28)
  }

  private place(obj: T.Object3D, p: Point, y: number, angle: boolean) {
    obj.position.set(p.x, this.height(p.x, p.z) + y, -p.z)
    if (angle) obj.quaternion.setFromUnitVectors(up, slopeNormal(p.x, p.z, this.height, 0.33))
  }
  private setMarks(mesh: T.InstancedMesh, points: Point[], lift: number) {
    const count = Math.min(mesh.instanceMatrix.count, points.length)
    if (count === mesh.count && count === points.length) return
    for (let i = 0; i < count; i++) {
      this.place(this.next, points[points.length - 1 - i], lift, true)
      this.next.updateMatrix()
      mesh.setMatrixAt(i, this.next.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.count = count
  }

  update(g: Rescue) {
    this.root.visible = g.phase !== 'descent'
    const skis = g.droppedSkis ?? { ...g.player, yaw: g.yaw }
    this.place(this.playerSkis, skis, 0.055, true)
    this.playerSkis.rotateY(-skis.yaw)
    this.boots.visible = g.travelMode === 'skis'
    if (g.phase === 'descent') {
      this.holeMarks.count = this.touches.count = 0
      return
    }
    this.prints.update(g)
    const pack = this.pack
    pack.root.visible = this.packOcclusion.visible = !!g.pack
    if (g.pack) {
      this.place(pack.root, g.pack, 0.12, true)
      pack.root.rotateY(-g.pack.yaw).rotateX(-Math.PI / 2)
      pack.closed.visible = !g.pack.open
      pack.open.visible = g.pack.open
      pack.probe.visible = g.pack.open && !g.unpacked.has('probe')
      pack.shovel.visible = g.pack.open && !g.unpacked.has('shovel')
      this.place(this.packOcclusion, g.pack, 0.04, true)
    }
    this.place(
      this.clue,
      { x: mix(skiLine(BURIED, g.mirror).x, g.target.x, 0.49) + g.mirror * 2.1, z: g.target.z - 10.6 },
      -0.15,
      false,
    )
    const probing = g.probing
    this.pin.visible = (!!g.strike || !!probing) && !g.exposed
    if (this.pin.visible) {
      const point = g.strike ?? g.probePoint
      const normal = slopeNormal(point.x, point.z, ground, 1.6)
      this.place(this.pin, point, 0, false)
      this.probeGrip
        .copy(this.pin.position)
        .addScaledVector(normal, Math.min(0.55, PROBE_LENGTH - (probing?.depth ?? g.depth)))
      this.pin.position.addScaledVector(normal, -(probing?.depth ?? g.probeResult?.depth ?? g.depth))
      this.pin.quaternion.setFromUnitVectors(up, normal)
    }
    this.spot.visible = g.strike ? !g.digging : g.tool === 'probe' || g.tool === 'shovel'
    if (this.spot.visible) this.place(this.spot, g.strike ?? g.probePoint, 0.04, true)
    this.holeMarks.visible = this.touches.visible = !g.digging
    this.setMarks(this.holeMarks, g.holes, 0.053)
    this.setMarks(this.touches, g.attempts, 0.019)
    this.spray.update(g)
    this.patient.root.visible = g.digging > 0.47
    if (this.patient.root.visible) {
      const { x, z } = g.target
      this.patient.root.position.set(x, ground(x, z) - g.depth + 0.032, -z)
      this.patient.model.position.z = g.airway ? -0.009 * Math.cos((g.breathPhase * Math.PI) / 1.8) : 0
      this.patient.snow.visible = !g.airway
      this.patient.snow.position.z =
        g.task?.kind === 'clear' ? 0.36 * smooth(0.38, 0.96, g.task.elapsed / g.task.duration) : 0
      if (g.airway) {
        for (let i = 0; i < 12; i++) {
          const a = g.breathPhase - i * 0.071
          if (a < 0 || a > 1.5) continue
          const fade = smooth(0, 0.3, a) * (1 - smooth(0.38, 1.5, a))
          this.breath.puff(
            x + 0.3 - a * 0.04 + Math.sin(2 * i + a * 5) * 0.017,
            this.patient.root.position.y + 0.23 + a * 0.23,
            z - 0.02 + a * (0.046 + 0.06 * Math.sin(i)),
            0.09 + a * 0.29,
            3 * i + a * 0.74,
            fade * 0.119,
            1.12,
          )
        }
      }
    }
    this.breath.finish()
  }
}
