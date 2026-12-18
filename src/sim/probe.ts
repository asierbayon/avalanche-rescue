import { clamp, smooth } from './terrain.ts'

export const PROBE_LENGTH = 2.4
export type ProbeContact = { depth: number; hit: boolean }
export const probeContactTime = (depth: number) => 0.2 + depth / 1.8
export const probeDuration = ({ depth, hit }: ProbeContact) =>
  probeContactTime(depth) + 0.35 + (hit ? 0 : 0.55)

export function probeStroke(elapsed: number, probe: ProbeContact) {
  const at = probeContactTime(probe.depth)
  const withdraw = probe.hit ? 0 : smooth(at + 0.35, probeDuration(probe), elapsed)
  return {
    depth: clamp((elapsed - 0.2) * 1.8, 0, probe.depth) * (1 - withdraw),
    contact: probe.hit && elapsed >= at,
    withdrawing: elapsed > at + 0.35 && !probe.hit,
  }
}
