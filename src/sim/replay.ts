import type { Rescue } from './rescue.ts'
import { clamp, mix } from './terrain.ts'

// Only the debrief consumes these records. All times are simulated seconds.
export function replayPosition(g: Rescue, time: number) {
  const at = clamp(time, 0, g.elapsed)
  const path = g.trail
  let low = 0,
    high = path.length
  while (low + 1 < high) {
    const middle = (low + high) >> 1
    if (path[middle].at <= at) low = middle
    else high = middle
  }
  const a = path[low]
  const b = path[high] ?? { ...g.player, at: g.elapsed }
  const t = a.at === b.at ? 1 : (at - a.at) / (b.at - a.at)
  const current = g.log.findLast((entry) => entry.at <= at) ?? g.log[0]
  return { x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), at, current, index: low }
}
