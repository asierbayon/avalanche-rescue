import { DIG_DRAIN, diggingTime, diggingWork } from './effort.ts'

// Fit complete strokes to shovel work, not wall-clock time. The same effort
// drives excavation, the blade, airborne snow and impact/release sounds.
export const contact = 0.22
export const release = 0.62

export function digStroke({
  elapsed,
  duration,
  stamina,
}: {
  elapsed: number
  duration: number
  stamina?: number
}) {
  const work = (seconds: number) => (stamina === undefined ? seconds : diggingWork(seconds, stamina))
  const time = (effort: number) => (stamina === undefined ? effort : diggingTime(effort, stamina))
  const total = work(duration)
  const workPeriod = total / Math.max(1, Math.round(total / 1.4))
  const strokes = work(elapsed) / workPeriod
  const index = Math.floor(strokes)
  const pace = stamina === undefined ? 1 : 0.5 + 0.5 * Math.max(0, stamina - DIG_DRAIN * elapsed)
  return {
    index,
    phase: strokes - index,
    period: workPeriod / pace,
    workPeriod,
    contactAge: Math.max(0, elapsed - time((index + contact) * workPeriod)),
    releaseAge: Math.max(0, elapsed - time((index + release) * workPeriod)),
  }
}
