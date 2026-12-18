import * as T from 'three'
import { PROBE_LENGTH } from '../sim/probe.ts'
import { BURIED, mix, skiLine, smooth, snowHeight } from '../sim/terrain.ts'
import { slopeNormal, worldPoint } from './landscape.ts'
import {
  backpack,
  black,
  block,
  fabric,
  glove,
  helmet,
  metal,
  navy,
  oval,
  rigid,
  rod,
  seam,
  segment,
  shell,
  ski,
} from './models.ts'
import type { Triple } from './models.ts'

export function jacket() {
  const pieces = [
    fabric(
      [
        [-0.085, 0.19, 0.135, 0.04],
        [-0.066, 0.23, 0.155, 0.04],
        [-0.029, 0.232, 0.16, 0.042],
        [0.038, 0.214, 0.15, 0.026],
        [0.081, 0.227, 0.159, 0.011],
        [0.12, 0.222, 0.148, 0.007],
        [0.155, 0.217, 0.144],
        [0.24, 0.228, 0.163],
        [0.32, 0.239, 0.17],
        [0.418, 0.243, 0.153],
        [0.48, 0.233, 0.149],
        [0.519, 0.18, 0.143],
        [0.551, 0.091, 0.081],
        [0.56, 0, 0],
      ],
      shell,
      0.038,
      24,
    ),
    fabric(
      [
        [0.08, 0.223, 0.154, 0.011],
        [0.14, 0.221, 0.153, 0.005],
      ],
      black,
      0,
      24,
    ),
    block([0.086, 0.06, 0.035], [0, 0.111, -0.146], 0x111d26),
    rod([0, -0.05, -0.13], [0, 0.512, -0.152], 0.007, seam),
    fabric(
      [
        [0.409, 0.128, 0.117, 0.062],
        [0.456, 0.181, 0.155, 0.068],
        [0.5, 0.193, 0.169, 0.056],
        [0.536, 0.192, 0.169, 0.043],
        [0.593, 0.142, 0.139, 0.018],
        [0.566, 0.079, 0.081, 0.021],
      ],
      shell,
      0.065,
      24,
    ),
    oval([0.125, 0.093, 0.132], [0, 0.554, 0.001], black),
  ]
  for (const side of [-1, 1]) {
    pieces.push(
      rod([side * 0.164, 0.175, -0.108], [side * 0.147, 0.454, -0.127], 0.025, black),
      rod([side * 0.147, 0.448, -0.13], [side * 0.14, 0.528, 0.04], 0.027, black),
      rod([side * 0.14, 0.526, 0.04], [side * 0.129, 0.39, 0.19], 0.026, black),
      block([0.034, 0.06, 0.017], [side * 0.156, 0.31, -0.147], 0x586676),
    )
  }
  const pack = backpack()
  pack.position.set(0, 0.291, 0.21)
  pack.rotation.x = -0.08
  return rigid(...pieces, pack)
}

export function boot() {
  const parts = [
    block([0.114, 0.121, 0.287], [0, 0.124, 0.003], 0x2f3743, 0.035),
    block([0.131, 0.037, 0.31], [0, 0.073, 0.006], black),
    block([0.116, 0.172, 0.144], [0, 0.207, 0.065], 0x343f48, 0.03),
    block([0.112, 0.044, 0.13], [0, 0.276, 0.079], black),
  ]
  for (const y of [0.164, 0.229]) parts.push(block([0.139, 0.022, 0.156], [0, y, 0.058], shell))
  return rigid(...parts)
}
function pole() {
  return rigid(
    rod([0, 0.093, 0], [0, -0.125, 0], 0.017, black),
    rod([0, -0.12, 0], [0, -1.16, 0], 0.009, metal, 0.006),
    rod([0, -0.13, 0], [0, -0.57, 0], 0.011, 0x161f24),
    rod([0, -0.45, 0], [0, -0.42, 0], 0.012, shell),
    rod([0, -1.082, 0], [0, -1.067, 0], 0.055, black),
  )
}

function sideParts(sign: number) {
  const thigh = rigid(
    fabric(
      [
        [-0.263, 0.08, 0.096],
        [-0.229, 0.107, 0.115],
        [-0.169, 0.117, 0.113],
        [-0.095, 0.102, 0.108],
        [0.04, 0.122, 0.13],
        [0.16, 0.121, 0.142],
        [0.233, 0.117, 0.115],
        [0.288, 0.082, 0.098],
      ],
      0x202d3c,
      0.043,
    ),
    block([0.039, 0.146, 0.128], [0.095 * sign, 0.037, 0], 0x182330, 0.01),
    block([0.022, 0.008, 0.098], [0.11 * sign, 0.097, 0.011], 0x6b7a81),
  )
  const calf = fabric(
    [
      [-0.21, 0.086, 0.096],
      [-0.18, 0.087, 0.096],
      [-0.135, 0.091, 0.091],
      [-0.084, 0.079, 0.084],
      [0.057, 0.086, 0.095],
      [0.105, 0.097, 0.103],
      [0.196, 0.102, 0.105],
      [0.23, 0.082, 0.085],
    ],
    navy,
    0.046,
  )
  const sleeve = fabric(
    [
      [-0.173, 0.058, 0.078],
      [-0.155, 0.083, 0.091],
      [-0.117, 0.093, 0.095],
      [-0.08, 0.082, 0.084],
      [-0.046, 0.09, 0.077],
      [0.081, 0.098, 0.091],
      [0.132, 0.094, 0.083],
      [0.157, 0.086, 0.077],
      [0.182, 0.059, 0.047],
      [0.19, 0, 0],
    ],
    shell,
    0.044,
  )
  const lower = rigid(
    fabric(
      [
        [-0.162, 0.054, 0.065],
        [-0.135, 0.074, 0.077],
        [-0.06, 0.078, 0.075],
        [0.041, 0.073, 0.077],
        [0.107, 0.083, 0.084],
        [0.134, 0.083, 0.08],
        [0.178, 0.066, 0.069],
      ],
      shell,
      0.05,
    ),
    oval([0.08, 0.081, 0.079], [0, 0.145, 0], shell),
    rod([0, -0.159, 0], [0, -0.134, 0], 0.067, black),
  )
  return { thigh, calf, sleeve, lower, glove: glove(), pole: pole(), boot: boot(), ski: ski() }
}

