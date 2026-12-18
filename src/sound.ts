import { contact, digStroke, release } from './sim/dig.ts'
import { BURIED, RELEASE, SETTLED, clamp, smooth } from './sim/terrain.ts'
import type { Rescue } from './sim/rescue.ts'

// All sounds are synthesized locally. A suspended audio context never drives the simulation clock.
export class Soundscape {
  private ctx?: AudioContext
  private output?: GainNode
  private air?: GainNode
  private roar?: GainNode
  private skis?: GainNode
  private breath?: GainNode
  private white?: AudioBuffer
  private nextPing = 0
  private nextPulse = 0
  private lastStep = 0
  private lastScoop = -1
  private cracked = false
  enabled = true

  unlock() {
    if (!this.enabled || !window.AudioContext) return
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext()
      } catch {
        // Restricted browsers can reject context creation even on a gesture.
        // Leave the simulation and visual prompts available.
        return
      }
      const ctx = this.ctx
      this.output = ctx.createGain()
      this.output.gain.value = 0.5
      this.output.connect(ctx.destination)
      this.white = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate)
      const data = this.white.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      this.air = this.loop('bandpass', 480, 0.54)
      this.roar = this.loop('lowpass', 156, 0.65)
      this.skis = this.loop('bandpass', 1370, 0.6)
      this.breath = this.loop('bandpass', 680, 0.73)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {})
  }

  private filteredNoise(type: BiquadFilterType, freq: number, q: number) {
    const ctx = this.ctx!
    const source = ctx.createBufferSource()
    source.buffer = this.white!
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = freq
    filter.Q.value = q
    const gain = ctx.createGain()
    source.connect(filter).connect(gain).connect(this.output!)
    return { source, gain }
  }
  private loop(type: BiquadFilterType, freq: number, q: number) {
    const { source, gain } = this.filteredNoise(type, freq, q)
    source.loop = true
    gain.gain.value = 0
    source.start(0, Math.random() * 4)
    return gain
  }
  private envelope(gain: GainNode, at: number, length: number, level: number) {
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.linearRampToValueAtTime(level, at + 0.009)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  }
  private crunch(freq: number, level: number, length: number, delay = 0) {
    const { source, gain } = this.filteredNoise('lowpass', freq, 0.81)
    const at = this.ctx!.currentTime + delay
    this.envelope(gain, at, length, level)
    source.start(at, Math.random() * 2)
    source.stop(at + length)
  }
  private tone(freq: number, length: number, level: number, delay = 0, end = freq, pan = 0) {
    const ctx = this.ctx!
    const at = ctx.currentTime + delay
    const oscillator = ctx.createOscillator()
    oscillator.frequency.setValueAtTime(freq, at)
    oscillator.frequency.exponentialRampToValueAtTime(end, at + length)
    const gain = ctx.createGain()
    const stereo = ctx.createStereoPanner()
    stereo.pan.value = pan
    oscillator.connect(gain).connect(stereo).connect(this.output!)
    this.envelope(gain, at, length, level)
    oscillator.start(at)
    oscillator.stop(at + length)
  }

  reset() {
    this.cracked = false
    this.nextPing = this.nextPulse = this.lastStep = 0
    this.lastScoop = -1
  }
  quiet(mute: boolean) {
    if (!this.ctx) return
    this.output!.gain.setTargetAtTime(mute || !this.enabled ? 0 : 0.54, this.ctx.currentTime, 0.035)
  }

  update(g: Rescue) {
    const events = g.events.splice(0)
    if (!this.ctx || !this.enabled) return
    const now = this.ctx.currentTime
    const t = g.intro
    const avalanche =
      t < SETTLED ? smooth(RELEASE, RELEASE + 0.83, t) * (1 - smooth(BURIED + 0.8, SETTLED, t)) : 0
    const wind = 0.091 + 0.035 * Math.sin(g.seconds * 0.83) + 0.017 * Math.sin(g.seconds * 0.37)
    this.air!.gain.setTargetAtTime(wind + 0.34 * avalanche, now, 0.16)
    this.roar!.gain.setTargetAtTime(2.87 * avalanche, now, 0.1)
    const exhale =
      g.airway && g.withinReach ? smooth(0, 0.33, g.breathPhase) * smooth(1.5, 0.38, g.breathPhase) : 0
    this.breath!.gain.setTargetAtTime(exhale * 0.26, now, 0.1)
    this.skis!.gain.setTargetAtTime(
      0.25 * smooth(0.94, 2, t) * (1 - smooth(2.4, 5.4, t)) + 0.05 * g.moving,
      now,
      0.08,
    )
    if (!this.cracked && t >= RELEASE) {
      this.cracked = true
      if (t < SETTLED) {
        this.crunch(1900, 1.35, 0.68)
        this.crunch(590, 1.9, 0.82, 0.12)
        this.tone(144, 1.95, 0.55, 0, 26)
        this.tone(67, 2.3, 0.31, 0.27, 31)
      }
    }
    if (g.phase !== 'rescue') return

    if (g.travelled - this.lastStep > 0.75) {
      this.lastStep = g.travelled
      if (g.travelMode === 'skis') this.crunch(2100, 0.6, 0.12)
      else {
        this.crunch(1250, 0.305, 0.24)
        this.crunch(3700, 0.089, 0.31, 0.045)
      }
    }
    if (g.task?.kind === 'clear') {
      const count = Math.floor(g.task.elapsed / 0.81)
      if (count !== this.lastScoop) {
        this.lastScoop = count
        this.crunch(2570, 0.34, 0.46)
        this.crunch(1250, 0.26, 0.32, 0.17)
      }
    } else if (g.task?.kind === 'dig') {
      const { index, phase } = digStroke(g.task)
      const beat = 2 * index + Number(phase >= contact) + Number(phase >= release)
      if (beat !== this.lastScoop && phase >= contact) {
        if (phase < release) {
          this.crunch(2600, 0.65, 0.39)
          this.crunch(450, 0.83, 0.44, 0.105)
        } else this.crunch(1390, 0.31, 0.48)
      }
      this.lastScoop = beat
    } else this.lastScoop = -1
    for (const e of events) {
      if (e.kind === 'action') {
        if (e.text === 'probe') {
          this.crunch(1300, 0.55, 0.37, 0.13)
        } else if (e.text === 'call') {
          this.tone(440, 0.36, 0.12, 0, 440)
          this.tone(480, 0.36, 0.12, 0, 480)
        } else this.crunch(1440, 0.31, 0.29)
      } else if (e.kind === 'probeContact') {
        this.crunch(310, 0.14, 0.3)
        this.tone(135, 0.12, 0.07, 0, 65)
      } else if (e.kind === 'good' && !e.text.startsWith('Probe strike')) {
        this.tone(700, 0.25, 0.085)
        this.tone(1050, 0.29, 0.12, 0.08)
      } else if (e.kind === 'warning') {
        this.tone(400, 0.33, 0.125, 0, 297)
      } else this.crunch(3800, 0.135, 0.11)
    }
    const reading = g.reading
    if (reading && !g.strike && !g.exposed && now >= this.nextPing) {
      const k = clamp(reading.distance / 44, 0, 1)
      const pan = reading.turn === null ? 0 : Math.sin(reading.turn) * 0.78
      const freq = 1370 - 420 * k
      this.tone(freq, 0.125, 0.134, 0, freq, pan)
      if (reading.distance <= 3) this.tone(freq, 0.09, 0.077, 0.072, freq, pan)
      this.nextPing = now + 0.18 + k * 0.95
    }
    if (!g.airway && g.risk !== 'urgent' && now >= this.nextPulse) {
      this.tone(93, 0.2, 0.165, 0, 43)
      this.tone(82, 0.24, 0.12, 0.166, 36)
      this.nextPulse = now + (g.risk === 'high' ? 1.15 : 0.7)
    }
  }
}
