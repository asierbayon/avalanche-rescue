import assert from 'node:assert/strict'
import test from 'node:test'
import { diggingTime, diggingWork } from '../src/sim/effort.ts'
import { Rescue } from '../src/sim/rescue.ts'

function game(seed = 440) {
  const g = new Rescue({ guided: false, rate: 1 }, seed)
  g.startSearch()
  return g
}

function dig(g: Rescue) {
  g.strike = { ...g.target }
  g.player = g.digSpot
  g.travelMode = 'boots'
  g.tool = 'shovel'
  g.command('dig')
  assert.ok(g.task)
  return g.task.duration
}

test('new rescues vary conditions and retries reproduce them exactly', () => {
  const kinds = new Set<string>()
  const ranges = new Set<number>()
  for (let seed = 0; seed < 100; seed++) {
    const g = game(seed)
    const retry = game(seed)
    assert.deepEqual(g.snow, retry.snow)
    assert.equal(g.receptionRange, retry.receptionRange)
    assert.ok(g.receptionRange >= 28 && g.receptionRange <= 44)
    kinds.add(g.snow.label)
    ranges.add(g.receptionRange)
    g.beaconMode = 'search'
    g.player = { x: g.target.x + g.receptionRange + 1, z: g.target.z }
    assert.equal(Boolean(g.reading), false)
    g.player = { ...g.target }
    assert.equal(g.reading?.distance, g.depth)
  }
  assert.equal(kinds.size, 3)
  assert.ok(ranges.size > 10)
})

test('hurrying spends stamina, downhill gliding recovers it and empty stamina still allows movement', () => {
  const g = game()
  g.player = { x: 0, z: 17 }
  g.tick(5, { forward: 1, right: 0, fast: true })
  assert.ok(g.stamina < 0.9)
  const tired = g.stamina
  g.tick(1, { forward: 1, right: 0, fast: false })
  assert.ok(g.stamina > tired)
  const beforeRest = g.stamina
  const burial = g.burial
  g.tick(2)
  assert.ok(g.stamina > beforeRest)
  assert.equal(g.burial, burial + 2)
  g.stamina = 0
  const position = { ...g.player }
  g.tick(1, { forward: 1, right: 0, fast: true })
  assert.ok(g.player.z > position.z)
  assert.equal(g.stamina, 0)
  g.tick(100)
  assert.equal(g.stamina, 1)
})

test('exhaustion and dense debris increase excavation time without blocking completion', () => {
  const rested = game()
  const tired = game()
  tired.stamina = 0
  const freshTime = dig(rested)
  const tiredTime = dig(tired)
  assert.ok(tiredTime > freshTime * 1.3)
  tired.tick(tiredTime)
  assert.equal(tired.exposed, true)
  assert.equal(tired.digging, 1)

  const loose = game()
  const dense = game()
  loose.snow.resistance = 1.15
  dense.snow.resistance = 2
  assert.ok(dig(dense) > dig(loose) * 1.7)
})

test('digging progress is independent of frame size and cancelling does not grant free work', () => {
  const whole = game()
  const frames = game()
  const resumed = game()
  for (const g of [whole, frames, resumed]) dig(g)
  whole.tick(10)
  for (let i = 0; i < 100; i++) frames.tick(0.1)
  for (let i = 0; i < 10; i++) {
    resumed.tick(1)
    resumed.command('dig')
    resumed.command('dig')
  }
  assert.ok(Math.abs(whole.digging - frames.digging) < 1e-10)
  assert.ok(Math.abs(whole.digging - resumed.digging) < 1e-10)
  assert.ok(Math.abs(whole.stamina - resumed.stamina) < 1e-10)
  const progress = resumed.digging
  resumed.command('dig')
  resumed.tick(5)
  assert.equal(resumed.digging, progress)
  assert.ok(resumed.stamina > whole.stamina)
  resumed.command('dig')
  resumed.tick(resumed.task!.duration)
  assert.equal(resumed.exposed, true)
})

test('dig estimates include exhaustion and stamina uses play time at every clock rate', () => {
  for (const stamina of [0, 0.2, 0.6, 1]) {
    for (const work of [0, 1, 20, 100]) {
      assert.ok(Math.abs(diggingWork(diggingTime(work, stamina), stamina) - work) < 1e-9)
    }
  }
  const slow = game()
  const fast = game()
  fast.options.rate = 8
  dig(slow)
  dig(fast)
  slow.tick(10)
  fast.tick(10)
  assert.equal(slow.stamina, fast.stamina)
  assert.equal(slow.digging, fast.digging)
  assert.equal(fast.burial - slow.burial, 70)
})
