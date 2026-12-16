import {
  BURIED,
  SETTLED,
  bearing,
  crown,
  distance,
  ground,
  inBounds,
  offset,
  randomSequence,
  spaceDistance,
  wrap,
  type Point,
} from './terrain.ts'

export type Gear = 'probe' | 'shovel'
export type Tool = 'none' | 'beacon' | Gear
type BeaconMode = 'send' | 'search'
export type Job = 'assess' | 'call' | 'probe' | 'dig' | 'clear' | 'care'
export type Command = Job | BeaconMode | 'pack' | 'beacon' | 'takeProbe' | 'takeShovel'
export type Risk = 'urgent' | 'high' | 'critical' | 'fatal'
export type Phase = 'descent' | 'rescue' | 'result'
export type EventKind = 'notice' | 'warning' | 'good' | 'action'
export type ClockRate = 1 | 5 | 8
export interface Options {
  guided: boolean
  rate: ClockRate
}
export type Motion = { forward: number; right: number; fast: boolean }
export const STILL: Motion = { forward: 0, right: 0, fast: false }
export const PICKUP_RANGE = 2.3
export const RANGE = 44
export const FINE_RANGE = 3
export type Reading = { distance: number; turn: number | null }
type Task = { kind: Job; elapsed: number; duration: number; point: Point }
export type Message = { text: string; kind: EventKind; time: number }
export type Milestone =
  | 'burial'
  | 'assessment'
  | 'help'
  | BeaconMode
  | 'signal'
  | 'strike'
  | 'exposed'
  | 'airway'
  | 'care'
  | 'dropped'
  | 'opened'
  | 'returned'
  | 'needed'
  | 'recovered'
  | 'digging'
  | 'firstProbe'
export type Lesson = 'pack' | 'safety' | 'lateCall' | 'blind' | 'uphill' | 'send' | 'signalLost'
export const lessons: Record<Lesson, string> = {
  pack: 'You left gear behind. Take both tools or put the pack back on before moving away.',
  safety: 'You entered the slide path before checking for further danger.',
  lateCall: 'You delayed alerting rescue services. Call early from safety when possible.',
  blind: 'You dug before confirming a strike. A probe helps pinpoint the burial and depth.',
  uphill: 'You dug from above or too close. Start downhill to move snow away more easily.',
  send: 'Your beacon was transmitting during the search. Switch to search before entering the debris.',
  signalLost: 'You moved out of signal range. Watch the readings and retrace your route.',
}
export const labels: Record<Milestone, string> = {
  burial: 'Burial',
  assessment: 'Scene checked',
  help: 'Rescuers alerted',
  search: 'Beacon to Search',
  send: 'Beacon to Send',
  signal: 'First signal',
  dropped: 'Pack set down',
  opened: 'Pack opened',
  needed: 'Tool missing',
  returned: 'Back at pack',
  recovered: 'Pack back on',
  firstProbe: 'First probe',
  strike: 'Probe strike',
  digging: 'Started digging',
  exposed: 'Reached partner',
  airway: 'Face uncovered',
  care: 'Breathing checked',
}
export const formatTime = (seconds: number) => {
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0')
  return two(seconds / 60) + ':' + two(seconds % 60)
}

export class Rescue {
  readonly target: Point
  readonly mirror: number
  readonly depth: number
  readonly limit: number
  phase: Phase = 'descent'
  intro = 0
  seconds = 0
  burial = 0
  elapsed = 0
  player: Point = { x: 0, z: 0 }
  yaw = 0
  pitch = -0.32
  travelled = 0
  moving = 0
  tool: Tool = 'none'
  beaconMode: BeaconMode = 'send'
  pack: (Point & { yaw: number; open: boolean }) | null = null
  readonly unpacked = new Set<Gear>()
  requested: Gear | null = null
  private awayAt: number | null = null
  private separated = 0
  private neededAt: number | null = null
  recoveryTime = 0
  checked = false
  called = false
  cared = false
  airway = false
  airwayAt = 0
  exposed = false
  strike: Point | null = null
  attempts: Point[] = []
  holes: Point[] = []
  digging = 0
  savedRisk: Risk | null = null
  best = Infinity
  hasSignal = false
  task: Task | null = null
  notice: Message | null = null
  log: { id: Milestone; at: number; pack: Point | null }[] = []
  trail = [{ x: 0, z: 0, at: 0, yaw: 0 }]
  mistakes = new Set<Lesson>()
  events: Message[] = []
  private atEdge = false

