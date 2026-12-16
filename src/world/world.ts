import * as T from 'three'
import alpineSky from '../assets/alps.webp'
import trees from '../assets/spruce.webp'
import rock from '../assets/gneiss.webp'
import { Field } from './field.ts'
import { digSurface } from './shovel.ts'
import { HeldEquipment } from './equipment.ts'
import { Slide, driftingSnow } from './slide.ts'
import { Skier } from './skier.ts'
import { forest, outcrops, sky, snowField, sunlight, worldPoint } from './landscape.ts'
import {
  BURIED,
  RELEASE,
  SETTLED,
  clamp,
  ground,
  mix,
  skiLine,
  slideFront,
  smooth,
  type Point,
} from '../sim/terrain.ts'
import type { Rescue } from '../sim/rescue.ts'
import type { Preferences } from '../ui/panels.ts'

const loader = new T.TextureLoader()
export const loadLandscape = () =>
  Promise.all([alpineSky, trees, rock].map((url) => loader.loadAsync(url)))

// On software WebGL, spend the available frame time on movement and input.
function isSoftwareRenderer() {
  const probe = document.createElement('canvas').getContext('webgl2')
  if (!probe) return false
  const info = probe.getExtension('WEBGL_debug_renderer_info')
  const driver = info && probe.getParameter(info.UNMASKED_RENDERER_WEBGL)
  probe.getExtension('WEBGL_lose_context')?.loseContext()
  return /swiftshader|llvmpipe|software rasterizer/i.test(driver || '')
}

export class RescueWorld {
  readonly renderer: T.WebGLRenderer
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(68, 1, 0.035, 520)
  field: Field
  held = new HeldEquipment()
  skier = new Skier()
  flurries = driftingSnow()
  snow: ReturnType<typeof snowField>
  slide: Slide
  private lean: boolean
  sun = new T.DirectionalLight(0xffedcf, 2.18)
  prefs: Preferences
  width = 0
  height = 0
  scale = 1
  frameTime = 1 / 60
  measured = 0
  private headY = 1.62
  private lastQuality = ''
  private settledView = false
  private lastPose = ''
  private stillSince = 0
  private dirty = true

  constructor(canvas: HTMLCanvasElement, [panorama, atlas, gneiss]: T.Texture[], prefs: Preferences) {
    this.prefs = prefs
    const lean = (this.lean =
      prefs.detail === 'low' || (prefs.detail === 'auto' && isSoftwareRenderer()))
    this.snow = snowField(lean)
    const pit = this.snow.mesh.material.uniforms.pit.value
    this.field = new Field((x, z) => this.snow.surfaceHeight(x, z, pit))
    this.slide = new Slide(this.snow.mesh.material.uniforms.powder.value, lean)
    if (lean) {
      this.skier.root.traverse((node) => (node.castShadow = false))
      this.scale = 0.16
    }
    const renderer = (this.renderer = new T.WebGLRenderer({
      canvas,
      powerPreference: 'high-performance',
      antialias: !lean,
      alpha: false,
    }))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = lean ? T.BasicShadowMap : T.PCFSoftShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = true
    this.camera.add(this.held.root)
    this.scene.add(this.camera)
    this.camera.rotation.order = 'YXZ'
    this.scene.fog = new T.FogExp2(0x9ebde0, 0.0077)
    this.scene.background = new T.Color(0x88b0d8)

    this.sun.target.position.set(0, -21, -46)
    this.sun.position.copy(this.sun.target.position).addScaledVector(sunlight, 115)
    this.sun.castShadow = true
    const shadow = this.sun.shadow
    Object.assign(shadow.camera, { left: -74, right: 74, top: 62, bottom: -62, near: 1, far: 225 })
    shadow.camera.updateProjectionMatrix()
    shadow.mapSize.setScalar(lean ? 1024 : 2048)
    shadow.bias = -0.0003
    shadow.normalBias = 0.035
    this.scene.add(this.sun, this.sun.target, new T.HemisphereLight(0xe0eeff, 0xa2c4ec, 1.97))
    this.scene.add(
      this.slide.root,
      this.flurries,
      this.skier.root,
      sky(panorama),
      this.field.root,
      this.snow.mesh,
      forest(atlas),
      outcrops(gneiss, lean),
    )
    this.resize()
  }

