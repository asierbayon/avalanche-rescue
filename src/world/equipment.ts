import * as T from 'three'
import type { Rescue } from '../sim/rescue.ts'
import { TAU, clamp, smooth } from '../sim/terrain.ts'
import { black, block, metal, oval, rigid, rod, shell } from './models.ts'

const rubber = 0x1b242c
const orange = 0xff5e19
const clasp = 0x596c79

function gloveAndCuff() {
  const glove = [
    oval([0.061, 0.069, 0.048], [0.034, -0.018, -0.018], rubber),
    block([0.086, 0.081, 0.092], [0.067, -0.049, -0.009], black, 0.032),
    rod([0.096, -0.062, 0.015], [0.201, -0.231, 0.122], 0.064, 0x124e67, 0.095, 18),
    rod([0.192, -0.218, 0.117], [0.532, -0.552, 0.332], 0.095, 0x15516b, 0.127, 18),
    rod([0.155, -0.157, 0.075], [0.188, -0.212, 0.11], 0.089, 0x195e79, 0.096, 18),
    rod([0.147, -0.145, 0.069], [0.155, -0.157, 0.076], 0.087, 0x0f364c, 0.091, 18),
    rod([0.083, -0.059, 0.01], [0.126, -0.121, 0.057], 0.062, black, 0.074, 18),
    rod([0.112, -0.091, 0.042], [0.132, -0.117, 0.057], 0.076, 0x313d44, 0.076, 18),
  ]
  const tab = block([0.049, 0.024, 0.014], [0.1, -0.063, 0.111], clasp, 0.003)
  tab.rotation.z = 0.48
  glove.push(tab)
  for (let i = 0; i < 4; i++) {
    const y = 0.037 - i * 0.027
    const x = 0.002 + i * 0.002
    const pad = block([0.075 - i * 0.004, 0.028, 0.036], [x + 0.018, y, 0.027], 0x18232d, 0.013)
    pad.rotation.z = 0.13
    glove.push(
      pad,
      oval([0.016, 0.015, 0.028], [x + 0.049, y + 0.003, 0.006], rubber),
      block([0.029, 0.016, 0.006], [x + 0.022, y + 0.002, 0.044], 0x263a4a, 0.003),
    )
  }
  const thumb = oval([0.022, 0.049, 0.024], [0.04, 0.0005, 0.048], 0x22303b)
  thumb.rotation.z = -0.33
  glove.push(thumb)
  return rigid(...glove)
}

function transceiver() {
  const body = [
    block([0.127, 0.224, 0.058], [0, 0, 0], rubber, 0.019),
    block([0.12, 0.214, 0.06], [0, 0.001, 0.007], orange, 0.017),
    block([0.109, 0.182, 0.021], [0, -0.002, 0.033], black, 0.01),
    block([0.095, 0.113, 0.009], [0, 0.018, 0.043], 0x495b62, 0.006),
    block([0.09, 0.107, 0.009], [0, 0.018, 0.045], 0x081a22, 0.004),
    block([0.087, 0.018, 0.023], [0, -0.091, 0.031], black, 0.005),
    block([0.046, 0.016, 0.019], [0.012, -0.091, 0.046], 0xff6e20, 0.004),
    block([0.015, 0.016, 0.006], [0, -0.061, 0.052], 0xf4f5e6, 0.003),
    block([0.061, 0.018, 0.024], [0, 0.11, 0.007], rubber, 0.005),
    block([0.024, 0.011, 0.013], [0, 0.11, 0.025], clasp, 0.003),
    rod([0, -0.061, 0.041], [0, -0.061, 0.051], 0.021, rubber, 0.021, 20),
    rod([0, -0.061, 0.052], [0, -0.061, 0.054], 0.017, clasp, 0.017, 20),
    rod([0, -0.061, 0.054], [0, -0.061, 0.055], 0.013, black, 0.013, 20),
    block([0.003, 0.011, 0.002], [0, -0.061, 0.056], metal, 0.001),
    block([0.011, 0.003, 0.002], [0, -0.061, 0.056], metal, 0.001),
  ]
  for (const side of [-1, 1]) {
    for (const y of [0.094, -0.091]) {
      body.push(rod([side * 0.047, y, 0.03], [side * 0.047, y, 0.039], 0.003, clasp))
    }
    for (let i = 0; i < 5; i++) {
      body.push(block([0.009, 0.003, 0.015], [side * 0.056, -0.064 + 0.008 * i, 0.032], rubber, 0.001))
    }
    body.push(
      rod([side * 0.031, -0.061, 0.044], [side * 0.031, -0.061, 0.051], 0.009, rubber, 0.009, 12),
    )
  }
  for (let i = 0; i < 7; i++)
    body.push(block([0.003, 0.009, 0.003], [-0.025 + 0.006 * i, 0.083, 0.044], 0x42535f, 0.001))
  body.push(oval([0.003, 0.003, 0.002], [0.034, 0.083, 0.044], 0x64ffaf))
  return rigid(...body)
}