  readonly options: Options
  readonly seed: number
  constructor(options: Options, seed: number) {
    this.options = options
    this.seed = seed
    const random = randomSequence(seed)
    this.mirror = random() < 0.5 ? -1 : 1
    this.target = { x: this.mirror * (random() * 19 - 7), z: 63 + random() * 17 }
    this.depth = Math.round(8 + random() * 6) / 10
    // A fictional scenario budget, never an estimate of real survival.
    this.limit = 60 * (22 + random() * 7)
    this.record('burial')
  }

  get risk(): Risk {
    if (this.savedRisk) return this.savedRisk
    const fraction = this.burial / this.limit
    return fraction >= 1 ? 'fatal' : fraction >= 0.62 ? 'critical' : fraction >= 0.38 ? 'high' : 'urgent'
  }

  get packDistance() {
    return this.pack ? spaceDistance(this.player, this.pack) : 0
  }

  get gearInPack() {
    return !this.unpacked.has('probe') || !this.unpacked.has('shovel')
  }
  get packAway() {
    return this.packDistance > PICKUP_RANGE
  }
  get missingGear() {
    return this.requested !== null && this.packAway
  }

  get searching() {
    return this.beaconMode === 'search'
  }
  get reading(): Reading | null {
    if (!this.searching || this.task?.kind === 'call') return null
    const d = spaceDistance(this.player, this.target)
    const value = Math.hypot(d, this.depth)
    if (value > RANGE) return null
    const curve = 0.19 * Math.sin(d / 6) * Math.min(1, d / 12)
    return {
      distance: Math.round(value * 10) / 10,
      turn: value <= FINE_RANGE ? null : wrap(bearing(this.player, this.target) - this.yaw + curve),
    }
  }

  get probePoint() {
    if (this.task?.kind === 'probe') return this.task.point
    return offset(this.player, this.yaw, 0.46)
  }
  get anchor() {
    return this.strike ?? this.target
  }
  get digSpot() {
    return offset(this.anchor, 0, this.depth * 1.5)
  }
  get digRange() {
    return this.depth * 1.5 + 1.25
  }
  get downhill() {
    const p = this.player
    return p.z > this.anchor.z + 0.9 * this.depth && Math.abs(p.x - this.anchor.x) < 1.45
  }
  get withinReach() {
    return distance(this.player, this.anchor) <= this.digRange
  }
  get separatedTime() {
    return this.separated + (this.awayAt !== null ? this.elapsed - this.awayAt : 0)
  }

  private record(id: Milestone) {
    const repeat = ['search', 'send', 'dropped', 'opened', 'needed', 'returned', 'recovered'].includes(
      id,
    )
    if (repeat || !this.log.some((entry) => entry.id === id))
      this.log.push({ id, at: this.elapsed, pack: this.pack })
  }
  private say(text: string, kind: EventKind = 'notice') {
    this.notice = { text, kind, time: this.seconds }
    this.events.push(this.notice)
  }

  startSearch() {
    if (this.phase !== 'descent') return
    this.intro = SETTLED
    this.phase = 'rescue'
    this.elapsed = this.burial = SETTLED - BURIED
    this.yaw = 0
    this.pitch = -0.39
  }

  tick(dt: number, motion: Motion = STILL) {
    if (dt <= 0 || this.phase === 'result') return
    this.seconds += dt
    if (this.notice && this.seconds - this.notice.time > 3.6) this.notice = null
    if (this.phase === 'descent') {
      this.intro += dt
      this.elapsed = this.burial = Math.max(0, this.intro - BURIED)
      if (this.intro >= SETTLED) this.startSearch()
      return
    }
    const previousRisk = this.risk
    this.elapsed += dt * this.options.rate
    if (!this.airway) {
      this.burial += dt * this.options.rate
      if (this.burial >= this.limit) {
        this.burial = this.elapsed = this.limit
        this.task = null
        this.phase = 'result'
        return
      }
      if (previousRisk !== this.risk) {
        this.say(
          this.risk === 'critical'
            ? 'Critical oxygen loss · Brain injury possible'
            : 'Oxygen running low · Time is critical',
          'warning',
        )
      }
    }
    if (this.task) {
      const job = this.task
      job.elapsed = Math.min(job.elapsed + dt, job.duration)
      if (job.kind === 'dig' && this.canDigTarget()) {
        this.digging = Math.min(1, this.digging + dt / this.digDuration())
      }
      if (job.elapsed >= job.duration) {
        this.task = null
        this.complete(job)
      }
    }
    this.move(dt, motion)
    if (this.pack) this.trackPack()
    const reading = this.reading
    if (reading && !this.strike) {
      if (!this.hasSignal) {
        this.record('signal')
        this.say('Signal acquired', 'good')
      }
      this.hasSignal = true
      this.best = Math.min(this.best, reading.distance)
    } else if (this.hasSignal && this.searching && !this.task && !this.strike) {
      this.hasSignal = false
      // Losing the signal while deliberately returning for gear is expected.
      if (!this.missingGear) {
        this.mistakes.add('signalLost')
        this.say('Signal lost · Retrace your steps', 'warning')
      }
    }
    const onSlide = this.player.z > crown(this.player.x)
    if (!this.searching && onSlide && !this.strike && !this.exposed) this.mistakes.add('send')
    if (!this.checked && onSlide && !this.mistakes.has('safety')) {
      this.mistakes.add('safety')
      this.say('You entered unchecked terrain', 'warning')
    }
    if (!this.called && (this.elapsed >= 240 || this.exposed)) this.mistakes.add('lateCall')
  }

