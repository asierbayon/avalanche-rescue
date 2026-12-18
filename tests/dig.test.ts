import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { contact, digStroke, release } from '../src/sim/dig.ts'
import { Rescue } from '../src/sim/rescue.ts'
import { diggingTime, diggingWork } from '../src/sim/effort.ts'
import { digSurface, Shovel } from '../src/world/shovel.ts'

test('a dig finishes on a whole stroke even after stopping and restarting', () => {
  for (const duration of [4, 30.8, 27.35, 0.16]) {
    const { period } = digStroke({ duration, elapsed: 0 })
    assert.ok(period > 0)
    const end = digStroke({ duration, elapsed: duration - 0.0001 })
    assert.ok(end.phase > 0.99)
    assert.equal(end.index + 1, Math.round(duration / period))
  }
})

test('the shovel cuts into the snow, lifts, casts left and returns continuously', () => {
  const g = new Rescue({ guided: true, rate: 1 }, 440)
  g.startSearch()
  g.tool = 'shovel'
  g.strike = g.target
  g.player = g.digSpot
  g.pitch = -0.84
  g.command('skis')
  g.tick(2.5)
  g.command('dig')
  assert.ok(g.task)
  const task = g.task
  const { workPeriod } = digStroke(task)
  const camera = new PerspectiveCamera()
  camera.rotation.x = g.pitch
  camera.position.y = 1.03
  const shovel = new Shovel()
  camera.add(shovel.root)
  const at = (phase: number, height = 0) => {
    task.elapsed = diggingTime((1 + phase) * workPeriod, task.stamina!)
    shovel.update(
      g,
      camera,
      digSurface(g, () => height),
      0,
      0,
      0,
    )
    return shovel.bladePosition(new Vector3())
  }

  const ready = at(0)
  const cut = at(contact + 0.09)
  assert.ok(ready.y > 0.2)
  assert.ok(cut.y < 0 && cut.z < ready.z)
  assert.ok(at(release).y > 0.25)
  assert.ok(at(0.74).x < cut.x - 0.3)
  assert.ok(at(0.9999).distanceTo(at(1)) < 0.001)
  assert.ok(Math.abs(at(contact + 0.09, -0.6).y + 0.6) < 0.1)
})

test('shovel strokes slow with stamina and stay aligned with work and snow release', () => {
  const work = 40
  const fresh = { stamina: 1, elapsed: 5, duration: diggingTime(work, 1) }
  const tired = { stamina: 0, elapsed: 5, duration: diggingTime(work, 0) }
  const a = digStroke(fresh),
    b = digStroke(tired)
  assert.ok(b.period > a.period * 1.8)
  assert.ok(b.index + b.phase < a.index + a.phase)
  assert.equal(a.workPeriod, b.workPeriod)
  for (const initial of [0, 0.4, 1]) {
    const duration = diggingTime(work, initial)
    const first = digStroke({ elapsed: 0, duration, stamina: initial })
    for (const elapsed of [2, 15, duration - 1e-5]) {
      const stroke = digStroke({ elapsed, duration, stamina: initial })
      assert.ok(
        Math.abs((stroke.index + stroke.phase) * stroke.workPeriod - diggingWork(elapsed, initial)) <
          1e-9,
      )
    }
    const end = digStroke({ elapsed: duration - 1e-5, duration, stamina: initial })
    assert.ok(end.phase > 0.999)
    const released = diggingTime((1 + release) * first.workPeriod, initial)
    assert.ok(digStroke({ elapsed: released + 0.01, duration, stamina: initial }).releaseAge > 0)
    assert.equal(digStroke({ elapsed: released - 0.01, duration, stamina: initial }).releaseAge, 0)
  }
  assert.ok(digStroke({ ...fresh, elapsed: 25 }).period > a.period)
})
