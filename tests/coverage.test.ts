import assert from 'node:assert/strict'
import test from 'node:test'
import { searchCoverage, STRIP_WIDTH } from '../src/sim/coverage.ts'
import { Rescue, type Milestone } from '../src/sim/rescue.ts'
import { slideMask } from '../src/sim/terrain.ts'

// Deliberately sparse replay, one waypoint per second.
function route(points: [number, number][], events: [Milestone, number][] = [['search', 0]]) {
  const g = new Rescue({ guided: false, rate: 1 }, 9)
  g.trail = points.map(([x, z], at) => ({ x, z, at, yaw: 0, mode: 'skis' }))
  g.player = g.trail.at(-1)!
  g.elapsed = points.length - 1
  for (const [id, at] of events) g.log.push({ id, at, pack: null })
  return searchCoverage(g)
}

test('a single diagonal or a stationary search has no passes to compare', () => {
  const diagonal = route([
    [-8, 14],
    [10, 35],
  ])(1)
  assert.ok(diagonal.covered.length)
  assert.equal(diagonal.comparable, false)
  assert.deepEqual(diagonal.gaps, [])
  assert.equal(
    route([
      [0, 12],
      [0, 12],
    ])(1).comparable,
    false,
  )
})

test('strips touching between trail samples cover the entire interval', () => {
  const z = 14 + STRIP_WIDTH
  const coverage = route([
    [-7.4, 14],
    [10.3, 14],
    [10.3, z],
    [-7.4, z],
  ])(3)
  assert.equal(coverage.comparable, true)
  assert.deepEqual(coverage.gaps, [])
})

test('wide turns leave a gap only between passes, which a later pass can fill', () => {
  const at = route([
    [-7, 14],
    [10, 14],
    [10, 38],
    [-7, 38],
    [-7, 26],
    [10, 26],
  ])
  assert.equal(at(1).comparable, false)
  assert.deepEqual(at(5).gaps, [])
  const { gaps } = at(3)
  assert.ok(gaps.some(({ x, z }) => x === -4 && z === 26))
  assert.ok(gaps.every(({ x, z }) => x >= -7 && x < 0 && z > 24 && z < 28 && slideMask(x, z) >= 0.5))
  assert.equal(at(5).comparable, true)
})

test('parallel downhill passes also leave gaps, even when the player crosses in Send', () => {
  const at = route(
    [
      [-14, 32],
      [-14, 60],
      [14, 60],
      [14, 32],
    ],
    [
      ['search', 0],
      ['send', 1],
      ['search', 2],
    ],
  )
  assert.ok(at(3).gaps.some(({ x, z }) => x === 0 && z === 60))
  assert.deepEqual(at(1.9).gaps, [])
})

test('coverage starts in Search and freezes at first signal, even mid-segment', () => {
  const at = route(
    [
      [0, 0],
      [0, 80],
      [12, 80],
      [12, 10],
    ],
    [
      ['search', 0.4],
      ['signal', 0.6],
      ['send', 1],
      ['search', 2],
    ],
  )
  assert.deepEqual(at(0.3).covered, [])
  assert.ok(at(0.5).covered.some(({ z }) => z === 49))
  assert.ok(at(0.5).covered.every(({ z }) => z <= 50))
  assert.deepEqual(at(3), at(0.6))
  const { covered } = at(3)
  assert.ok(covered.length)
  assert.ok(covered.every(({ z }) => z >= 22 && z <= 58))
})