  resize() {
    const w = (this.width = window.innerWidth),
      h = (this.height = window.innerHeight)
    this.lastQuality = this.prefs.detail
    this.dirty = true
    const target =
      this.prefs.detail === 'high'
        ? 3200000
        : this.prefs.detail === 'low'
          ? 188000
          : this.settledView
            ? 1080000
            : 1800000 * this.scale
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio, Math.sqrt(target / (w * h))))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.fov = w < h ? 79 : 67
    this.camera.updateProjectionMatrix()
  }

  // On slow GPUs a still frame can be both sharper and cheaper. Keep the HUD,
  // clocks and audio live. Any view, gear or terrain change wakes the renderer.
  private reuseView(g: Rescue) {
    const canRest =
      this.prefs.detail === 'auto' &&
      this.scale < 0.5 &&
      g.phase === 'rescue' &&
      !g.task &&
      !g.moving &&
      !g.airway
    const pose = canRest
      ? [
          g.player.x,
          g.player.z,
          g.yaw,
          g.pitch,
          g.tool,
          g.searching,
          g.pack?.x,
          g.pack?.z,
          g.missingGear,
          g.attempts.length,
          g.holes.length,
          g.digging,
          this.prefs.motion,
        ].join('/')
      : ''
    if (pose !== this.lastPose) {
      this.stillSince = g.seconds
      this.lastPose = pose
    }
    const sharp = canRest && g.seconds - this.stillSince > 0.42
    if (this.settledView !== sharp) {
      this.settledView = sharp
      this.resize()
    }
    return sharp && !this.dirty
  }

  private frameRate(delta: number) {
    if (this.lastQuality !== this.prefs.detail) this.resize()
    if (this.prefs.detail !== 'auto' || delta <= 0) return
    this.measured++
    this.frameTime += (Math.min(0.4, delta) - this.frameTime) * 0.16
    if (this.measured >= 12) {
      const scale =
        this.frameTime > 0.075
          ? this.scale * 0.42
          : this.frameTime > 0.039
            ? this.scale * 0.7
            : this.frameTime < 0.019
              ? this.scale * 1.15
              : this.scale
      this.measured = 0
      const next = clamp(scale, this.lean ? 0.085 : 0.14, 1)
      if (Math.abs(this.scale - next) > 0.01) {
        this.scale = next
        this.resize()
      }
    }
  }

  private view(g: Rescue, delta: number, cutHeight: number) {
    const camera = this.camera
    let yaw = g.yaw,
      pitch = g.pitch,
      roll = 0,
      leanIn = 0
    const moving = this.prefs.motion
    if (g.phase === 'descent') {
      const t = g.intro
      const skier = skiLine(Math.min(t, BURIED), g.mirror)
      const fade = smooth(BURIED, SETTLED, t)
      const follow = Math.atan2(skier.x, skier.z)
      yaw = follow * mix(camera.aspect < 1 ? 0.82 : 0.45, 1, smooth(0.7, 3, t))
      pitch = mix(-0.44, -0.405, smooth(1, 3.5, t)) + 0.015 * fade
      const shake = moving ? smooth(RELEASE, RELEASE + 0.35, t) * (1 - smooth(BURIED, SETTLED, t)) : 0
      yaw += Math.cos(t * 29) * shake * 0.003
      pitch += Math.sin(t * 23) * shake * 0.005
      camera.position.set(0, 1.56 + (moving ? 0.03 * Math.sin(t * 2) : 0), 0)
      this.headY = 1.56
    } else {
      const p = g.player
      const groundY =
        (ground(p.x, p.z) * 2 +
          ground(p.x + 0.32, p.z) +
          ground(p.x - 0.32, p.z) +
          ground(p.x, p.z + 0.32) +
          ground(p.x, p.z - 0.32)) /
        6
      const standing = groundY + g.eyeHeight
      const eye =
        moving && g.task?.kind === 'dig' ? clamp(cutHeight + 1.03, groundY + 0.72, standing) : standing
      this.headY =
        Math.abs(eye - this.headY) > 1.5
          ? eye
          : mix(this.headY, eye, 1 - Math.exp(-Math.max(0.008, delta) * 12))
      const amplitude = moving ? Math.min(g.moving * 0.6, 1) : 0
      const stride = g.travelled * 3.8
      camera.position.set(p.x, this.headY + amplitude * Math.sin(stride * 2) * 0.024, -p.z)
      pitch += amplitude * Math.sin(stride) * 0.006
      roll = amplitude * Math.cos(stride) * 0.009
      if (moving && g.task) {
        const { kind, elapsed, duration } = g.task
        if (kind === 'assess') {
          const sweep = (elapsed / duration) * Math.PI
          yaw += 0.42 * Math.sin(sweep) * Math.sin(sweep * 2)
          pitch += 0.065 * Math.sin(sweep) ** 2
        }
        if (kind === 'clear' || kind === 'care') {
          leanIn = smooth(0, 0.65, elapsed) * smooth(0, 0.5, duration - elapsed)
          const { x, z } = g.target
          const face = new T.Vector3(x + 0.31, ground(x, z) - g.depth + 0.2, -z + 0.04)
          camera.position.lerp(face, leanIn * 0.21)
          const toFace = face.sub(camera.position)
          const gaze = new T.Vector3(0, 0, -1).applyEuler(new T.Euler(pitch, -yaw, 0, 'YXZ'))
          gaze.lerp(toFace.normalize(), leanIn * 0.75).normalize()
          yaw = Math.atan2(gaze.x, -gaze.z)
          pitch = Math.asin(clamp(gaze.y, -1, 1))
        }
      }
    }
    const zoom = moving ? smooth(1.6, 5.1, g.intro) * (1 - smooth(6.9, 11, g.intro)) : 0
    const aid = g.exposed && g.withinReach ? 1 : 0
    camera.fov =
      (camera.aspect < 1 ? 79 : 67) - zoom * 30 - aid * (camera.aspect < 1 ? 4 : 13) - leanIn * 8
    camera.updateProjectionMatrix()
    pitch -= zoom * 0.065
    camera.rotation.set(pitch, -yaw, roll, 'YXZ')
    camera.updateMatrixWorld()
  }

  get heading() {
    return -this.camera.rotation.y
  }

  project(point: Point | 'skier', height: number) {
    const position =
      point === 'skier'
        ? this.skier.head.getWorldPosition(new T.Vector3()).add(new T.Vector3(0, height, 0))
        : worldPoint(point, height)
    const proj = position.project(this.camera)
    return {
      x: ((1 + proj.x) * this.width) / 2,
      y: ((1 - proj.y) * this.height) / 2,
      inFront: proj.z <= 1 && proj.z >= -1,
    }
  }

  // Intersect the player's view ray with the snow, never a passing cloud
  // of powder. A sky or cliff tap cannot set a marker outside the slide.
  snowAt(clientX: number, clientY: number) {
    const origin = this.camera.position
    const ray = new T.Vector3((2 * clientX) / this.width - 1, 1 - (2 * clientY) / this.height, 0.5)
      .unproject(this.camera)
      .sub(origin)
      .normalize()
    if (ray.z >= -0.1) return null
    for (let z = 1; z <= 98; z += 0.1) {
      const d = -(z + origin.z) / ray.z
      const x = origin.x + d * ray.x
      if (Math.abs(x) > 24) return null
      if (origin.y + d * ray.y <= this.snow.surfaceHeight(x, z)) {
        return z > 4 ? { x, z } : null
      }
    }
    return null
  }

  render(g: Rescue, delta: number) {
    if (this.reuseView(g)) return
    if (!this.settledView) this.frameRate(delta)
    this.snow.mesh.material.uniforms.front.value = slideFront(g.intro)
    const pit = this.snow.mesh.material.uniforms.pit.value
    pit.set(g.target.x, -g.target.z, ground(g.target.x, g.target.z) - g.depth - 0.12, g.digging)
    const cut =
      g.task?.kind === 'dig' ? digSurface(g, (x, z) => this.snow.surfaceHeight(x, z, pit)) : null
    this.view(g, delta, cut?.y ?? 0)
    this.field.update(g)
    this.held.update(g, this.camera, this.prefs.motion, cut)
    const blade = this.snow.mesh.material.uniforms.blade.value
    if (cut) this.held.shovel.bladePosition(blade)
    else blade.setScalar(500)
    this.slide.update(g.intro, g.mirror, g.target, g.digging)
    this.flurries.material.uniforms.time.value = g.seconds
    this.flurries.material.uniforms.density.value = this.renderer.getPixelRatio()
    const hidden = !this.skier.root.visible
    this.skier.animate(g.intro, g.mirror)
    if (this.lean) {
      const pos = this.skier.root.position
      this.snow.mesh.material.uniforms.contact.value.set(
        this.skier.root.visible ? pos.x - 1.03 : 500,
        pos.z + 0.44,
      )
    } else if (!hidden || this.skier.root.visible) this.renderer.shadowMap.needsUpdate = true
    this.renderer.render(this.scene, this.camera)
    this.dirty = false
  }
}
