import './ui/menu.css'
import './ui/hud.css'
import { Hud } from './ui/hud.ts'
import { Controls } from './input.ts'
import './ui/panels.css'
import { injectIcons, el } from './ui/icons.ts'
import { Panels, getPreferences, applyPreferences, updateScreenButton } from './ui/panels.ts'
import { Soundscape } from './sound.ts'
import { Rescue } from './sim/rescue.ts'
import type { RescueWorld } from './world/world.ts'

const prefs = getPreferences()
const audio = new Soundscape()
audio.enabled = prefs.sound
const panels = new Panels(prefs)
const home = el('#home'),
  play = el('#play')
const loading = el('#loader')
let game: Rescue | undefined
let world: RescueWorld | undefined
let lastTime = 0
let frameId = 0

const hud = new Hud()
const controls = new Controls(() => (panels.page ? undefined : game), prefs)

injectIcons()
applyPreferences(prefs)
document.addEventListener('fullscreenchange', updateScreenButton)
window.addEventListener('resize', () => world?.resize())
el('#scene').addEventListener('pointerup', (event) => {
  if (!game?.canMark || panels.page || !world || event.button !== 0) return
  game.markSighting(world.snowAt(event.clientX, event.clientY))
})

async function start(seed = crypto.getRandomValues(new Uint32Array(1))[0]) {
  if (!loading.hidden) return
  panels.dismiss()
  controls.reset()
  audio.reset()
  audio.unlock()
  loading.hidden = false
  try {
    if (!world) {
      const { RescueWorld, loadLandscape } = await import('./world/world.ts')
      const textures = await loadLandscape()
      world = new RescueWorld(el<HTMLCanvasElement>('#scene'), textures, prefs)
    }
    cancelAnimationFrame(frameId)
    game = new Rescue({ guided: prefs.guided, rate: prefs.rate }, seed)
    home.hidden = true
    play.hidden = false
    world.render(game, 0)
    hud.draw(game, world)
    lastTime = performance.now()
    frameId = requestAnimationFrame(frame)
  } catch (error) {
    console.error(error)
    game = undefined
    home.hidden = false
    play.hidden = true
    panels.error(!document.createElement('canvas').getContext('webgl2'))
  } finally {
    loading.hidden = true
  }
}
function frame(now: number) {
  if (!game || !world) return
  const delta = Math.max(0, (now - lastTime) / 1000)
  lastTime = now
  audio.quiet(!!panels.page)
  if (!panels.page) {
    controls.step(game, delta)
    audio.update(game)
    world.render(game, delta)
    hud.draw(game, world)
    if (game.phase === 'result') panels.result(game)
  } else controls.reset()
  frameId = requestAnimationFrame(frame)
}

document.addEventListener('click', (event) => {
  const action = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-ui]')?.dataset.ui
  if (!action) return
  switch (action) {
    case 'screen':
      if (document.fullscreenElement) void document.exitFullscreen()
      else void document.documentElement.requestFullscreen().catch(updateScreenButton)
      break
    case 'start':
      void start()
      break
    case 'retry':
      void start(game?.seed)
      break
    case 'home':
      panels.dismiss()
      audio.quiet(true)
      game = undefined
      home.hidden = false
      play.hidden = true
      break
    case 'interact':
    case 'skip':
      break
    case 'pause':
      panels.pause()
      break
    case 'retryConfirm':
    case 'homeConfirm':
      panels.confirm(action === 'retryConfirm')
      break
    case 'guide1':
      panels.guide(1)
      break
    case 'guide':
      panels.guide()
      break
    case 'settings':
      panels.settings(!!game)
      break
    case 'close':
      panels.close()
      break
    default:
      if (action.startsWith('guide') && action !== 'guided') {
        panels.guide(Number(action.at(-1)))
        return
      }
      if (action === 'guided' || action === 'motion' || action === 'sound')
        prefs[action] = !prefs[action]
      if (action.startsWith('detail-')) prefs.detail = action.slice(7) as typeof prefs.detail
      if (action.startsWith('rate-') && !game) prefs.rate = Number(action.slice(5)) as typeof prefs.rate
      audio.enabled = prefs.sound
      if (game && prefs.sound) audio.unlock()
      if (game) game.options.guided = prefs.guided
      if (panels.page === 'settings') panels.settings(!!game, action)
      applyPreferences(prefs)
  }
})

document.addEventListener('keydown', (event) => {
  if (!game || panels.page || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return
  if (event.code === 'Escape') {
    event.preventDefault()
    panels.pause()
  }
  if (event.code === 'KeyH') panels.guide()
})
document.addEventListener('visibilitychange', () => {
  lastTime = performance.now()
  if (document.hidden && game && !panels.page) {
    controls.reset()
    audio.quiet(true)
    panels.pause()
  }
})
