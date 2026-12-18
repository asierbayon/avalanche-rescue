import assert from 'node:assert/strict'
import test from 'node:test'
import { Rescue, type Command } from '../src/sim/rescue.ts'
import { bearing, distance } from '../src/sim/terrain.ts'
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
  assert.equal(g.searching, false)
  action(g, 'search')
  assert.equal(g.searching, true)
  assert.equal(g.reading, null)
  g.yaw = Math.PI
  assert.equal(prompt(g), null)
})

test('the pack marker turns your view but never teleports gear or the player', () => {
  const g = make()
  g.options.rate = 1
  perform(g, 'pack')
  perform(g, 'beacon')
  perform(g, 'search')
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
  action(g, 'takeProbe')
  perform(g, 'pack')
  assert.equal(g.pack, null)
  assert.equal(g.missingGear, false)
  assert.equal(g.searching, true)
  assert.equal(g.mistakes.has('signalLost'), false)
})

function findMinimum(g: Rescue) {
  const step = (forward: number, right = 0) => g.tick(0.05, { forward, right, fast: false })
  for (let j = 0; j < 3000 && g.reading?.turn !== null; j++) {
    if (g.reading) g.yaw += g.reading.turn!
    step(1)
  }
  assert.equal(g.reading?.turn, null)
  for (const [f, r] of [
    [1, 0],
    [0, 1],
  ]) {
    let best = g.reading!.distance
    let position = { ...g.player }
    for (let j = 0; j < 300; j++) {
      step(f, r)
      const reading = g.reading!.distance
      if (reading < best) {
        best = reading
        position = { ...g.player }
      }
      if (reading > best + 0.18) break
    }
    const yaw = g.yaw
    for (let j = 0; j < 500 && distance(g.player, position) > 0.02; j++) {
      g.yaw = bearing(g.player, position)
      step(1)
    }
    g.yaw = yaw
  }
  // Probe reaches ahead of the boots: stand just short of the minimum.
  for (let j = 0; j < 8; j++) step(-1)
}

// Use only the transceiver readings to approach the burial, bracket the
// minimum in two axes and probe from there. No hidden target coordinates.
test('beacon readings and visible prompts suffice to complete different burials', () => {
  for (let i = 0; i < 36; i++) {
    const g = make(347753 * i)
    action(g, 'assess')
    action(g, 'call')
    action(g, 'beacon')
    action(g, 'search')
    const step = (forward: number, right = 0, dt = 0.1) => g.tick(dt, { forward, right, fast: false })
    findMinimum(g)
    action(g, 'pack')
    action(g, 'pack')
    action(g, 'takeProbe')
    action(g, 'probe')
    if (!g.strike) {
      for (let j = 0; j < 5; j++) step(-1)
      action(g, 'probe')
    }
    assert.ok(g.strike)
    action(g, 'beacon')
    action(g, 'send')
    action(g, 'takeShovel')
    g.yaw = 0
    for (let j = 0; j < 100 && !g.downhill; j++) step(1)
    assert.ok(g.downhill)
    action(g, 'skis')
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
  perform(g, 'search')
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
  perform(g, 'pack')
  perform(g, 'pack')
  perform(g, 'takeShovel')
  perform(g, 'takeProbe')
  perform(g, 'pack')
  action(g, 'probe')
  assert.equal(g.strike, null)
  g.player = { x: g.target.x - 0.46, z: g.target.z }
  g.yaw = Math.PI / 2
  const point = g.probePoint
  action(g, 'probe')
  assert.deepEqual(g.strike, point)
  assert.equal(g.yaw, Math.PI / 2)
  action(g, 'takeShovel')
  assert.ok(g.yaw < 0.5 && g.yaw > 0)
  action(g, 'skis')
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
  perform(g, 'search')
  g.tick(0.1)
  assert.ok(g.reading)
  assert.equal(prompt(g), null)
  perform(g, 'takeProbe')
  action(g, 'pack')
  action(g, 'pack')
  action(g, 'takeProbe')
  action(g, 'probe')
  assert.ok(g.strike)
  assert.equal(prompt(g), null)
  g.player = g.digSpot
  perform(g, 'takeShovel')
  perform(g, 'dig')
  assert.equal(g.task, null)
  assert.match(g.notice!.text, /switch to Send/)
  perform(g, 'beacon')
  assert.equal(g.searching, true)
  perform(g, 'send')
  assert.equal(g.reading, null)
  perform(g, 'takeShovel')
  action(g, 'skis')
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
  perform(g, 'search')
  g.tick(9, { forward: 1, right: 0, fast: false })
  assert.ok(g.reading)
  assert.ok(g.mistakes.has('send'))
})

function rescueWithPackOnRidge(takeShovel: boolean) {
  const g = make(440)
  g.options.rate = 1
  action(g, 'assess')
  action(g, 'call')
  perform(g, 'downhill')
  perform(g, 'pack')
  perform(g, 'pack')
  perform(g, 'takeProbe')
  if (takeShovel) perform(g, 'takeShovel')
  perform(g, 'beacon')
  perform(g, 'search')
  const walk = (steps: number, right = false, fast = false) => {
    for (let i = 0; i < steps; i++) g.tick(0.01, { forward: right ? 0 : 1, right: right ? 1 : 0, fast })
    g.tick(0.01)
  }
  findMinimum(g)
  action(g, 'takeProbe')
  action(g, 'probe')
  const pin = g.strike
  assert.ok(pin)
  action(g, 'beacon')
  action(g, 'send')
  action(g, 'takeShovel')
  if (takeShovel) {
    assert.equal(g.tool, 'shovel')
    assert.ok(g.packDistance > 60)
    assert.equal(g.missingGear, false)
  } else {
    assert.equal(g.missingGear, true)
    assert.equal(g.tool, 'beacon')
    assert.equal(g.searching, false)
    action(g, 'pack')
    for (let i = 0; i < 10000 && g.packDistance > 1.8; i++) walk(10, false, true)
    action(g, 'takeShovel')
    perform(g, 'pack')
    assert.equal(g.pack, null)
    assert.equal(g.strike, pin)
    assert.ok(g.recoveryTime > 200)
    assert.equal(prompt(g)?.[0], 'faceStrike')
    perform(g, 'faceStrike')
    for (let i = 0; i < 2000 && !g.withinReach; i++) walk(10, false, true)
    assert.ok(g.withinReach)
    assert.equal(g.strike, pin)
    assert.ok(g.attempts.length >= 1)
    perform(g, 'takeShovel')
  }
  for (let i = 0; i < 160 && !g.downhill; i++) walk(10)
  assert.equal(g.downhill, true)
  action(g, 'skis')
  action(g, 'dig')
  action(g, 'clear')
  action(g, 'care')
  assert.equal(g.phase, 'result')
  return g
}

test('leaving just the shovel uphill costs a return trip to the same planted probe', () => {
  const forgotten = rescueWithPackOnRidge(false)
  assert.deepEqual([...forgotten.mistakes], ['pack'])
  const prepared = rescueWithPackOnRidge(true)
  assert.equal(prepared.mistakes.size, 0)
  assert.equal(prepared.recoveryTime, 0)
  assert.ok(prepared.pack?.open)
  assert.ok(forgotten.burial - prepared.burial > forgotten.recoveryTime)
})