function display() {
  const panel = document.createElement('canvas')
  panel.width = 320
  panel.height = 392
  const context = panel.getContext('2d')!
  const texture = new T.CanvasTexture(panel)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  const mesh = new T.Mesh(new T.PlaneGeometry(0.08, 0.098), new T.MeshBasicMaterial({ map: texture }))
  mesh.position.set(0, 0.018, 0.0499)
  let old = ''
  const draw = (g: Rescue) => {
    const ctx = context
    const r = g.reading
    const mode = g.searching ? 'SEARCH' : 'SEND'
    const turn = Math.round((r?.turn || 0) * 48) / 48
    const signal = r ? r.distance.toFixed(1) : '– –'
    const key = mode + signal + turn
    if (key === old) return
    old = key
    ctx.fillStyle = '#102d34'
    ctx.fillRect(0, 0, 320, 392)
    ctx.fillStyle = '#90ffda'
    ctx.font = 'bold 37px monospace'
    ctx.textAlign = 'left'
    ctx.fillText(mode, 15, 47)
    for (let i = 0; i < 4; i++) ctx.fillRect(238 + 16 * i, 20, 11, 24)
    ctx.fillStyle = '#cbffe9'
    ctx.textAlign = 'center'
    if (r?.turn != null) {
      ctx.save()
      ctx.translate(160, 145)
      ctx.rotate(turn)
      ctx.beginPath()
      ctx.moveTo(0, -73)
      ctx.lineTo(62, 58)
      ctx.lineTo(0, 29)
      ctx.lineTo(-62, 58)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    } else {
      ctx.strokeStyle = '#cbffe9'
      ctx.lineWidth = 12
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath()
        ctx.arc(160, 146, 20 * i, 0, TAU)
        ctx.stroke()
      }
    }
    ctx.font = 'bold 117px Arial, sans-serif'
    ctx.fillText(signal, 160, 330, 280)
    ctx.fillStyle = '#9cebcf'
    ctx.font = 'bold 31px monospace'
    ctx.fillText(
      r ? (r.turn === null ? 'FINE  ·  m' : 'DISTANCE  m') : g.searching ? 'SCANNING' : 'TRANSMIT',
      160,
      377,
    )
    texture.needsUpdate = true
  }
  return { mesh, draw }
}

function handUnit() {
  const group = new T.Group()
  const screen = display()
  const hand = gloveAndCuff()
  hand.position.set(0.035, -0.068, -0.014)
  hand.rotation.z = -0.4
  const thumb = oval([0.018, 0.046, 0.021], [0.06, -0.029, 0.033], 0x212d36)
  thumb.rotation.z = 0.18
  group.add(hand, transceiver(), screen.mesh, thumb)
  return { group, draw: screen.draw }
}

function phone() {
  const group = new T.Group()
  const glove = gloveAndCuff()
  glove.position.set(0.028, -0.066, -0.024)
  const phone = rigid(
    block([0.116, 0.223, 0.019], [0, 0, 0], rubber, 0.011),
    block([0.108, 0.212, 0.011], [0, 0, 0.007], black, 0.006),
  )
  const panel = document.createElement('canvas')
  panel.width = 256
  panel.height = 512
  const ctx = panel.getContext('2d')!
  ctx.fillStyle = '#122d45'
  ctx.fillRect(0, 0, 256, 512)
  ctx.fillStyle = '#ff6326'
  ctx.fillRect(115, 70, 26, 72)
  ctx.fillRect(92, 93, 72, 26)
  ctx.fillStyle = 'white'
  ctx.font = 'bold 30px Arial'
  ctx.textAlign = 'center'
  ctx.fillText('RESCUE', 128, 199)
  ctx.font = '22px Arial'
  ctx.fillText('Calling…', 128, 237)
  ctx.fillStyle = '#9dcdec'
  ctx.font = '18px Arial'
  ctx.fillText('VAL D’ANNIVIERS', 128, 344)
  ctx.fillText('2,840 m', 128, 379)
  const texture = new T.CanvasTexture(panel)
  texture.colorSpace = T.SRGBColorSpace
  const screen = new T.Mesh(new T.PlaneGeometry(0.098, 0.193), new T.MeshBasicMaterial({ map: texture }))
  screen.position.z = 0.013
  group.add(glove, phone, screen)
  return group
}

