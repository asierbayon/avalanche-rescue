import { formatTime, type Rescue } from '../sim/rescue.ts'
import { BURIED, RELEASE, bearing, clamp, wrap, type Point } from '../sim/terrain.ts'
import type { RescueWorld } from '../world/world.ts'
import { el, svg, type Icon } from './icons.ts'
import { guidance, prompt, workLabels, type Action } from './prompts.ts'

const belt: [Action, string, Icon, string, string][] = [
  ['beacon', '1', 'beacon', 'Beacon', 'Select the beacon'],
  ['takeProbe', '2', 'probe', 'Probe', 'Take the probe'],
  ['takeShovel', '3', 'shovel', 'Shovel', 'Take the shovel'],
  ['pack', '4', 'pack', 'Take off', 'Take off your backpack'],
  ['call', 'C', 'call', 'Call', 'Call mountain rescue'],
  ['assess', 'X', 'scan', 'Safety', 'Check the slope for hazards'],
]

const circle = (action: string, icon: Icon, label: string) =>
  `<button class="circle" data-ui="${action}" aria-label="${label}" title="${label}">${svg(icon)}</button>`
const tag = (id: string) => `<div id="${id}" class="tag" hidden><span></span><i></i></div>`
const tape = Array.from(
  { length: 32 },
  (_, i) => `<span>${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][i % 8]}</span>`,
).join('')

function write(node: HTMLElement, text: string) {
  if (node.textContent !== text) node.textContent = text
}
function html(node: HTMLElement, text: string) {
  if (node.dataset.content === text) return
  node.dataset.content = text
  node.innerHTML = text
}
function show(node: HTMLElement, visible: boolean) {
  if (node.hidden === visible) node.hidden = !visible
}

export class Hud {
  root = el('#hud')
  constructor() {
    this.root.innerHTML = `
      <div id="vignette"></div>
      <div id="clock" hidden>
        <div class="timer-icon">${svg('timer')}</div>
        <div class="readout">
          <div><span id="clock-name">Burial time</span> <b id="rate"></b></div>
          <time id="time">00:00</time>
        </div>
        <span id="danger"></span>
        <div class="clock-track"><div></div></div>
      </div>
      <div id="opening" class="opening">${svg('peak')}<span>Val d’Anniviers <b> / </b> 2,840 m</span></div>
      <nav class="icon-row game-options" aria-label="In-game options">
        ${circle('guide', 'book', 'Field guide')}
        ${circle('sound', 'sound', 'Mute sound')}
        ${circle('pause', 'pause', 'Pause')}
      </nav>
      <div id="caption" class="opening"></div>
      <button id="skip" data-ui="skip" class="opening">Skip intro <kbd>Space</kbd>${svg('arrow')}</button>
      <div id="mission" hidden>
        <button id="heading" data-action="downhill" title="Look downhill (R)" aria-label="Look downhill"><span id="tape">${tape}</span></button>
        <div id="advice"><h3></h3><p></p></div>
        <div id="signal" hidden>
          <i>${svg('up')}</i><strong></strong><span></span>
          <div id="beacon-mode" role="group" aria-label="Beacon mode" title="Change beacon mode (M)">
            <button data-action="send">Send</button>
            <button data-action="search">Search</button>
            <kbd>M</kbd>
          </div>
        </div>
        <div id="stick" aria-label="Drag to move, past the ring to hurry"><i>${svg('fast')}</i></div>
        <div class="crosshair"></div>
        <div id="foot-controls">
          <div id="notice" role="status" hidden></div>
          <div id="travel"><span id="travel-status"></span><button id="skis" data-action="skis"></button>
            <div id="effort"><label for="stamina">Stamina <span id="stamina-value"></span></label><meter id="stamina" min="0" max="1" low="0.3" high="0.6" optimum="1" value="1"></meter><span id="snow-condition"></span></div>
          </div>
          <button id="interact" data-ui="interact" hidden></button>
          <div id="work" hidden>
            <div><strong></strong><span></span></div>
            <div class="work-track"><div></div></div>
            <button data-ui="interact">Stop <kbd>E</kbd></button>
          </div>
          <div id="tools" role="group" aria-label="Rescue equipment">
            ${belt
              .map(
                ([a, k, icon, title, hint]) => `
            <button data-action="${a}" id="slot-${a}" title="${hint} (${k})">
              <kbd>${k}</kbd>${svg(icon)}<span>${title}</span>
            </button>`,
              )
              .join('')}
          </div>
        </div>
        <button id="shortcuts" data-ui="guide1" aria-label="Show controls"><span><kbd>WASD</kbd> Move</span>
          <span>${svg('mouse')} Drag to look</span></button>
        <button id="reset-view" data-action="downhill"><kbd>R</kbd> Look downhill ${svg('compass')}</button>
      </div>
      ${tag('skis-mark')}${tag('focus')}${tag('pack-mark')}${tag('dig-mark')}`
  }

