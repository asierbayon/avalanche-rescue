import { clamp, ground, mix, noise, slideMask, smooth, type Point } from './terrain.ts'

export type TravelMode = 'skis' | 'boots'

export function travelGrade(p: Point, direction: Point) {
  return (
    (ground(p.x + direction.x * 1.5, p.z + direction.z * 1.5) -
      ground(p.x - direction.x * 1.5, p.z - direction.z * 1.5)) /
    3
  )
}

// Stamina per play second. Only forward downhill gliding is restful on skis;
// traversing, pushing on the flat and climbing all require active effort.
// On foot, climbing and breaking trail through powder add separate costs.
export function travelStaminaChange(
  p: Point,
  direction: Point,
  mode: TravelMode,
  forward: number,
  fast: boolean,
) {
  let change = 0.008
  const grade = travelGrade(p, direction)
  if (mode === 'skis') {
    const alignment = Math.max(0, forward) ** 2
    const glide = smooth(0.06, 0.25, -grade) * alignment
    const stepping = -0.014 - 0.012 * (1 - alignment) - 0.025 * Math.min(1, Math.max(0, grade))
    change = mix(stepping, 0.008, glide)
  } else {
    const snow = snowSurface(p)
    const snowEffort = snow.powder * mix(0.024, 0.048, clamp((snow.depth - 0.4) / 0.5, 0, 1))
    const walking = grade > 0 ? -0.006 - 0.04 * Math.min(1, grade) : 0.008
    change = walking - snowEffort
  }
  return change - (fast ? 0.043 : 0)
}

// Use the same slide footprint and deposition progression as the snow mesh.
// This scenario assumes a supportive bed; real bed surfaces can also be weak snow.
export function snowSurface(p: Point) {
  const slid = slideMask(p.x, p.z)
  const debris = slid * smooth(21, 67, p.z)
  const bed = slid - debris
  const powder = 1 - slid
  const depth = 0.65 + 0.25 * noise(p.x / 7 + 31, p.z / 9)
  return {
    powder,
    bed,
    debris,
    depth,
    label: powder > 0.5 ? 'Deep powder' : debris > bed ? 'Rough debris' : 'Exposed bed',
  }
}

// Horizontal metres per play second, tuned for deliberate rescue travel.
// No climbing skins: uphill ski motion represents laborious stepping, not gliding.
// These are scenario estimates, not measured rescue speeds. See docs/movement.md.
export function travelSpeed(
  p: Point,
  direction: Point,
  mode: TravelMode,
  forward: number,
  fast: boolean,
) {
  const s = snowSurface(p)
  const grade = travelGrade(p, direction)
  const uphill = Math.max(0, grade)
  const downhill = Math.max(0, -grade)
  let pace: number
  if (mode === 'boots') {
    const powderPace = mix(0.42, 0.22, clamp((s.depth - 0.4) / 0.5, 0, 1))
    pace =
      ((s.powder * powderPace + s.bed * 1.15 + s.debris * 0.78) * Math.exp(-2.7 * uphill)) /
      (1 + 0.8 * downhill)
  } else {
    const flat = s.powder * 1.35 + s.bed * 1.8 + s.debris * 0.72
    const glide = s.powder * 6 + s.bed * 6.5 + s.debris * 1.8
    const alignment = 0.3 + 0.7 * Math.max(0, forward) ** 2
    pace = (flat + glide * downhill) * alignment * Math.exp(-(3.8 + 1.8 * s.powder) * uphill)
  }
  return Math.max(0.035, pace * (fast ? 1.35 : 1)) / Math.hypot(1, grade)
}
