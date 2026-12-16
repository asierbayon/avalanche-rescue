import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { TAU } from '../sim/terrain.ts'
import { up } from './landscape.ts'

export type Triple = [number, number, number]
type Ring = [height: number, xRadius: number, zRadius: number, zOffset?: number]
const body = new T.MeshPhongMaterial({ vertexColors: true, shininess: 19, specular: 0x13181e })
const paint = new Map<number, T.MeshPhongMaterial>()
function tint(color: number) {
  if (!paint.has(color))
    paint.set(color, new T.MeshPhongMaterial({ color, shininess: 19, specular: 0x13181e }))
  return paint.get(color)!
}

function part(geometry: T.BufferGeometry, color: number, point: Triple) {
  const mesh = new T.Mesh(geometry, tint(color))
  mesh.position.set(...point)
  return mesh
}

export function block(size: Triple, point: Triple, color: number, radius = 0.009) {
  return part(
    radius > 0 ? new RoundedBoxGeometry(...size, 1, radius) : new T.BoxGeometry(...size),
    color,
    point,
  )
}

export function oval(size: Triple, point: Triple, color: number) {
  const mesh = part(new T.SphereGeometry(1, 16, 12), color, point)
  mesh.scale.set(...size)
  return mesh
}

export function rod(a: Triple, b: Triple, radius: number, color: number, top = radius, edges = 10) {
  const length = new T.Vector3(...a).distanceTo(new T.Vector3(...b))
  const mesh = part(new T.CylinderGeometry(top, radius, length, edges), color, [0, 0, 0])
  segment(mesh, a, b)
  return mesh
}

export function segment(node: T.Object3D, a: Triple, b: Triple) {
  const start = new T.Vector3(...a),
    end = new T.Vector3(...b)
  node.position.lerpVectors(start, end, 0.5)
  node.quaternion.setFromUnitVectors(up, end.sub(start).normalize())
}

