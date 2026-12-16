// Horizontal metres. x is across the slope and positive z points downhill.
// The renderer maps z to -Z so a heading of zero faces into the valley.
export type Point = { x: number; z: number }
export const TAU = 2 * Math.PI
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z)
export const bearing = (a: Point, b: Point) => Math.atan2(b.x - a.x, b.z - a.z)
export const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
export const offset = (p: Point, angle: number, d: number): Point => ({
  x: p.x + d * Math.sin(angle),
  z: p.z + d * Math.cos(angle),
})

export function randomSequence(seed: number) {
  let a = seed | 0
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) | 0
    return (a >>> 0) / 4294967296
  }
}

function hash(i: number, j: number) {
  const k = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801)
  const v = Math.imul(k ^ (k >>> 16), 2246822519)
  return ((v ^ (v >>> 13)) >>> 0) / 2147483648 - 1
}

export function noise(x: number, z: number) {
  const i = Math.floor(x)
  const j = Math.floor(z)
  const u = smooth(0, 1, x - i)
  const v = smooth(0, 1, z - j)
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v)
}

const ramp = (v: number, k: number) => k * Math.log1p(Math.exp(v / k))
export function snowHeight(x: number, z: number) {
  const bowl = Math.abs(x - 3 * Math.sin(z * 0.093))
  const bank = ramp(bowl - 17, 5)
  const rocky = smooth(19, 64, bowl)
  const fall = -0.624 * z + 0.47 * ramp(z - 46, 8) - 0.38 * ramp(z - 121, 8)
  const drift = noise(x * 0.094, z * 0.076) * 0.23 + noise(x * 0.29, z * 0.34) * 0.064
  const edge = bank * 0.27 + rocky * (8 * noise(x / 21, z / 23) + 1.3 * noise(x / 6, z / 5))
  return fall + drift + edge
}

export const crown = (x: number) => 9.1 + 1.15 * Math.sin(x * 0.38) - 0.14 * x + 0.45 * noise(x, 17)
export const runout = (x: number) => 96 - x * x * 0.016 + 2 * noise(x * 0.45, 6)
export function slideWidth(z: number) {
  return 13 + 9 * smooth(8, 57, z) - 4 * smooth(78, 98, z)
}
export function slideMask(x: number, z: number) {
  if (z < 3 || z > 99 || Math.abs(x) > 30) return 0
  const side = Math.abs(x - 2 * Math.sin(z * 0.12)) + 2 * noise(x * 0.22, z * 0.25)
  const w = slideWidth(z)
  return smooth(0, 0.36, z - crown(x)) * smooth(w + 1, w - 2, side) * smooth(0, 2, runout(x) - z)
}
export function deposit(x: number, z: number) {
  const weight = slideMask(x, z)
  if (!weight) return 0
  const volume = smooth(21, 67, z)
  const debris = 0.26 * noise(x * 0.84, z * 0.62) + 0.12 * noise(x * 2.94, z * 2.78)
  return weight * (-0.44 + volume * (1.44 + 0.3 * noise(x / 4, z / 5)) + (0.15 + volume) * debris)
}
export const ground = (x: number, z: number) => snowHeight(x, z) + deposit(x, z)
export const spaceDistance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.z - b.z, ground(a.x, a.z) - ground(b.x, b.z))

// Keep boots and dropped gear in the open corridor between the rock bands.
// The narrow starting couloir widens into the fan below the last sighting.
export function inBounds(p: Point): Point {
  const z = clamp(p.z, -4, 98)
  const width = 11 + 4 * smooth(20, 29, z) + 4.5 * smooth(32, 53, z) - 4.5 * smooth(79, 88, z)
  const left = width - 3.7 * smooth(3, 8, z) * smooth(22, 16, z)
  return { x: clamp(p.x, -left, width), z }
}

export const RELEASE = 4.25
export const BURIED = 6.55
export const SETTLED = 11.4
export function skiLine(t: number, mirror = 1) {
  const z = 3.5 + 1.185 * Math.max(0, t - 1) ** 2
  return { x: mirror * (0.4 + 4.4 * Math.sin((z - 2) * 0.168)), z }
}
export function slideFront(t: number) {
  if (t < RELEASE) return -100
  const u = t - RELEASE
  if (u < 3.6) return 8 + 11.4 * u + 1.45 * u ** 2
  return 99 - 31.168 * Math.max(0, 1 - (u - 3.6) / 3.35) ** 2
}
