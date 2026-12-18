import assert from 'node:assert/strict'
import test from 'node:test'
import { Rescue } from '../src/sim/rescue.ts'
import { distance, ground } from '../src/sim/terrain.ts'
import { snowSurface, travelGrade, travelSpeed, travelStaminaChange } from '../src/sim/travel.ts'
import { prompt, perform } from '../src/ui/prompts.ts'

const powder = { x: 0, z: 0 }
const bed = { x: 0, z: 17 }
const debris = { x: 0, z: 72 }
const downhill = { x: 0, z: 1 }
const uphill = { x: 0, z: -1 }

test('travel surfaces follow the release bed and debris fan, preserving powder outside the slide', () => {
  assert.equal(snowSurface(powder).label, 'Deep powder')
  assert.equal(snowSurface(bed).label, 'Exposed bed')
  assert.equal(snowSurface(debris).label, 'Rough debris')
  assert.equal(snowSurface({ x: 40, z: 72 }).label, 'Deep powder')
  for (let z = 0; z < 98; z += 0.25) {
    const s = snowSurface({ x: 0, z })
    assert.ok(Math.abs(s.powder + s.bed + s.debris - 1) < 1e-9)
  }
})

test('powder rewards flotation, uphill travel is laborious, and debris slows skis', () => {
  const pace = (p: typeof powder, mode: 'boots' | 'skis', direction = downhill) =>
    travelSpeed(p, direction, mode, 1, false)
  assert.ok(pace(powder, 'skis') > 8 * pace(powder, 'boots'))
  assert.ok(pace(powder, 'boots', uphill) < 0.1)
  assert.ok(pace(powder, 'skis', uphill) < 0.1)
  assert.ok(pace(bed, 'boots') > 2 * pace(powder, 'boots'))
  assert.ok(pace(bed, 'skis') > 2 * pace(debris, 'skis'))
  assert.ok(pace(powder, 'skis') > 10 * pace(powder, 'skis', uphill))
  assert.ok(travelSpeed(powder, downhill, 'skis', 0, false) < pace(powder, 'skis') * 0.4)
  assert.ok(travelSpeed(powder, uphill, 'boots', 1, true) < 0.15)
})

test('cross-slope climbs use local height, not just the downhill z axis', () => {
  const p = { x: 18, z: 48 }
  const right = { x: 1, z: 0 }
  const left = { x: -1, z: 0 }
  assert.ok(ground(19.5, 48) > ground(16.5, 48))
  assert.ok(travelSpeed(p, right, 'boots', 1, false) < travelSpeed(p, left, 'boots', 1, false))
})

test('skis start equipped, transitions take time, cancel cleanly and require returning', () => {
  const g = new Rescue({ guided: true, rate: 1 }, 440)
  assert.equal(g.travelMode, 'skis')
  g.startSearch()
  g.command('skis')
  g.tick(1)
  assert.equal(g.travelMode, 'skis')
  g.command('skisOff')
  assert.equal(g.task, null)
  assert.equal(g.droppedSkis, null)
  g.command('skis')
  g.tick(2.5)
  assert.equal(g.travelMode, 'boots')
  const drop = { ...g.droppedSkis! }
  g.tick(1, { forward: 1, right: 0, fast: false })
  assert.ok(distance(g.player, drop) < 0.5)
  g.player = { x: 0, z: 20 }
  g.command('skis')
  assert.equal(g.task, null)
  assert.equal(g.travelMode, 'boots')
  assert.deepEqual(g.droppedSkis, drop)
  assert.equal(g.player.z, 20)
  g.player = drop
  g.command('skis')
  g.tick(3)
  assert.equal(g.travelMode, 'boots')
  g.tick(1)
  assert.equal(g.travelMode, 'skis')
  assert.equal(g.droppedSkis, null)
  assert.deepEqual(
    g.log.filter((e) => e.id.startsWith('skis')).map((e) => e.id),
    ['skisOff', 'skisOn'],
  )
  assert.ok(g.trail.some((p) => p.mode === 'boots'))
})

test('diagonal input cannot boost speed and fine search never speeds up uphill powder', () => {
  const make = () => {
    const g = new Rescue({ guided: true, rate: 1 }, 1)
    g.startSearch()
    return g
  }
  const straight = make(),
    diagonal = make()
  straight.yaw = Math.PI / 4
  straight.tick(0.02, { forward: 1, right: 0, fast: false })
  diagonal.tick(0.02, { forward: 1, right: 1, fast: false })
  assert.ok(diagonal.travelled <= straight.travelled)
  const slow = make()
  slow.yaw = Math.PI
  slow.tool = 'probe'
  slow.tick(0.1, { forward: 1, right: 0, fast: false })
  assert.ok(slow.moving < 0.1)
})