  draw(g: Rescue, world: RescueWorld) {
    show(this.root, g.phase !== 'result')
    if (g.phase === 'result') return
    const intro = g.phase === 'descent'
    show(el('#mission'), !intro)
    show(el('#skip'), intro)
    show(el('#opening'), intro && g.intro < BURIED)
    show(el('#caption'), intro)
    show(el('#clock'), !intro || g.intro >= BURIED)
    for (const name of ['focus', 'pack-mark', 'dig-mark', 'skis-mark']) show(el('#' + name), false)
    this.clock(g)
    if (intro) {
      this.opening(g, world)
      return
    }
    const angle = (wrap(world.heading) * 180) / Math.PI
    el('#tape').style.transform = 'translateX(' + (-angle * 1.6 - 36) + 'px)'
    const advice = el('#advice')
    show(advice, g.options.guided)
    if (g.options.guided) {
      const [title, tip] = guidance(g)
      write(el('#advice h3'), title)
      write(el('#advice p'), tip)
    }
    const skiLabel = g.travelMode === 'skis' ? 'Take off skis' : g.skisAway ? 'Find skis' : 'Put on skis'
    const skiButton = el<HTMLButtonElement>('#skis')
    html(skiButton, svg('skis') + skiLabel + '<kbd>5</kbd>')
    skiButton.disabled = !!g.task
    skiButton.setAttribute('aria-label', skiLabel)
    write(
      el('#travel-status'),
      (g.travelMode === 'skis' ? 'On skis' : 'On foot') + ' · ' + g.surface.label,
    )
    el<HTMLMeterElement>('#stamina').value = g.stamina
    write(el('#stamina-value'), Math.round(g.stamina * 100) + '%')
    el('#effort').dataset.tired = String(g.stamina < 0.3)
    write(el('#snow-condition'), g.snow.label)
    el('#effort').title =
      'Hurrying, digging, ski steps and flat or uphill ski travel drain stamina. Walking uphill or through deep snow also drains stamina. Downhill gliding, easy walking on supportive ground or stopping restores it. Dense snow takes more work.'
    this.equipment(g)
    this.actions(g)
    this.reading(g)
    const notice = el('#notice')
    const result = g.probeResult
    const feedback =
      result && !g.exposed && !g.probing && (result.hit || g.tool === 'probe')
        ? 'Probe ' +
          result.attempt +
          ' · ' +
          (result.hit
            ? 'Soft contact at ' + result.depth.toFixed(1) + ' m · Left in place'
            : 'No contact to ' + result.depth.toFixed(1) + ' m · Withdrawn')
        : ''
    show(notice, !!g.notice || !!feedback)
    if (g.notice) {
      notice.dataset.kind = g.notice.kind
      write(notice, g.notice.text)
    } else if (feedback) {
      notice.dataset.kind = result!.hit ? 'good' : 'notice'
      write(notice, feedback)
    }
    this.markers(g, world)
  }