export class Skier {
  root = new T.Group()
  torso = jacket()
  hips = oval([0.208, 0.143, 0.16], [0, 0, 0], navy)
  head = helmet()
  sides = [sideParts(-1), sideParts(1)]
  constructor() {
    this.root.add(this.torso, this.head, this.hips)
    for (const side of this.sides) this.root.add(...Object.values(side))
    this.root.traverse((node) => {
      node.castShadow = true
    })
  }

  animate(t: number, mirror: number) {
    this.root.visible = t <= BURIED + 0.26
    if (!this.root.visible) return
    const p = skiLine(t, mirror)
    const along = skiLine(t + 0.01, mirror)
    const normal = slopeNormal(p.x, p.z, snowHeight, 0.56)
    const ahead = new T.Vector3(along.x - p.x, 0, p.z - along.z)
    if (ahead.length() < 0.00001) ahead.set(0.7 * mirror, 0, -1)
    ahead.y = -(ahead.x * normal.x + ahead.z * normal.z) / normal.y
    ahead.normalize()
    const across = new T.Vector3().crossVectors(ahead, normal)
    this.root.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(across, normal, ahead.negate()))
    this.root.position.copy(worldPoint(p, 0.021, true))
    this.root.position.y -= smooth(BURIED - 0.14, BURIED + 0.25, t) * 1.35
    const skiSpeed = smooth(0.65, 3, t)
    const lean = Math.sin((p.z - 2) * 0.168) * skiSpeed * 0.24 * mirror
    const push = smooth(0.61, 1.53, t) - smooth(1.57, 2.65, t)
    const crouch = skiSpeed * 0.079 + push * 0.073 + Math.abs(lean) * 0.16 + Math.cos(t * 4) * 0.008
    const hipY = 0.882 - crouch,
      hipZ = 0.202 + crouch * 0.34
    this.hips.position.set(-lean * 0.72, hipY, hipZ)
    this.torso.position.copy(this.hips.position)
    this.torso.rotation.set(-0.171 - skiSpeed * 0.16 - push * 0.21, -lean * 0.9, lean * 0.62, 'ZXY')
    this.head.position
      .set(0, 0.696, -0.03)
      .applyQuaternion(this.torso.quaternion)
      .add(this.hips.position)
    this.head.rotation.set(
      0.16 - 0.075 * skiSpeed,
      mirror * (1 - smooth(0.13, 1.3, t)) * 1.07 - lean,
      0.32 * lean,
    )
    for (const [i, side] of this.sides.entries()) {
      const s = i * 2 - 1
      const ankle: Triple = [s * 0.166, 0.197, 0.03 - lean * s * 0.18]
      const knee: Triple = [s * 0.153 - lean * 0.49, 0.518 - crouch * 0.32, -0.059 - crouch * 0.95]
      const hip: Triple = [s * 0.098 - lean * 0.72, hipY, hipZ]
      side.ski.position.set(ankle[0], 0, ankle[2])
      side.ski.rotation.z = lean * 0.82
      side.boot.position.set(ankle[0], 0, ankle[2])
      side.boot.rotation.z = lean * 0.82
      segment(side.calf, ankle, knee)
      segment(side.thigh, knee, hip)
      const shoulder = new T.Vector3(s * 0.207, 0.423, 0.012)
        .applyQuaternion(this.torso.quaternion)
        .add(this.hips.position)
      const elbow: Triple = [
        shoulder.x + s * (0.119 + skiSpeed * 0.091),
        shoulder.y - 0.274,
        shoulder.z + 0.089 + 0.21 * push,
      ]
      const wrist: Triple = [
        elbow[0] + s * 0.078,
        elbow[1] - 0.118 + 0.08 * skiSpeed,
        elbow[2] - 0.251 + 0.24 * push,
      ]
      segment(side.sleeve, elbow, shoulder.toArray())
      segment(side.lower, wrist, elbow)
      side.sleeve.scale.y = shoulder.distanceTo(new T.Vector3(...elbow)) / 0.286
      side.lower.scale.y = new T.Vector3(...wrist).distanceTo(new T.Vector3(...elbow)) / 0.272
      side.glove.position.set(...wrist)
      side.pole.position.copy(side.glove.position)
      side.pole.rotation.set(
        mix(-0.36, -1.09, skiSpeed) + 0.13 * Math.sin(4 * t + s) - push * 0.32,
        0,
        0.13 * s,
      )
    }
  }
}

export function plantedProbe() {
  const parts = [
    rod([0, 0, 0], [0, PROBE_LENGTH - 0.14, 0], 0.013, 0xf6641b),
    rod([0, PROBE_LENGTH - 0.14, 0], [0, PROBE_LENGTH, 0], 0.016, black),
  ]
  for (let i = 0; i < 24; i++) {
    const y = 0.1 * i
    parts.push(rod([0, y, 0], [0, y + (i % 5 === 0 ? 0.055 : 0.012), 0], 0.014, black))
  }
  return rigid(...parts)
}
