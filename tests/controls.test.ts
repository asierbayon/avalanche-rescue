import assert from 'node:assert/strict'
import test from 'node:test'
import { Rescue, type Command } from '../src/sim/rescue.ts'
import { perform, prompt } from '../src/ui/prompts.ts'

const make = (seed = 99) => {
  const g = new Rescue({ guided: true, rate: 5 }, seed)
  g.startSearch()
  return g
}
const action = (g: Rescue, expected: Command) => {
  const p = prompt(g)
  assert.ok(p)
  assert.equal(p[0], expected)
  perform(g, p[0])
  g.tick(g.task?.duration ?? 0.1)
}

test('the primary action offers safety, a call and search without starting them', () => {
  const g = make()
  assert.equal(g.checked, false)
  action(g, 'assess')
  assert.equal(g.called, false)
  action(g, 'call')
  assert.equal(g.searching, false)
  action(g, 'beacon')
  assert.equal(prompt(g), null)
})

test('the pack marker turns your view but never teleports gear or the player', () => {
  const g = make()
  perform(g, 'pack')
  perform(g, 'beacon')
  g.tick(13, { forward: 1, right: 0, fast: false })
  perform(g, 'takeProbe')
  assert.ok(g.missingGear)
  const location = { ...g.player }
  assert.ok(g.packDistance > 40)
  action(g, 'pack')
  assert.deepEqual(g.player, location)
  assert.ok(g.packDistance > 40)
  assert.equal(prompt(g), null)
  while (g.packDistance > 2 && g.phase !== 'result') g.tick(0.125, { forward: 1, right: 0, fast: false })
  action(g, 'pack')
  assert.equal(g.pack, null)
  assert.equal(g.missingGear, false)
  assert.equal(g.searching, true)
  assert.equal(g.mistakes.has('signalLost'), false)
})

// Use only the transceiver readings to approach the burial, bracket the
// minimum in two axes and probe from there. No hidden target coordinates.
test('beacon readings and visible prompts suffice to complete different burials', () => {
  for (let i = 0; i < 36; i++) {
    const g = make(347753 * i)
    action(g, 'assess')
    action(g, 'call')
    action(g, 'beacon')
    const step = (forward: number, right = 0, dt = 0.1) => g.tick(dt, { forward, right, fast: false })
    for (let j = 0; j < 400 && g.reading?.turn !== null; j++) {
      if (g.reading) g.yaw += g.reading.turn!
      step(1)
    }
    assert.equal(g.reading?.turn, null)
    for (const axis of [
      [1, 0],
      [0, 1],
    ]) {
      const [f, r] = axis
      // Walk a line and return halfway across the band of equal lowest values.
      const trace = []
      for (let j = 0; j < 65; j++) {
        trace.push(g.reading!.distance)
        step(f, r)
        if (trace.at(-1)! > Math.min(...trace) + 0.18) break
      }
      const best = Math.min(...trace)
      const halfway = Math.round((trace.indexOf(best) + trace.lastIndexOf(best)) / 2)
      for (let j = trace.length; j > halfway; j--) step(-f, -r)
    }
    action(g, 'takeProbe')
    action(g, 'probe')
    if (!g.strike) {
      for (let j = 0; j < 5; j++) step(-1)
      action(g, 'probe')
    }
    assert.ok(g.strike)
    g.yaw = 0
    for (let j = 0; j < 21; j++) step(1)
    assert.ok(g.downhill)
    action(g, 'takeShovel')
    action(g, 'dig')
    action(g, 'clear')
    action(g, 'care')
    assert.equal(g.phase, 'result')
    assert.notEqual(g.risk, 'fatal')
    assert.equal(g.mistakes.size, 0)
  }
})

test('asking for a missing tool does not disable the beacon or recall the pack', () => {
  const g = make()
  perform(g, 'pack')
  assert.ok(g.packDistance > 0 && g.packDistance < 2.3)
  const drop = g.pack
  perform(g, 'beacon')
  g.tick(14, { forward: 1, right: 0, fast: false })
  assert.ok(g.reading)
  perform(g, 'takeProbe')
  assert.ok(g.missingGear)
  perform(g, 'beacon')
  assert.ok(g.reading)
  assert.equal(g.missingGear, false)
  assert.equal(g.pack, drop)
  perform(g, 'takeShovel')
  assert.ok(g.missingGear)
  assert.equal(g.tool, 'beacon')
})