// Rings allow a continuous silhouette and little creases along the fabric.
export function fabric(rings: Ring[], color: number, creases = 0.03, sides = 16) {
  const vertices = [],
    indices = []
  for (let j = 0; j < rings.length; j++) {
    const [y, rx, rz, dz = 0] = rings[j]
    for (let i = 0; i < sides; i++) {
      const angle = (TAU * i) / sides
      const f = 1 + creases * (Math.cos(angle * 4 - j * 3.4) + Math.sin(angle * 3 + j * 0.8))
      vertices.push(
        Math.cos(angle) * rx * f,
        y + Math.sin(angle * 2 + j) * creases * 0.11,
        Math.sin(angle) * rz * f + dz,
      )
      const ix = j * sides + i,
        next = j * sides + ((i + 1) % sides)
      if (j) indices.push(ix - sides, ix, next, ix - sides, next, next - sides)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return part(geometry, color, [0, 0, 0])
}

// Batch all rigid pieces of a moving part. One draw per joint, including straps and fasteners.
export function rigid(...parts: T.Mesh<T.BufferGeometry, T.MeshPhongMaterial>[]) {
  const vertices: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const v = new T.Vector3(),
    transform = new T.Matrix3()
  for (const mesh of parts) {
    const { geometry, material } = mesh
    mesh.updateMatrix()
    transform.getNormalMatrix(mesh.matrix)
    const base = vertices.length / 3
    const positions = geometry.getAttribute('position')
    const directions = geometry.getAttribute('normal')
    const shades = geometry.getAttribute('color')
    for (let i = 0; i < positions.count; i++) {
      v.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrix)
      vertices.push(v.x, v.y, v.z)
      v.fromBufferAttribute(directions, i).applyMatrix3(transform).normalize()
      normals.push(v.x, v.y, v.z)
      if (shades) colors.push(shades.getX(i), shades.getY(i), shades.getZ(i))
      else colors.push(material.color.r, material.color.g, material.color.b)
    }
    if (geometry.index) {
      for (const i of geometry.index.array) indices.push(i + base)
    } else for (let i = 0; i < positions.count; i++) indices.push(i + base)
    geometry.dispose()
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  return new T.Mesh(geometry, body)
}

export const shell = 0xff5011,
  seam = 0x95230c,
  black = 0x101823,
  navy = 0x1c3044,
  metal = 0xaab7c3

export function backpack(rescuer = false) {
  const pack = rescuer ? 0xe43e0a : 0x144058
  const trim = rescuer ? 0xff7927 : 0x285471
  const parts = [
    block([0.368, 0.565, 0.23], [0, 0, 0], pack, 0.089),
    block([0.33, 0.448, 0.112], [0, -0.022, 0.101], black, 0.05),
    block([0.315, 0.437, 0.108], [0, -0.02, 0.121], pack, 0.05),
    block([0.35, 0.138, 0.244], [0, 0.208, 0.012], trim, 0.056),
    block([0.31, 0.095, 0.19], [0, -0.265, 0.015], black, 0.039),
    block([0.33, 0.033, 0.014], [0, 0.145, 0.159], black),
    block([0.07, 0.023, 0.009], [0, 0.077, 0.179], 0xe8f5ff, 0.001),
    block([0.023, 0.07, 0.009], [0, 0.077, 0.179], 0xe8f5ff, 0.001),
    rod([-0.043, 0.272, 0], [-0.019, 0.307, 0], 0.013, black),
    rod([0.043, 0.272, 0], [0.019, 0.307, 0], 0.013, black),
    rod([-0.02, 0.307, 0], [0.02, 0.307, 0], 0.013, black),
  ]
  for (const sign of [-1, 1]) {
    parts.push(
      block([0.031, 0.409, 0.016], [sign * 0.116, -0.042, 0.177], black),
      block([0.021, 0.114, 0.014], [sign * 0.116, -0.248, 0.18], 0x26323b),
      block([0.032, 0.14, 0.028], [sign * 0.173, -0.164, 0.075], navy),
    )
    for (const y of [-0.151, 0.086]) {
      parts.push(
        block([0.035, 0.029, 0.253], [sign * 0.17, y, 0.033], black),
        block([0.094, 0.029, 0.022], [sign * 0.138, y, 0.165], black),
        block([0.05, 0.044, 0.018], [sign * 0.117, y, 0.185], metal, 0.004),
        block([0.026, 0.024, 0.021], [sign * 0.117, y, 0.188], black, 0.003),
      )
    }
  }
  parts.push(
    rod([-0.164, 0.141, 0.143], [-0.174, 0.087, 0.172], 0.007, shell),
    rod([0.144, 0.132, 0.16], [0.16, 0.072, 0.19], 0.007, shell),
  )
  return rigid(...parts)
}

// The front pocket unzips to the right, exposing the folded probe and shovel.
export function rescuePack() {
  const root = new T.Group()
  const closed = backpack(true)
  const open = rigid(
    block([0.368, 0.565, 0.23], [0, 0, 0], 0xe43e0a, 0.089),
    block([0.35, 0.12, 0.235], [0, 0.21, 0], shell, 0.045),
    block([0.31, 0.095, 0.19], [0, -0.265, 0.015], black, 0.039),
    block([0.334, 0.49, 0.07], [0, -0.016, 0.103], black, 0.028),
    block([0.304, 0.46, 0.04], [0, -0.016, 0.124], navy, 0.017),
    block([0.32, 0.46, 0.058], [0.322, -0.016, 0.087], shell, 0.026),
    block([0.29, 0.425, 0.02], [0.321, -0.016, 0.115], black),
    block([0.27, 0.23, 0.02], [0.321, -0.104, 0.128], navy),
    block([0.27, 0.019, 0.022], [0.321, 0.01, 0.132], shell),
  )
  const probe = rigid(
    ...[-0.13, -0.105, -0.08].map((x) => rod([x, -0.22, 0.16], [x, 0.19, 0.16], 0.011, metal)),
    ...[-0.14, 0.12].map((y) => block([0.079, 0.034, 0.033], [-0.105, y, 0.16], 0xffcd25)),
  )
  const shovel = rigid(
    block([0.19, 0.17, 0.04], [0.046, -0.137, 0.16], shell, 0.019),
    block([0.19, 0.024, 0.045], [0.046, -0.22, 0.16], metal),
    rod([0.046, -0.14, 0.18], [0.046, 0.17, 0.18], 0.019, metal),
    rod([-0.029, 0.17, 0.18], [0.121, 0.17, 0.18], 0.022, black),
  )
  root.add(closed, open, probe, shovel)
  return { root, closed, open, probe, shovel }
}

export function ski(color = navy) {
  const pieces = [
    block([0.11, 0.026, 1.55], [0, 0.025, 0.015], color, 0.009),
    block([0.114, 0.009, 1.51], [0, 0.015, 0.018], metal, 0.004),
    block([0.107, 0.026, 0.29], [0, 0.046, 0.012], black, 0.004),
    block([0.085, 0.09, 0.067], [0, 0.083, -0.151], black),
    block([0.095, 0.093, 0.067], [0, 0.095, 0.18], black),
    block([0.11, 0.012, 0.22], [0, 0.042, 0.632], shell, 0.005),
    block([0.11, 0.012, 0.05], [0, 0.042, -0.6], shell, 0.005),
  ]
  const tip = block([0.114, 0.024, 0.207], [0, 0.055, -0.823], color, 0.01)
  tip.rotation.x = 0.34
  const tail = block([0.112, 0.023, 0.104], [0, 0.044, 0.836], color, 0.009)
  tail.rotation.x = -0.26
  pieces.push(tip, tail, oval([0.055, 0.014, 0.046], [0, 0.097, -0.918], shell))
  return rigid(...pieces)
}

export function helmet(openFace = false) {
  const parts = [
    oval([0.139, 0.162, 0.151], [0, 0.009, 0.005], black),
    oval([0.15, 0.122, 0.166], [0, 0.062, 0.009], 0x18222c),
    oval([0.152, 0.025, 0.17], [0, 0.037, 0.003], 0x333d47),
    block([0.166, 0.045, 0.03], [0, 0.022, 0.157], 0x0b111b),
    block([0.055, 0.069, 0.019], [0, 0.043, 0.17], navy),
    block([0.266, 0.112, 0.07], [0, 0, -0.121], black, 0.032),
    block([0.252, 0.091, 0.068], [0, 0.006, -0.135], 0xd86519, 0.032),
    block([0.212, 0.019, 0.062], [0, 0.034, -0.146], 0xffbd5c, 0.009),
    block([0.18, 0.068, 0.047], [0, -0.047, -0.131], 0xc48468, 0.021),
    oval([0.114, 0.082, 0.093], [0, -0.087, -0.065], openFace ? 0xaf6748 : 0x152535),
    oval([0.021, 0.028, 0.026], [0, -0.043, -0.161], 0xc57b5f),
  ]
  if (openFace)
    parts.push(
      oval([0.036, 0.008, 0.013], [0, -0.092, -0.151], 0x502822),
      oval([0.068, 0.053, 0.058], [0, -0.117, -0.069], 0x774633),
    )
  for (const s of [-1, 1]) {
    parts.push(
      oval([0.032, 0.069, 0.054], [s * 0.124, -0.033, 0.01], black),
      block([0.023, 0.044, 0.235], [s * 0.139, 0.017, 0], 0x0c1018),
      block([0.017, 0.033, 0.069], [s * 0.15, 0.015, -0.033], 0xb4bdc9),
      block([0.015, 0.017, 0.04], [s * 0.154, 0.016, -0.034], 0x222d39),
      block([0.013, 0.01, 0.089], [s * 0.046, 0.177, 0.011], 0x090d12, 0.004),
    )
  }
  return rigid(...parts)
}

export function glove() {
  const parts = [
    oval([0.065, 0.081, 0.072], [0, 0, 0], black),
    block([0.108, 0.08, 0.097], [0, 0.003, 0.019], 0x273443, 0.03),
    block([0.102, 0.031, 0.113], [0, 0.055, 0.005], 0x111820, 0.01),
    block([0.045, 0.013, 0.017], [0, 0.047, 0.06], metal, 0.004),
    oval([0.031, 0.049, 0.039], [0.047, -0.015, -0.049], black),
  ]
  for (let k = 0; k < 4; k++) {
    parts.push(oval([0.016, 0.043, 0.046], [k * 0.026 - 0.04, -0.044, -0.025], 0x19222c))
  }
  return rigid(...parts)
}
