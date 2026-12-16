import assert from 'node:assert/strict'
import test from 'node:test'
import { Rescue, formatTime, type Command } from '../src/sim/rescue.ts'
import { BURIED, SETTLED, distance, slideFront, slideMask } from '../src/sim/terrain.ts'

function game(seed = 934) {
  const g = new Rescue({ guided: true, rate: 5 }, seed)
  g.startSearch()
  return g
}
function finish(g: Rescue, command: Command) {
  g.command(command)
  assert.ok(g.task, 'expected ' + command + ' to begin')
  g.tick(g.task.duration)
}
function strike(g: Rescue) {
  g.player = { x: g.target.x, z: g.target.z - 0.46 }
  g.yaw = 0
  g.command('takeProbe')
  finish(g, 'probe')
  assert.ok(g.strike)
}

test('the slide catches the skier, then the debris covers every possible burial', () => {
  for (let i = 0; i < 500; i++) {
    const g = game(i * 9991)
    assert.ok(Math.abs(slideFront(BURIED) - g.lastSeen.z) < 2)
    assert.ok(slideMask(g.target.x, g.target.z) > 0.8)
    assert.ok(g.target.z > g.lastSeen.z)
    assert.ok(g.limit >= 22 * 60 && g.limit <= 29 * 60)
  }
})

test('skipping the animation preserves time under snow and the same search', () => {
  const g = new Rescue({ guided: true, rate: 5 }, 934)
  g.tick(BURIED)
  assert.equal(g.burial, 0)
  g.tick(SETTLED - BURIED)
  assert.equal(g.phase, 'rescue')
  assert.deepEqual(g.target, game().target)
  assert.equal(g.burial, game().burial)
  g.tick(2)
  assert.equal(g.elapsed, 10 + (SETTLED - BURIED))
  assert.equal(formatTime(g.burial), '00:14')
})

test('a pack left at the ridge costs a real return climb and blocks both tools', () => {
  const g = game()
  g.command('pack')
  g.command('beacon')
  assert.equal(g.searching, true)
  g.tick(12, { forward: 1, right: 0, fast: true })
  assert.ok(g.packDistance > 60)
  assert.ok(g.mistakes.has('safety'))
  assert.ok(g.mistakes.has('pack'))
  for (const command of ['takeProbe', 'takeShovel'] as const) {
    g.command(command)
    assert.equal(g.tool, 'beacon')
    assert.ok(g.missingGear)
  }
  g.command('pack')
  assert.ok(g.pack)
  const before = g.burial
  for (let i = 0; i < 1000 && g.packDistance > 1.9; i++) {
    g.tick(0.1, { forward: 1, right: 0, fast: true })
  }
  assert.ok(g.burial - before > 175)
  g.command('pack')
  assert.equal(g.pack, null)
  assert.ok(g.separatedTime > 200)
  g.command('takeShovel')
  assert.equal(g.tool, 'shovel')
})

test('a tool in hand stays with you when you drop the pack', () => {
  const g = game()
  g.command('takeProbe')
  g.command('pack')
  g.command('beacon')
  g.command('takeProbe')
  assert.equal(g.tool, 'probe')
  g.command('takeShovel')
  assert.equal(g.tool, 'probe')
})

test('beacon has a finite range and only gives a minimum distance in fine search', () => {
  const g = game()
  g.command('beacon')
  assert.equal(g.reading, null)
  g.player = { x: g.target.x + 9, z: g.target.z - 18 }
  g.yaw = 0
  assert.ok(g.reading!.turn! < 0)
  g.player = { ...g.target }
  g.tick(0.1)
  assert.equal(g.reading!.distance, g.depth)
  assert.equal(g.reading!.turn, null)
  g.command('beacon')
  assert.equal(g.reading, null)
  assert.ok(g.mistakes.has('send'))
})

test('missed probes and exploratory holes do not unbury the skier', () => {
  const g = game()
  g.command('takeProbe')
  finish(g, 'probe')
  assert.equal(g.attempts.length, 1)
  assert.equal(g.strike, null)
  g.command('takeShovel')
  finish(g, 'dig')
  assert.equal(g.holes.length, 1)
  assert.equal(g.exposed, false)
  assert.ok(g.mistakes.has('blind'))
})

test('the shovel is faster downhill and progress survives interruption', () => {
  const g = game()
  strike(g)
  g.command('takeShovel')
  g.command('dig')
  const slow = g.task!.duration
  g.tick(1)
  const partial = g.digging
  g.command('dig')
  assert.ok(partial > 0)
  assert.equal(g.task, null)
  g.player = g.digSpot
  g.command('dig')
  assert.ok(g.task!.duration < slow * 0.65)
  g.tick(g.task!.duration)
  assert.equal(g.digging, 1)
  assert.equal(g.exposed, true)
  assert.equal(g.airway, false)
})

