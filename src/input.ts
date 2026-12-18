import { el } from './ui/icons.ts'
import type { Preferences } from './ui/panels.ts'
import { perform, prompt, type Action } from './ui/prompts.ts'
import type { Rescue } from './sim/rescue.ts'
import { clamp, wrap } from './sim/terrain.ts'

const keys: Record<string, Action> = {
  Digit1: 'beacon',
  Digit2: 'takeProbe',
  Digit3: 'takeShovel',
  Digit4: 'pack',
  Digit5: 'skis',
  KeyC: 'call',
  KeyX: 'assess',
  KeyR: 'downhill',
}
const walking = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ShiftLeft',
  'ShiftRight',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
])

type Touch = { id: number; x: number; y: number }
export class Controls {
  private held = new Set<string>()
  private look?: Touch
  private pad?: Touch
  private left = 0
  private forward = 0
  private hurrying = false
  private getGame: () => Rescue | undefined
  private prefs: Preferences

  constructor(active: () => Rescue | undefined, prefs: Preferences) {
    this.getGame = active
    this.prefs = prefs
    const scene = el('#scene')
    const stick = el('#stick')
    document.addEventListener('keydown', (e) => this.press(e))
    document.addEventListener('keyup', (e) => this.held.delete(e.code))
    // A browser can suppress its synthetic click after a swipe or when a
    // second finger is holding the movement stick. Handle equipment taps at
    // release and cancel the compatibility click to avoid toggling twice.
    el('#hud').addEventListener(
      'touchend',
      (event) => {
        for (const contact of event.changedTouches) {
          const button = (contact.target as Element).closest('button')
          if (!button || !event.cancelable) continue
          event.preventDefault()
          const end = document.elementFromPoint(contact.clientX, contact.clientY)
          if (end?.closest('button') === button) button.click()
        }
      },
      { passive: false },
    )
    document.addEventListener('click', (e) => {
      const g = active()
      if (!g) return
      const button = (e.target as HTMLElement).closest('button')
      const command = button?.dataset.action as Action | undefined
      if (command) perform(g, command)
      if (button?.dataset.ui === 'interact') this.interact(g)
      if (button?.dataset.ui === 'skip') g.startSearch()
    })
    scene.addEventListener('contextmenu', (e) => e.preventDefault())
    scene.addEventListener('pointerdown', (e) => {
      if (!active() || this.look) return
      scene.setPointerCapture(e.pointerId)
      this.look = { id: e.pointerId, x: e.clientX, y: e.clientY }
    })
    scene.addEventListener('pointermove', (e) => {
      const drag = this.look,
        g = active()
      if (!drag || !g || drag.id !== e.pointerId || g.phase !== 'rescue') return
      const sensitivity = prefs.sensitivity * (e.pointerType === 'touch' ? 0.0055 : 0.004)
      this.turn(g, (e.clientX - drag.x) * sensitivity, (drag.y - e.clientY) * sensitivity)
      drag.x = e.clientX
      drag.y = e.clientY
    })
    scene.addEventListener('lostpointercapture', (e) => {
      if (this.look?.id === e.pointerId) this.look = undefined
    })
    stick.addEventListener('pointerdown', (e) => {
      if (!active() || this.pad) return
      const rect = stick.getBoundingClientRect()
      this.pad = { id: e.pointerId, x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 }
      stick.setPointerCapture(e.pointerId)
      this.joystick(e)
    })
    stick.addEventListener('pointermove', (e) => this.joystick(e))
    stick.addEventListener('lostpointercapture', (e) => {
      if (this.pad?.id === e.pointerId) this.resetPad()
    })
    window.addEventListener('blur', () => this.reset())
  }

  private turn(g: Rescue, yaw: number, pitch: number) {
    g.yaw = wrap(g.yaw + yaw)
    g.pitch = clamp(g.pitch + pitch, -1.48, 1.25)
  }
  private joystick(e: PointerEvent) {
    if (!this.pad || e.pointerId !== this.pad.id) return
    const max = el('#stick').clientWidth * 0.31
    const x = (e.clientX - this.pad.x) / max,
      y = (e.clientY - this.pad.y) / max
    const length = Math.max(1, Math.hypot(x, y))
    // Leave room at the rim for an ordinary full-speed walk. A little
    // hysteresis avoids a flicker when a finger rests on the boundary.
    this.hurrying = length > (this.hurrying ? 1.76 : 2.05)
    el('#stick').classList.toggle('hurrying', this.hurrying)
    this.left = x / length
    this.forward = -y / length
    el('#stick i').style.transform = 'translate(' + this.left * max + 'px,' + -this.forward * max + 'px)'
  }
  private resetPad() {
    if (!this.pad) return
    this.pad = undefined
    this.hurrying = false
    el('#stick').classList.remove('hurrying')
    this.left = this.forward = 0
    el('#stick i').style.transform = ''
  }
  reset() {
    this.held.clear()
    this.look = undefined
    this.resetPad()
  }

  private interact(g: Rescue) {
    const p = prompt(g)
    if (p) perform(g, p[0])
  }
  private press(e: KeyboardEvent) {
    const g = this.getGame()
    if (!g || e.altKey || e.metaKey || e.ctrlKey) return
    if (walking.has(e.code)) {
      e.preventDefault()
      this.held.add(e.code)
      return
    }
    if (e.code === 'Space' && g.phase === 'descent') {
      e.preventDefault()
      if (!e.repeat) g.startSearch()
      return
    }
    if (e.repeat || g.phase !== 'rescue') return
    if (e.code === 'KeyE') this.interact(g)
    if (e.code === 'KeyM') perform(g, g.searching ? 'send' : 'search')
    if (e.code in keys) perform(g, keys[e.code])
  }

  step(g: Rescue, seconds: number) {
    const value = (key: string) => Number(this.held.has(key))
    if (g.phase === 'descent') {
      g.tick(Math.min(seconds, 0.22))
      return
    }
    const motion = {
      forward: value('KeyW') - value('KeyS') + this.forward,
      right: value('KeyD') - value('KeyA') + this.left,
      fast: this.hurrying || this.held.has('ShiftLeft') || this.held.has('ShiftRight'),
    }
    const yaw = value('ArrowRight') - value('ArrowLeft')
    const pitch = value('ArrowUp') - value('ArrowDown')
    // Small steps keep turns and approach speed stable when a frame is late.
    let remaining = seconds
    while (remaining > 0 && g.phase === 'rescue') {
      const dt = Math.min(remaining, 1 / 45)
      const angle = this.prefs.sensitivity * dt * 1.74
      if (yaw || pitch) this.turn(g, yaw * angle, pitch * angle * 0.72)
      g.tick(dt, motion)
      remaining -= dt
    }
  }
}
