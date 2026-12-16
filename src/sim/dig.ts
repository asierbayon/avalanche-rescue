// Fit complete strokes into the remaining work, including after an interruption.
export const contact = 0.22
export const release = 0.62

export function digStroke({ elapsed, duration }: { elapsed: number; duration: number }) {
  const period = duration / Math.max(1, Math.round(duration / 1.4))
  const strokes = elapsed / period
  const index = Math.floor(strokes)
  return { index, phase: strokes - index, period }
}