function probe() {
  const parts = [
    rod([0, -0.49, 0], [0, 0.68, 0], 0.011, orange),
    rod([0, -0.1, 0], [0, 0.108, 0], 0.015, rubber),
    rod([0, 0.1, 0], [0, 0.123, 0], 0.016, metal),
    rod([0, -0.49, 0], [0, -0.34, 0], 0.012, metal),
  ]
  for (let y = -0.46; y < 0.62; y += 0.05) parts.push(rod([0, y, 0], [0, y + 0.004, 0], 0.012, black))
  return rigid(...parts)
}

function shovel() {
  const grip = [
    rod([0, -0.337, 0], [0, 0.124, 0], 0.017, metal),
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

// The view models share the camera's perspective. Mobile scales them down to keep
// a usable view of the probe point and the snow ahead.
export class HeldEquipment {
  root = new T.Group()
  private unit = handUnit()
  private phone = phone()
  private probe = probe()
  private shovel = shovel()
  private hand = gloveAndCuff()

  constructor() {
    this.root.add(this.unit.group, this.probe, this.shovel, this.hand, this.phone)
  }

  update(g: Rescue, camera: T.PerspectiveCamera, motion: boolean) {
    const t = g.seconds
    const tool = g.task?.kind === 'call' ? 'phone' : g.tool
    this.root.visible = g.phase === 'rescue' && tool !== 'none' && !g.exposed && !g.missingGear
    if (!this.root.visible) return
    this.unit.group.visible = tool === 'beacon'
    this.phone.visible = tool === 'phone'
    this.probe.visible = tool === 'probe'
    this.shovel.visible = tool === 'shovel'
    this.hand.visible = tool === 'probe' || tool === 'shovel'
    const aspect = camera.aspect
    const narrow = smooth(1.33, 0.48, aspect)
    const moving = clamp(g.moving * 0.52, 0, 1)
    const swing = motion ? Math.sin(g.travelled * 3.8) * moving : 0
    const breath = motion ? Math.cos(t * 2) * 0.004 + swing * 0.009 : 0
    const w = Math.tan((camera.fov * Math.PI) / 360) * aspect
    const size = 1 - narrow * 0.29
    const reach = clamp(w * 0.51 * 0.612, 0.084, 0.476)
    this.root.position.set(reach + swing * 0.012, -0.144 + breath + narrow * 0.053, -0.51)
    this.root.rotation.set(-0.25, -Math.atan2(reach, 0.51), -0.07 + swing * 0.03, 'YXZ')
    this.root.scale.setScalar(size)
    if (tool === 'beacon') this.unit.draw(g)
    if (tool === 'probe') {
      const a = g.task?.kind === 'probe' ? g.task.elapsed : 0
      const stroke = smooth(0, 0.36, a) * (1 - smooth(0.75, 1.3, a))
      this.root.rotation.set(-0.25 + stroke * 0.16, -0.14, 0.29 - stroke * 0.25)
      this.root.position.x *= 1 - stroke * 0.84
      this.root.position.y += 0.07 - stroke * 0.197
      this.root.position.z -= stroke * 0.126
    }
    if (tool === 'shovel') {
      const digging = g.task?.kind === 'dig'
      const stroke = digging ? g.task!.elapsed / 0.94 : 0
      const a = stroke * TAU
      const windup = smooth(0, 0.27, stroke)
      const plunge = Math.sin(a)
      this.shovel.rotation.set(
        -0.44 - 0.29 * windup,
        0.24 + 0.32 * windup,
        0.07 + (2.24 + 0.24 * Math.cos(a)) * windup,
      )
      this.root.rotation.set(-0.18, -0.15, 0.08)
      this.root.position.x -= windup * (0.108 + 0.105 * Math.sin(a + 1.2)) * size
      this.root.position.y += 0.008 + windup * (0.115 - 0.086 * plunge)
      this.root.position.z -= windup * (0.22 + 0.086 * plunge)
    }
  }
}