  private opening(g: Rescue, world: RescueWorld) {
    const t = g.intro
    const caption = el('#caption')
    const state = t < RELEASE ? 'start' : t < BURIED ? 'slide' : 'gone'
    caption.dataset.state = state
    html(
      caption,
      state === 'start'
        ? '<b>Léo</b> I’ll go first. Watch my line.'
        : state === 'slide'
          ? '<b>Avalanche!</b> Keep your eyes on Léo.'
          : 'Léo’s gone under. Wait for the snow to settle.',
    )
    if (t < 6.22) this.mark('focus', world, 'skier', 0.28, 'Léo', 'partner')
  }
  private clock(g: Rescue) {
    const node = el('#clock')
    const label = g.airway ? 'Rescue time' : 'Burial time'
    const value = formatTime(g.airway ? g.elapsed : g.burial)
    const status = g.airway
      ? 'Airway clear'
      : g.risk === 'critical'
        ? 'Brain injury risk'
        : g.risk === 'high'
          ? 'Low oxygen'
          : 'Buried'
    node.dataset.risk = g.airway ? 'clear' : g.risk
    const narrow = window.innerWidth <= 1050
    const warning = g.risk === 'high' || g.risk === 'critical'
    write(el('#clock-name'), narrow && !g.airway && warning ? status : label)
    write(el('#time'), value)
    write(el('#rate'), g.phase === 'descent' ? '1×' : g.options.rate + '×')
    write(el('#danger'), status)
    el('.clock-track div').style.transform =
      'scaleX(' + (g.airway ? 1 : Math.max(0, 1 - g.burial / g.limit)) + ')'
  }

  private markers(g: Rescue, world: RescueWorld) {
    if (g.droppedSkis) {
      const d = Math.hypot(g.player.x - g.droppedSkis.x, g.player.z - g.droppedSkis.z)
      this.mark(
        'skis-mark',
        world,
        g.droppedSkis,
        0.2,
        'Skis · ' + d.toFixed(d < 5 ? 1 : 0) + ' m',
        'skis',
        true,
      )
    }
    if (g.pack) {
      const distance = g.packDistance
      const lookingAtPack = Math.abs(wrap(bearing(g.player, g.pack) - g.yaw)) < 1
      if (g.requested || (g.packAway && lookingAtPack)) {
        const text = 'Pack · ' + distance.toFixed(distance < 5 ? 1 : 0) + ' m'
        this.mark('pack-mark', world, g.pack, 0.55, text, 'rucksack', g.missingGear)
      }
      if (g.requested) return
    }
    if (!g.options.guided) return
    if (g.strike || g.exposed) {
      if (g.task) return
      if (!g.withinReach) {
        this.mark(
          'focus',
          world,
          g.anchor,
          g.exposed ? 0.45 : 1.34,
          g.exposed ? 'Léo' : 'Probe · ' + g.depth.toFixed(1) + ' m',
          'strike',
          true,
        )
      } else if (!g.exposed && !g.searching && g.tool === 'shovel' && !g.downhill) {
        this.mark('dig-mark', world, g.digSpot, 0.12, 'Stand here', 'dig', true)
      } else if (g.strike && !g.exposed && !g.notice) {
        this.mark('focus', world, g.strike, 0.12, 'Probe', 'strike', true)
      }
    }
  }
  private mark(
    id: string,
    world: RescueWorld,
    p: Point | 'skier',
    h: number,
    label: string,
    type: string,
    pin = false,
  ) {
    const q = world.project(p, h)
    const marker = el('#' + id)
    const x = q.inFront ? q.x : q.x < world.width / 2 ? world.width : 0
    const y = !q.inFront ? world.height * 0.43 : q.y
    const center = clamp(x, 65, world.width - 65)
    // The safe part of the view depends on the camera angle, the phone's
    // orientation and which tools are active. Reserve space on this line.
    let minY = 62,
      maxY = world.height - 74
    if (p !== 'skier') {
      const overlaps = (rect: DOMRect) =>
        rect.width && center + 56 > rect.left && center - 56 < rect.right
      for (const selector of ['#advice', '#heading', '#signal', '#clock', '.game-options']) {
        const box = el(selector).getBoundingClientRect()
        if (overlaps(box)) minY = Math.max(minY, box.bottom + 54)
      }
      for (const selector of [
        '#notice',
        '#interact',
        '#work',
        '#tools',
        '#travel',
        '#stick',
        '#caption',
      ]) {
        const box = el(selector).getBoundingClientRect()
        if (overlaps(box)) maxY = Math.min(maxY, box.top - 9)
      }
      if (maxY < minY) minY = maxY
    }
    const off = !q.inFront || q.x < 49 || q.x > world.width - 49 || q.y < minY || q.y > maxY
    if (off && !pin) return
    marker.dataset.type = type
    marker.classList.toggle('edge', off)
    marker.style.transform =
      'translate(' +
      Math.round(center) +
      'px,' +
      Math.round(clamp(y, minY, maxY)) +
      'px) translate(-50%, -100%)'
    const vertical = q.inFront && q.x >= 49 && q.x <= world.width - 49
    const side = x < world.width / 2 ? '‹ ' + label : label + ' ›'
    const edge = vertical ? (q.y < minY ? '↑ ' : '↓ ') + label : side
    write(marker.querySelector('span')!, off ? edge : label)
    show(marker, true)
  }