  private move(dt: number, { forward, right, fast }: Motion) {
    const length = Math.hypot(forward, right)
    const wasMoving = this.moving > 0
    this.moving = 0
    if (length < 0.01 || this.task) {
      if (wasMoving)
        this.trail.push({ ...this.player, yaw: this.yaw, at: this.elapsed - dt * this.options.rate })
      return
    }
    const x = forward * Math.sin(this.yaw) + right * Math.cos(this.yaw)
    const z = forward * Math.cos(this.yaw) - right * Math.sin(this.yaw)
    const climb = Math.max(0, -z / length)
    const carry = this.pack ? 1.05 : 1
    const fine = this.tool === 'probe' || this.tool === 'shovel' || (this.reading?.distance ?? 100) < 4.5
    const pace = fine && !fast ? 0.86 : fast ? 5.7 : 3.6
    const speed = Math.min(pace * carry, (fast ? 5.9 : 3.85) / (1 + 3.2 * climb)) / Math.max(1, length)
    const step = { x: this.player.x + x * speed * dt, z: this.player.z + z * speed * dt }
    const next = inBounds(step)
    const edge = step.x !== next.x || step.z !== next.z
    if (edge && !this.atEdge) this.say('Edge of the search area · Turn back')
    this.atEdge = edge
    const moved = distance(this.player, next)
    // Bracket still intervals so a replay never walks during a call or dig.
    if (moved && !wasMoving)
      this.trail.push({ ...this.player, yaw: this.yaw, at: this.elapsed - dt * this.options.rate })
    if (distance(next, this.trail.at(-1)!) > 0.38 || (!moved && wasMoving))
      this.trail.push({ ...next, yaw: this.yaw, at: this.elapsed })
    this.moving = moved / dt
    this.travelled += moved
    this.player = next
  }

  private trackPack() {
    if (this.packAway) {
      this.awayAt ??= this.elapsed
      if (this.requested && this.neededAt === null) {
        this.neededAt = this.elapsed
        this.mistakes.add('pack')
        this.record('needed')
      }
      if (this.packDistance > 5 && this.gearInPack && !this.exposed) this.mistakes.add('pack')
    } else if (this.awayAt !== null) {
      this.separated += this.elapsed - this.awayAt
      this.awayAt = null
      if (this.neededAt !== null) {
        this.recoveryTime += this.elapsed - this.neededAt
        this.neededAt = null
        this.record('returned')
      }
    }
  }

  private takeGear(item: Gear) {
    if (!this.unpacked.has(item) && (!this.pack?.open || this.packAway)) {
      this.requested = item
      if (this.packAway) {
        this.trackPack()
        this.say('Your ' + item + ' is in the pack', 'warning')
      } else {
        const step = this.pack ? 'Open your pack' : 'Take off your pack'
        this.say(step + ' to get the ' + item)
      }
      return
    }
    this.unpacked.add(item)
    this.requested = null
    this.tool = item
  }