test('the rescue requires finding the skier, digging, airway, care and help', () => {
  const g = game()
  finish(g, 'assess')
  g.command('beacon')
  strike(g)
  g.player = g.digSpot
  g.command('takeShovel')
  finish(g, 'dig')
  finish(g, 'clear')
  const airway = g.burial
  finish(g, 'care')
  assert.equal(g.phase, 'rescue')
  finish(g, 'call')
  assert.equal(g.phase, 'result')
  assert.equal(g.burial, airway)
  assert.ok(g.elapsed > g.burial)
  assert.ok(g.mistakes.has('lateCall'))
  assert.ok(distance(g.player, g.target) < g.digRange)
})

test('delays can mean brain injury risk, then death, only while buried', () => {
  const g = game()
  g.tick((g.limit / 5) * 0.4)
  assert.equal(g.risk, 'high')
  g.tick((g.limit / 5) * 0.3)
  assert.equal(g.risk, 'critical')
  g.tick((g.limit / 5) * 0.4)
  assert.equal(g.risk, 'fatal')
  assert.equal(g.phase, 'result')
  const t = g.burial
  g.tick(45)
  assert.equal(g.burial, t)
  const other = game()
  strike(other)
  other.player = other.digSpot
  other.command('takeShovel')
  finish(other, 'dig')
  other.tick((other.limit * 0.77 - other.elapsed) / 5)
  finish(other, 'clear')
  other.tick(2000)
  assert.equal(other.risk, 'critical')
  assert.equal(other.phase, 'rescue')
})

test('the entire burial zone and every dropped pack remain reachable on the slope', () => {
  for (let i = 0; i < 100; i++) {
    const g = game(i * 6139)
    g.player = g.digSpot
    const expected = g.player
    g.tick(0.01, { forward: 0, right: 1, fast: true })
    assert.ok(distance(g.player, expected) < 0.1)
    g.yaw = i
    g.tick(30, { forward: 1, right: 0, fast: true })
    assert.ok(Math.abs(g.player.x) < 20 && g.player.z >= -4 && g.player.z <= 98)
    g.command('pack')
    assert.ok(g.packDistance < 2.3)
    g.command('pack')
    assert.equal(g.pack, null)
  }
})

test('the review distinguishes time without gear from time to retrieve it and preserves stationary periods', async () => {
  const { replayPosition } = await import('../src/sim/replay.ts')
  const g = game()
  g.command('pack')
  const place = g.pack
  g.yaw = 0
  const step = () => g.tick(0.05, { forward: 1, right: 0, fast: false })
  for (let i = 0; i < 210; i++) step()
  const stop = g.player
  g.command('takeProbe')
  const needed = g.elapsed
  g.tick(2)
  g.command('takeProbe')
  g.command('pack')
  for (let i = 0; i < 1200 && g.packDistance > 1.5; i++) step()
  g.command('pack')
  assert.equal(g.pack, null)
  assert.ok(g.recoveryTime > 100 && g.recoveryTime < g.separatedTime)
  assert.equal(g.recoveryTime, g.elapsed - needed)
  assert.equal(g.log.filter((e) => e.id === 'needed').length, 1)
  const mid = replayPosition(g, needed + 6)
  assert.ok(distance(mid, stop) < 0.001)
  assert.deepEqual(mid.current.pack, place)
  assert.equal(mid.current.id, 'needed')
  const end = replayPosition(g, Infinity)
  assert.ok(distance(end, g.player) < 0.001)
  assert.equal(end.current.id, 'recovered')
  assert.equal(end.current.pack, null)
})

test('a last sighting can be marked or moved only during the moving snow after burial', () => {
  const g = new Rescue({ guided: false, rate: 1 }, 19)
  const guess = { x: 5, z: 39 }
  const truePoint = { ...g.target }
  g.markSighting(guess)
  assert.equal(g.sighting, null)
  g.tick(BURIED + 0.2)
  g.markSighting(guess)
  assert.deepEqual(g.searchOrigin, guess)
  g.markSighting({ x: -50, z: 100 })
  assert.ok(g.missedMark)
  assert.equal(g.searchOrigin, guess)
  const next = { x: -1, z: 34 }
  g.markSighting(next)
  g.startSearch()
  g.markSighting(guess)
  assert.deepEqual(g.searchOrigin, next)
  assert.deepEqual(g.target, truePoint)
  assert.ok(g.yaw < 0)
})