  private equipment(g: Rescue) {
    const away = g.packAway
    for (const [action] of belt) {
      const button = el<HTMLButtonElement>('#slot-' + action)
      const on =
        (action === 'beacon' && g.tool === 'beacon') ||
        (action === 'takeProbe' && g.tool === 'probe') ||
        (action === 'takeShovel' && g.tool === 'shovel')
      const done =
        (action === 'beacon' && g.exposed) ||
        (action === 'call' && g.called) ||
        (action === 'assess' && g.checked) ||
        (action === 'takeProbe' && (g.strike !== null || g.exposed)) ||
        (action === 'takeShovel' && g.exposed)
      const missing =
        away &&
        ((action === 'pack' && g.gearInPack) ||
          (action === 'takeProbe' && !g.unpacked.has('probe') && !g.strike) ||
          (action === 'takeShovel' && !g.unpacked.has('shovel')))
      button.dataset.state = done ? 'done' : on ? 'active' : missing ? 'away' : ''
      button.disabled = !!g.task || done
      button.setAttribute('aria-pressed', String(on || done))
    }
    const pack = !g.pack ? 'Take off' : away ? 'Find pack' : g.pack.open ? 'Put on' : 'Open pack'
    write(el('#slot-pack span'), pack)
    const label = pack.includes('pack') ? pack : pack + ' pack'
    el('#slot-pack').title = label + ' (4)'
    el('#slot-pack').setAttribute('aria-label', label)
    write(el('#slot-assess span'), g.checked ? 'Checked' : 'Safety')
    write(el('#slot-call span'), g.called ? 'Called' : 'Call')
  }

  private actions(g: Rescue) {
    const interaction = el('#interact')
    const work = el('#work')
    const current = prompt(g)
    show(interaction, !g.task && !!current)
    show(work, !!g.task)
    if (g.task) {
      const { kind, elapsed, duration } = g.task
      const probing = g.probing
      write(
        el('#work strong'),
        probing
          ? probing.contact
            ? 'Soft contact'
            : probing.withdrawing
              ? 'Withdrawing probe'
              : 'Probing · ' + probing.depth.toFixed(1) + ' m'
          : workLabels[kind],
      )
      write(el('#work span'), Math.ceil(duration - elapsed) + 's')
      el('.work-track div').style.transform = 'scaleX(' + elapsed / duration + ')'
    } else if (current) {
      const [, icon, label] = current
      if (interaction.dataset.label !== label) {
        interaction.dataset.label = label
        interaction.innerHTML = svg(icon) + label + '<kbd>E</kbd>'
      }
    }
  }

  private reading(g: Rescue) {
    const node = el('#signal')
    const held = g.tool === 'beacon'
    const visible =
      (held || (g.searching && !g.strike)) && !g.exposed && !g.missingGear && g.task?.kind !== 'call'
    show(node, visible)
    if (!visible) return
    const mode = el('#beacon-mode')
    node.dataset.mode = held ? g.beaconMode : 'stowed'
    show(mode, held)
    if (held) {
      for (const button of mode.querySelectorAll('button')) {
        const selected = g.beaconMode === button.dataset.action
        button.setAttribute('aria-pressed', String(selected))
        button.disabled = selected || !!g.task
      }
    }
    const r = g.reading
    node.dataset.fine = String(r?.turn === null)
    show(el('#signal strong'), g.searching)
    const minimum = r?.turn === null && !g.strike
    show(el('#signal span'), !held || minimum)
    show(el('#signal i'), !!r && r.turn !== null)
    if (r?.turn) el('#signal i').style.transform = 'rotate(' + r.turn + 'rad)'
    else el('#signal i').style.transform = ''
    write(el('#signal strong'), r ? r.distance.toFixed(1) + ' m' : g.searching ? 'No signal' : '')
    write(el('#signal span'), minimum ? 'Min ' + g.best.toFixed(1) + ' m' : !held ? 'Search' : '')
  }
}
