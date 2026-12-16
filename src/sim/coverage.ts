import { replayPosition } from './replay.ts'
import type { Rescue } from './rescue.ts'
import { clamp, mix, slideMask, type Point } from './terrain.ts'

// Practice spacing for this compact map, independent of beacon reception range.
export const STRIP_WIDTH = 20
const radius = STRIP_WIDTH / 2
type Sample = Point & { at: number }
type Cell = Point & { covered: number; crossed: number }
export type Coverage = { covered: Point[]; gaps: Point[]; comparable: boolean }

// A cell is between passes only if the route crosses both sides of it along
// the same row or column. This excludes open flanks and snow still ahead.
function betweenPasses(lines: Cell[][], at: number, between: Set<Cell>) {
  for (const line of lines) {
    const first = line.findIndex((cell) => cell.crossed <= at)
    if (first < 0) continue
    const last = line.findLastIndex((cell) => cell.crossed <= at)
    for (let i = first + 1; i < last; i++) {
      if (line[i].crossed > at) between.add(line[i])
    }
  }
}

export function searchCoverage(g: Rescue) {
  // One square metre per cell. Store first visits so scrubbing backwards
  // restores earlier gaps, including ones filled by a later pass.
  const rows: Cell[][] = []
  const columns = new Map<number, Cell[]>()
  for (let z = 3; z <= 99; z++) {
    const row: Cell[] = []
    rows[z] = row
    for (let x = -30; x <= 30; x++) {
      if (slideMask(x, z) < 0.5) continue
      const cell = { x, z, covered: Infinity, crossed: Infinity }
      row.push(cell)
      if (!columns.has(x)) columns.set(x, [])
      columns.get(x)!.push(cell)
    }
  }

  function sweep(a: Sample, b: Sample) {
    const dx = b.x - a.x
    const dz = b.z - a.z
    const length2 = dx * dx + dz * dz
    if (!length2) return
    const first = Math.ceil(Math.min(a.z, b.z) - radius)
    const last = Math.max(a.z, b.z) + radius
    for (let z = first; z <= last; z++) {
      for (const cell of rows[z] ?? []) {
        if (cell.crossed !== Infinity) continue
        // Project onto the continuous segment so two touching strips leave
        // no artificial gaps between recorded positions.
        const ox = cell.x - a.x
        const oz = cell.z - a.z
        const projection = (ox * dx + oz * dz) / length2
        const t = clamp(projection, 0, 1)
        const d2 = (ox - t * dx) ** 2 + (oz - t * dz) ** 2
        if (d2 > radius ** 2) continue
        if (cell.covered === Infinity) {
          // The leading edge of the strip reaches the cell before the
          // closest approach. Preserve that timing on long replay segments.
          const perpendicular2 = (ox * dz - oz * dx) ** 2 / length2
          const lead = Math.sqrt(Math.max(0, radius ** 2 - perpendicular2) / length2)
          cell.covered = mix(a.at, b.at, clamp(projection - lead, 0, 1))
        }
        if (d2 <= 0.5 ** 2) cell.crossed = mix(a.at, b.at, t)
      }
    }
  }

  // Clip each Search interval at its exact replay positions. Never connect
  // two passes through a Send interval or include the approach to the burial.
  let start: ReturnType<typeof replayPosition> | undefined
  for (const { id, at } of [...g.log, { id: 'end', at: g.elapsed }]) {
    if (id === 'search') start = replayPosition(g, at)
    if (id !== 'send' && id !== 'signal' && id !== 'end') continue
    if (start) {
      const end = replayPosition(g, at)
      let previous: Sample = start
      for (let i = start.index + 1; i <= end.index; i++) {
        sweep(previous, g.trail[i])
        previous = g.trail[i]
      }
      sweep(previous, end)
      start = undefined
    }
    if (id === 'signal') break
  }

  const cells = rows.flat()
  const across = rows.filter(Boolean)
  const downhill = [...columns.values()]
  return (at: number): Coverage => {
    const between = new Set<Cell>()
    betweenPasses(across, at, between)
    betweenPasses(downhill, at, between)
    return {
      covered: cells.filter((cell) => cell.covered <= at),
      gaps: [...between].filter((cell) => cell.covered > at),
      comparable: between.size > 0,
    }
  }
}