test('ordinary ski steps and flat travel drain stamina while forward downhill gliding restores it', () => {
  const flatDirection = { x: 1, z: 0 }
  assert.ok(Math.abs(travelGrade(debris, flatDirection)) < 0.06)
  const flat = travelStaminaChange(debris, flatDirection, 'skis', 1, false)
  const climb = travelStaminaChange(bed, uphill, 'skis', 1, false)
  assert.ok(flat < 0)
  assert.ok(climb < flat)
  assert.ok(travelStaminaChange(bed, downhill, 'skis', 1, false) > 0)
  for (const forward of [0, -1])
    assert.ok(travelStaminaChange(bed, downhill, 'skis', forward, false) < 0)
  assert.ok(travelStaminaChange(debris, flatDirection, 'skis', 1, true) < flat)

  for (const [yaw, forward, right] of [
    [0, 0, 1],
    [Math.PI / 2, 1, 0],
    [0, -1, 0],
  ]) {
    const g = new Rescue({ guided: false, rate: 1 }, 440)
    g.startSearch()
    g.player = { ...debris }
    g.yaw = yaw
    g.stamina = 0.8
    for (let i = 0; i < 10; i++) g.tick(0.1, { forward, right, fast: false })
    assert.ok(g.travelled > 0)
    assert.ok(g.stamina < 0.8, 'ordinary ski travel must cost stamina')
    const tired = g.stamina
    g.tick(1)
    assert.ok(g.stamina > tired)
  }
})

test('walking uphill or through powder costs stamina without Hurry and the costs combine', () => {
  const walking = (p: typeof powder, direction: typeof downhill, fast = false) =>
    travelStaminaChange(p, direction, 'boots', 1, fast)
  assert.ok(walking(bed, downhill) > 0, 'easy walking on the supportive bed restores stamina')
  assert.ok(walking(bed, uphill) < 0, 'climbing costs stamina even on supportive snow')
  assert.ok(walking(powder, downhill) < 0, 'deep snow costs stamina even downhill')
  assert.ok(walking(powder, { x: 1, z: 0 }) < 0, 'crossing deep snow costs stamina')
  assert.ok(walking(powder, uphill) < walking(powder, downhill))
  assert.ok(walking(powder, uphill) < walking(bed, uphill))
  assert.ok(walking(powder, uphill, true) < walking(powder, uphill))
  const sidehill = { x: 12, z: 48 }
  assert.ok(walking(sidehill, { x: 1, z: 0 }) < walking(sidehill, { x: -1, z: 0 }))

  for (const [point, direction] of [
    [powder, downhill],
    [bed, uphill],
    [sidehill, { x: 1, z: 0 }],
  ]) {
    const g = new Rescue({ guided: false, rate: 1 }, 440)
    g.startSearch()
    g.player = { ...point }
    g.yaw = Math.atan2(direction.x, direction.z)
    g.command('skis')
    g.tick(2.5)
    g.stamina = 0.8
    for (let i = 0; i < 20; i++) g.tick(0.1, { forward: 1, right: 0, fast: false })
    assert.ok(g.stamina < 0.8)
    assert.ok(g.travelled > 0)
    const tired = g.stamina
    g.tick(1)
    assert.ok(g.stamina > tired, 'standing still recovers stamina on difficult ground')
    g.stamina = 0
    const travelled = g.travelled
    g.tick(0.1, { forward: 1, right: 0, fast: false })
    assert.ok(g.travelled > travelled, 'exhaustion must not trap the player')
    assert.equal(g.stamina, 0)
  }
})

test('digging requires completed ski removal, including blind digs and resumed work', () => {
  for (const guided of [true, false]) {
    const g = new Rescue({ guided, rate: 1 }, 440)
    g.startSearch()
    g.tool = 'shovel'
    g.command('dig')
    assert.equal(g.task, null)
    assert.match(g.notice!.text, /Take off your skis/)
    assert.equal(g.holes.length, 0)
    assert.equal(g.mistakes.has('blind'), false)
    g.strike = { ...g.target }
    g.player = g.digSpot
    assert.equal(prompt(g)?.[0], 'skis')
    g.command('dig')
    assert.equal(g.digging, 0)
    assert.equal(
      g.log.some((e) => e.id === 'digging'),
      false,
    )
    perform(g, 'skis')
    g.tick(1)
    perform(g, 'skisOff')
    g.command('dig')
    assert.equal(g.task, null, 'cancelled removal must not unlock digging')
    perform(g, 'skis')
    g.tick(2.5)
    assert.equal(g.travelMode, 'boots')
    assert.equal(prompt(g)?.[0], 'dig')
    perform(g, 'dig')
    g.tick(1)
    const progress = g.digging
    assert.ok(progress > 0)
    perform(g, 'dig')
    perform(g, 'skis')
    g.tick(4)
    g.command('dig')
    assert.equal(g.task, null, 'putting skis back on must block resuming a dig')
    assert.equal(g.digging, progress)
    perform(g, 'skis')
    g.tick(2.5)
    perform(g, 'dig')
    g.tick(g.task!.duration)
    assert.equal(g.exposed, true)
  }
})
