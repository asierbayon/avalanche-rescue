// Deliberately fictional play-time tuning, not physiological estimates.
export const DIG_DRAIN = 0.014

export function diggingWork(seconds: number, stamina: number) {
  const powered = Math.min(seconds, stamina / DIG_DRAIN)
  return 0.5 * seconds + 0.5 * (stamina * powered - (DIG_DRAIN * powered ** 2) / 2)
}

export function diggingTime(work: number, stamina: number) {
  const untilEmpty = stamina / DIG_DRAIN
  const capacity = diggingWork(untilEmpty, stamina)
  if (work >= capacity) return untilEmpty + (work - capacity) / 0.5
  const pace = 0.5 + 0.5 * stamina
  return (2 * work) / (pace + Math.sqrt(pace ** 2 - DIG_DRAIN * work))
}