test('a missed probe, a strike and an interrupted dig all leave useful next actions', () => {
  const g = make()
  perform(g, 'takeProbe')
  action(g, 'probe')
  assert.equal(g.strike, null)
  g.player = { x: g.target.x - 0.46, z: g.target.z }
  g.yaw = Math.PI / 2
  action(g, 'probe')
  assert.ok(g.strike)
  assert.ok(g.yaw < 0.5 && g.yaw > 0)
  action(g, 'takeShovel')
  perform(g, 'dig')
  g.tick(0.5)
  assert.ok(g.task && g.digging > 0)
  assert.equal(prompt(g)?.[2], 'Stop')
  perform(g, 'dig')
  assert.equal(g.task, null)
  g.player = g.digSpot
  assert.equal(prompt(g)?.[2], 'Keep digging')
  action(g, 'dig')
  assert.equal(prompt(g)?.[0], 'clear')
  assert.ok(g.pitch < -0.25)
})

test('unguided play leaves decisions to the player but keeps work controls accessible', () => {
  const g = make()
  g.options.guided = false
  assert.equal(prompt(g), null)
  for (const a of ['assess', 'call'] as const) {
    perform(g, a)
    assert.equal(prompt(g)?.[2], 'Stop')
    g.tick(g.task!.duration)
    assert.equal(prompt(g), null)
  }
  g.player = { ...g.target }
  perform(g, 'beacon')
  g.tick(0.1)
  assert.ok(g.reading)
  assert.equal(prompt(g), null)
  perform(g, 'takeProbe')
  action(g, 'probe')
  assert.ok(g.strike)
  assert.equal(prompt(g), null)
  g.player = g.digSpot
  perform(g, 'takeShovel')
  action(g, 'dig')
  action(g, 'clear')
  action(g, 'care')
  assert.equal(g.phase, 'result')
  assert.equal(g.mistakes.size, 0)
})

test('entering the slide in send mode is visible in the debrief even after switching to search', () => {
  const g = make()
  g.tick(4, { forward: 1, right: 0, fast: false })
  assert.ok(g.mistakes.has('send'))
  assert.ok(g.mistakes.has('safety'))
  perform(g, 'beacon')
  g.tick(9, { forward: 1, right: 0, fast: false })
  assert.ok(g.reading)
  assert.ok(g.mistakes.has('send'))
})

test('leaving only the shovel behind requires returning to the same planted probe', () => {
  const g = make(440)
  action(g, 'assess')
  action(g, 'call')
  perform(g, 'downhill')
  perform(g, 'takeProbe')
  perform(g, 'pack')
  perform(g, 'beacon')
  const walk = (steps: number, right = false, fast = false) => {
    for (let i = 0; i < steps; i++) g.tick(0.01, { forward: right ? 0 : 1, right: right ? 1 : 0, fast })
    g.tick(0.01)
  }
  // Follow the same approach used by the browser test, with a lighter load.
  walk(1429)
  walk(91, true)
  walk(583)
  assert.equal(g.reading?.turn, null)
  action(g, 'takeProbe')
  action(g, 'probe')
  const pin = g.strike
  assert.ok(pin)
  action(g, 'takeShovel')
  assert.equal(g.missingGear, true)
  assert.equal(g.tool, 'none')
  action(g, 'pack')
  for (let i = 0; i < 600 && g.packDistance > 1.8; i++) walk(10, false, true)
  action(g, 'pack')
  assert.equal(g.pack, null)
  assert.equal(g.strike, pin)
  assert.equal(prompt(g)?.[0], 'faceStrike')
  perform(g, 'faceStrike')
  for (let i = 0; i < 200 && !g.withinReach; i++) walk(10, false, true)
  assert.ok(g.withinReach)
  assert.equal(g.strike, pin)
  assert.equal(g.attempts.length, 1)
  action(g, 'takeShovel')
  for (let i = 0; i < 80 && !g.downhill; i++) walk(10)
  assert.equal(g.downhill, true)
  action(g, 'dig')
  action(g, 'clear')
  action(g, 'care')
  assert.equal(g.phase, 'result')
  assert.deepEqual([...g.mistakes], ['pack'])
})
