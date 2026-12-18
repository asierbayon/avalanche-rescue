import assert from 'node:assert/strict'
import test from 'node:test'
import { Rescue } from '../src/sim/rescue.ts'
import { PROBE_LENGTH, probeContactTime, probeDuration, probeStroke } from '../src/sim/probe.ts'

function game() {
  const g = new Rescue({ guided: false, rate: 1 }, 440)
  g.startSearch()
  g.tool = 'probe'
  return g
}

test('a first probe strike stops at contact depth, sounds once and remains identified', () => {
  const g = game()
  g.player = { x: g.target.x, z: g.target.z - 0.46 }
  g.command('probe')
  assert.equal(Boolean(g.probeResult), false)
  assert.equal(g.strike, null)
  const point = { ...g.probePoint }
  g.tick(probeContactTime(g.depth) - 0.01)
  assert.equal(g.probing?.contact, false)
  assert.ok(g.probing!.depth < g.depth)
  g.tick(0.02)
  assert.equal(g.probing?.contact, true)
  assert.equal(g.probing?.depth, g.depth)
  assert.equal(g.strike, null)
  g.yaw = Math.PI
  g.tick(0.4)
  assert.deepEqual(g.strike, point)
  assert.deepEqual(g.probeResult, { hit: true, depth: g.depth, point, attempt: 1 })
  assert.equal(g.events.filter((e) => e.kind === 'probeContact').length, 1)
  g.tick(5)
  assert.equal(g.notice, null)
  assert.equal(g.probeResult?.hit, true)
})

test('a missed probe reaches full length and withdraws without revealing the burial depth', () => {
  const g = game()
  g.command('probe')
  g.tick(probeContactTime(PROBE_LENGTH))
  assert.equal(g.probing?.depth, PROBE_LENGTH)
  assert.equal(g.probing?.contact, false)
  g.tick(0.5)
  assert.equal(g.probing?.withdrawing, true)
  assert.ok(g.probing!.depth < PROBE_LENGTH)
  g.tick(1)
  assert.equal(g.strike, null)
  assert.equal(g.tool, 'probe')
  assert.equal(g.probeResult?.depth, PROBE_LENGTH)
  assert.equal(g.probeResult?.hit, false)
  assert.equal(g.events.filter((e) => e.kind === 'probeContact').length, 0)
  const result = g.probeResult
  g.command('probe')
  g.tick(0.1)
  g.command('probe')
  assert.equal(g.attempts.length, 1)
  assert.equal(g.probeResult, result)
})

test('probe insertion uses measured depth and only misses have a withdrawal phase', () => {
  const hit = { hit: true, depth: 0.9 }
  const miss = { hit: false, depth: PROBE_LENGTH }
  assert.ok(probeDuration(hit) < probeDuration(miss))
  assert.equal(probeStroke(probeDuration(hit), hit).depth, hit.depth)
  assert.equal(probeStroke(probeDuration(miss), miss).depth, 0)
})