  command(command: Command) {
    if (this.phase !== 'rescue') return
    if (this.task) {
      if (this.task.kind === command) {
        this.task = null
        this.say('Action stopped')
      }
      return
    }
    this.notice = null
    switch (command) {
      case 'pack': {
        if (!this.pack) {
          // Keep the pack beside the probe site and out of the digging line.
          const place =
            this.strike || this.reading?.turn === null
              ? offset(this.player, this.yaw - 0.21, 1.27)
              : offset(this.player, this.yaw, 1.05)
          this.pack = { ...inBounds(place), yaw: this.yaw, open: false }
          this.record('dropped')
          this.say('Pack set down')
        } else if (this.packAway) {
          this.face(this.pack)
          this.say('Walk back to your pack')
        } else if (!this.pack.open) {
          this.pack = { ...this.pack, open: true }
          this.record('opened')
          this.say(this.gearInPack ? 'Pack open · Choose your gear' : 'Both tools are out')
        } else {
          this.pack = null
          this.requested = null
          this.record('recovered')
          this.say('Pack back on', 'good')
        }
        break
      }
      case 'beacon':
        if (this.exposed) return
        this.tool = 'beacon'
        this.requested = null
        break
      case 'search':
      case 'send':
        if (this.tool !== 'beacon' || this.missingGear) {
          this.say('Select the beacon to change modes')
          return
        }
        if (this.beaconMode === command) return
        this.beaconMode = command
        this.hasSignal = false
        this.record(command)
        if (this.searching) this.say('Beacon in Search')
        else if (!this.strike && this.player.z > crown(this.player.x)) {
          this.mistakes.add('send')
          this.say('Beacon in Send · Search paused', 'warning')
        } else this.say('Beacon in Send', 'good')
        break
      case 'takeProbe':
      case 'takeShovel': {
        const tool = command === 'takeProbe' ? 'probe' : 'shovel'
        if (this.exposed) return
        if (tool === 'probe' && this.strike) {
          this.say('Leave the probe in place')
          return
        }
        this.takeGear(tool)
        break
      }
      case 'assess':
        if (!this.checked) this.begin(command, 2.4)
        break
      case 'call':
        if (!this.called) this.begin(command, 3.5)
        break
      case 'probe':
        if (this.tool !== 'probe' || this.strike) return
        this.record('firstProbe')
        this.begin(command, 1.3, this.probePoint)
        break
      case 'dig': {
        if (this.tool !== 'shovel' || this.exposed) return
        if (this.strike && this.searching) {
          this.say('Select the beacon and switch to Send before digging', 'warning')
          return
        }
        if (this.strike && !this.withinReach) {
          this.say('Move closer to the probe')
          return
        }
        if (!this.strike) this.mistakes.add('blind')
        this.record('digging')
        if (this.canDigTarget()) {
          if (!this.downhill) this.mistakes.add('uphill')
          this.begin(command, this.digDuration() * (1 - this.digging), this.anchor)
        } else this.begin(command, 4, this.probePoint)
        break
      }
      case 'clear':
        if (!this.airway && this.exposed && this.withinReach) this.begin(command, 2.5)
        break
      case 'care':
        if (this.airway && this.withinReach && !this.cared) this.begin(command, 3)
        break
    }
  }

  face(point: Point, height = 0.36) {
    this.yaw = bearing(this.player, point)
    this.pitch = Math.atan2(
      ground(point.x, point.z) + height - ground(this.player.x, this.player.z) - this.eyeHeight,
      Math.max(0.26, distance(this.player, point)),
    )
  }
  get eyeHeight() {
    return this.exposed || (this.reading?.distance ?? Infinity) < 3.5 || this.tool === 'probe'
      ? 1.18
      : 1.62
  }
  get breathPhase() {
    return (this.seconds - this.airwayAt) % 3.6
  }
  private canDigTarget() {
    return this.strike ? this.withinReach : distance(this.probePoint, this.target) < 0.74
  }
  private digDuration() {
    return (this.downhill ? 22 : 38) * this.depth
  }
  private begin(kind: Job, duration: number, point = this.player) {
    if (kind === 'clear' || kind === 'care') this.face(this.target, 0.16 - this.depth)
    this.task = { kind, duration, elapsed: 0, point: { ...point } }
    this.events.push({ text: kind, kind: 'action', time: this.seconds })
  }
  private complete({ kind, point }: Task) {
    switch (kind) {
      case 'assess':
        this.checked = true
        this.record('assessment')
        this.say('Slide stopped · Route clear in this scenario', 'good')
        break
      case 'call':
        this.called = true
        this.record('help')
        this.say('Location sent · Rescue team en route', 'good')
        break
      case 'probe': {
        this.attempts.push(point)
        const hit = Math.hypot((this.target.x - point.x) / 0.74, (this.target.z - point.z) / 0.59) <= 1
        if (hit) {
          this.strike = point
          this.record('strike')
          this.tool = 'none'
          this.say('Probe strike · ' + this.depth.toFixed(1) + ' m deep', 'good')
        } else this.say('No contact · Try another spot')
        break
      }
      case 'dig':
        if (this.canDigTarget()) {
          this.digging = 1
          this.exposed = true
          this.requested = null
          this.tool = 'none'
          this.face(this.target, 0.16 - this.depth)
          this.record('exposed')
          this.say('You reached Léo', 'good')
        } else {
          this.holes.push(point)
          this.say('Empty snow · Check with the probe', 'warning')
        }
        break
      case 'clear':
        this.airway = true
        this.airwayAt = this.seconds
        this.savedRisk = this.risk
        this.record('airway')
        this.say('Face uncovered · Check for breathing', 'good')
        break
      case 'care':
        this.cared = true
        this.record('care')
        break
    }
    if (this.cared && this.called) this.phase = 'result'
  }
}
