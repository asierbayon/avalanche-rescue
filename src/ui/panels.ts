import { el, svg, type Icon } from './icons.ts'
import { formatTime, lessons, type ClockRate, type Options, type Rescue } from '../sim/rescue.ts'
import { connectReview, reviewMarkup } from './review.ts'

export type Preferences = Options & {
  sound: boolean
  motion: boolean
  detail: 'auto' | 'low' | 'high'
  sensitivity: number
}

export function getPreferences(): Preferences {
  const prefs: Preferences = {
    guided: false,
    rate: 5,
    sound: true,
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    detail: 'auto',
    sensitivity: 1,
  }
  try {
    const saved = JSON.parse(localStorage.getItem('alpine-sim.settings') || '{}')
    // The old key also stored the former enabled default. Start unguided once
    // on migration; from now on an explicit choice is remembered separately.
    if (typeof saved.guidance === 'boolean') prefs.guided = saved.guidance
    for (const k of ['sound', 'motion'] as const) {
      if (typeof saved[k] === 'boolean') prefs[k] = saved[k]
    }
    if ([1, 5, 8].includes(saved.rate)) prefs.rate = saved.rate
    if (['low', 'auto', 'high'].includes(saved.detail)) prefs.detail = saved.detail
    if (typeof saved.sensitivity === 'number' && saved.sensitivity >= 0.4 && saved.sensitivity <= 2) {
      prefs.sensitivity = saved.sensitivity
    }
  } catch {
    /* Storage can be disabled in private browsing. */
  }
  return prefs
}

export function applyPreferences(prefs: Preferences) {
  try {
    const { guided, ...rest } = prefs
    localStorage.setItem('alpine-sim.settings', JSON.stringify({ ...rest, guidance: guided }))
  } catch {
    /* optional */
  }
  document
    .querySelectorAll('[data-ui=guided]')
    .forEach((button) => button.setAttribute('aria-checked', String(prefs.guided)))
  const sound = prefs.sound ? 'Mute sound' : 'Enable sound'
  for (const btn of document.querySelectorAll<HTMLButtonElement>('.circle[data-ui=sound]')) {
    btn.title = sound
    btn.setAttribute('aria-label', sound)
    btn.innerHTML = svg(prefs.sound ? 'sound' : 'mute')
  }
  updateScreenButton()
}

export function updateScreenButton() {
  const active = !!document.fullscreenElement
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-ui=screen]')) {
    btn.hidden = !document.fullscreenEnabled
    btn.title = active ? 'Exit full screen' : 'Full screen'
    btn.setAttribute('aria-label', btn.title)
    btn.innerHTML = svg(active ? 'exit' : 'screen')
  }
}

type Page = 'guide' | 'settings' | 'pause' | 'result' | 'error' | 'homeConfirm' | 'retryConfirm'
const tabs = ['Rescue steps', 'Controls', 'Timing']
const guide: [Icon, string, string][][] = [
  [
    [
      'eye',
      'Watch the slope',
      'Keep Léo in sight as he skis. Stay clear of moving snow. Check for further danger before entering the path.',
    ],
    [
      'call',
      'Alert rescuers',
      'Use the simulated call to report your location and one burial. Keep electronics away from a searching beacon.',
    ],
    [
      'beacon',
      'Search the debris',
      'Your beacon starts in Send. Select it and switch to Search. Reception range varies each rescue; use closer passes if you have no signal. Follow falling readings. Keep your pack with you until you need the probe.',
    ],
    [
      'probe',
      'Pinpoint the lowest reading',
      'Below 3 m, move in a cross without rotating. Probe the minimum, then work outward at roughly 25 cm spacing. A strike stops at soft contact and leaves the probe planted with a depth reading. A miss reaches 2.4 m and withdraws. The last result stays visible even with guidance off.',
    ],
    [
      'beacon',
      'Switch back to Send',
      'Léo is the only person buried in this scenario. Once the probe confirms his position, the search is over. Select your beacon and switch to Send before digging.',
    ],
    [
      'shovel',
      'Dig toward the probe',
      'Start downhill, about 1½ times the burial depth away. Dense debris and deeper burials take more work. Low stamina slows digging; progress stays if you stop. Uncover the face and check breathing.',
    ],
  ],
  [
    [
      'gamepad',
      'Move and turn',
      'Move with W A S D and hold Shift to hurry. Drag or use the arrow keys to look. On touch screens, swipe to look and drag the stick to move. Pull past its ring to hurry.',
    ],
    [
      'skis',
      'Skis and snow',
      'You start on skis without climbing skins. Press 5 or tap Take off skis to leave them here. Return to put them on again. Powder is very slow on foot, especially uphill. The exposed bed is firmer; rough debris slows skis. Searching and probing work on skis; take them off before digging.',
    ],
    [
      'timer',
      'Pace your effort',
      'Hurrying and digging drain stamina. Low stamina slows movement and shovel work. Sideways and backward ski steps, flat ski travel and climbing also drain stamina without Hurry. Walking uphill or through deep snow also drains stamina without Hurry; deeper snow and steeper climbs cost more. Forward downhill gliding and easy walking on supportive ground recover it slowly; stop to recover faster while the burial clock runs. The stamina meter and snow condition stay visible with guidance off. These are game mechanics.',
    ],
    [
      'mouse',
      'Interact',
      'Press E or select the action above your tools. Tap again to stop a timed action. Space skips the opening descent.',
    ],
    [
      'beacon',
      'Search and dig',
      'Select Beacon (1), then tap Send or Search or press M to switch modes. Changing tools keeps the current mode. Select the probe (2) or shovel (3) and use E to work.',
    ],
    [
      'pack',
      'Manage the pack',
      'Press 4 to take off the pack, then 4 to open it. Take the probe (2), shovel (3) or both. Press 4 to put the pack back on. From a distance, 4 faces the pack.',
    ],
    [
      'compass',
      'Orient yourself',
      'C calls help. X checks the slope. R looks downhill. H opens this guide. Escape pauses the game. All actions are also available on screen.',
    ],
  ],
  [
    [
      'timer',
      'Two clocks',
      'Burial time starts when Léo disappears. It stops when you uncover his face. Rescue time continues until help is called and you check his breathing. Both pause in menus.',
    ],
    [
      'settings',
      'Time scale',
      'At 5×, one second of play advances the rescue by five seconds. Choose 1× or 8× in settings before a run. Tool actions are condensed for play.',
    ],
    [
      'care',
      'A fictional outcome',
      'Lack of oxygen can cause brain injury or death. The game varies the time available each run. It cannot predict survival. Airway, trauma and other factors matter.',
    ],
    [
      'alert',
      'In a real emergency',
      'Protect yourself, contact local emergency services and follow their instructions. Never use this timer to decide when to stop a rescue.',
    ],
  ],
]
const toggle = (id: string, label: string, on: boolean, detail = '') =>
  `<button role="switch" class="setting" aria-checked="${on}" data-ui="${id}">
  <span>${label}<small>${detail}</small></span><span class="switch"></span></button>`

const actionButton = (id: string, text: string, icon: Icon, primary = false) =>
  `<button class="cta ${primary ? 'primary' : 'ghost'}" data-ui="${id}">${svg(icon)}${text}</button>`

export class Panels {
  dialog = el<HTMLDialogElement>('#dialog')
  page: Page | null = null
  returnToPause = false
  tab = 0
  prefs: Preferences
  private previous?: { seed: number; burial: number; fatal: boolean; title: string }
  constructor(preferences: Preferences) {
    this.prefs = preferences
    this.dialog.addEventListener('cancel', (event) => {
      event.preventDefault()
      this.close()
    })
    this.dialog.addEventListener('click', (event) => {
      const box = this.dialog.getBoundingClientRect()
      if (
        event.target === this.dialog &&
        (event.clientX < box.left ||
          event.clientX > box.right ||
          event.clientY < box.top ||
          event.clientY > box.bottom)
      )
        this.close()
    })
    this.dialog.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement
      if (input.id === 'sensitivity') {
        preferences.sensitivity = input.valueAsNumber
        applyPreferences(preferences)
      }
    })
  }

  dismiss() {
    this.dialog.close()
    this.page = null
    this.returnToPause = false
  }
  close() {
    if (this.page === 'result') return
    if (this.returnToPause) this.pause()
    else this.dismiss()
  }

  private render(page: Page, title: string, content: string, extra = '') {
    if (this.page === 'pause') this.returnToPause = true
    if (page === 'pause') this.returnToPause = false
    this.page = page
    const dialog = this.dialog
    dialog.className = page
    dialog.innerHTML = `<div class="panel-head">
      <h2 id="dialog-title">${title}</h2>
      ${page === 'result' ? '' : '<button class="circle" data-ui="close" aria-label="Close">' + svg('close') + '</button>'}
    </div><div class="panel-body">${content}</div>${extra}`
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
  }

  guide(tab = 0) {
    this.tab = tab
    const buttons = tabs
      .map((label, i) => `<button data-ui="guide${i}" aria-pressed="${i === tab}">${label}</button>`)
      .join('')
    const entries = guide[tab]
      .map(
        ([icon, title, detail]) => `<li>${svg(icon)}<div><h3>${title}</h3><p>${detail}</p></div></li>`,
      )
      .join('')
    this.render(
      'guide',
      'Field guide',
      `<nav class="segmented">${buttons}</nav>
      <ol>${entries}</ol>`,
      `<p class="disclaimer">${svg('info')}A game for practice. Take a certified avalanche rescue course before travelling in avalanche terrain.</p>`,
    )
  }

  settings(running: boolean, focus?: string) {
    const p = this.prefs
    const levels = <T extends string | number>(
      name: string,
      values: T[],
      value: T,
      after = '',
      locked = false,
    ) =>
      `<span class="segmented">${values.map((v) => `<button data-ui="${name}-${v}" aria-pressed="${value === v}" ${locked ? 'disabled' : ''}>${v}${after}</button>`).join('')}</span>`
    this.render(
      'settings',
      'Settings',
      `
      ${toggle('guided', 'Guided mode', p.guided, 'Suggest steps, tools and search markers')}
      <div class="setting"><span>Rescue clock<small>${running ? 'Set before starting a rescue' : 'Simulated seconds per second'}</small></span>
        ${levels<ClockRate>('rate', [1, 5, 8], p.rate, '×', running)}</div>
      ${toggle('sound', 'Sound', p.sound, 'Wind, avalanche, beacon and tools')}
      ${toggle('motion', 'Camera motion', p.motion, 'Head movement and impact shake')}
      <label for="sensitivity" class="setting">Look sensitivity
        <input id="sensitivity" type="range" min="0.4" max="2" step="0.1" value="${p.sensitivity}" /></label>
      <div class="setting">Graphics ${levels('detail', ['low', 'auto', 'high'], p.detail)}</div>
      ${actionButton('close', 'Done', 'check', true)}`,
    )
    if (focus)
      this.dialog
        .querySelector<HTMLButtonElement>(`[data-ui="${focus}"]`)
        ?.focus({ preventScroll: true })
  }

  pause() {
    this.render(
      'pause',
      'Paused',
      `<div class="stack">
      ${actionButton('close', 'Resume', 'play', true)}
      ${actionButton('guide', 'Field guide', 'book')}
      ${actionButton('settings', 'Settings', 'settings')}
      ${actionButton('retryConfirm', 'Restart rescue', 'restart')}
      <button class="quiet" data-ui="homeConfirm">Main menu</button>
      </div>`,
    )
  }

  confirm(retry: boolean) {
    this.render(
      retry ? 'retryConfirm' : 'homeConfirm',
      retry ? 'Restart rescue?' : 'End rescue?',
      `<p>You’ll lose progress on this attempt.</p><div class="actions">${actionButton('close', 'Cancel', 'close')}
        ${actionButton(retry ? 'retry' : 'home', retry ? 'Restart' : 'Main menu', retry ? 'restart' : 'arrow', true)}</div>`,
    )
  }

  error(webgl: boolean) {
    this.render(
      'error',
      'Unable to start',
      `<p>${
        webgl
          ? 'This game needs WebGL 2. Enable hardware acceleration or open it in a browser with WebGL 2 support.'
          : 'The slope could not load. Check the connection and try again.'
      }</p><div class="actions">${actionButton('close', 'Back to menu', 'arrow', true)}</div>`,
    )
  }

  result(g: Rescue) {
    const fatal = g.risk === 'fatal'
    const injury = g.risk === 'critical'
    const title = fatal ? 'Rescue too late' : injury ? 'Critical rescue' : 'Partner rescued'
    const message = fatal
      ? 'Léo died from oxygen loss in this scenario. Real rescue decisions must never be based on a clock.'
      : injury
        ? 'Léo is breathing, but prolonged oxygen loss may have caused brain injury. The rescue team is on its way.'
        : 'Léo is breathing. Help is on the way. Stay with him, keep him warm and monitor his breathing.'
    const last = this.previous
    let comparison = ''
    if (last?.seed === g.seed) {
      const difference = Math.floor(g.burial) - Math.floor(last.burial)
      comparison = 'Previous attempt · ' + last.title + ' · ' + formatTime(last.burial)
      if (!last.fatal && !fatal) {
        comparison +=
          difference === 0
            ? '<br>Same burial time.'
            : '<br>Léo spent <b>' +
              formatTime(Math.abs(difference)) +
              (difference < 0 ? ' less' : ' more') +
              '</b> under snow.'
      }
    }
    this.previous = { seed: g.seed, burial: g.burial, fatal, title }
    const tips = [...g.mistakes].map((id) => `<li>${lessons[id]}</li>`)
    if (fatal && g.exposed) tips.push('<li>Uncover the face as soon as you reach Léo.</li>')
    else if (fatal && g.strike)
      tips.push('<li>After a strike, take the shovel and dig toward the probe from downhill.</li>')
    else if (fatal)
      tips.push(
        '<li>Follow the decreasing beacon reading. Slow down and search in a cross near the lowest value.</li>',
      )
    if (g.recoveryTime > 0)
      tips.unshift('<li>Time returning for gear <b>' + formatTime(g.recoveryTime) + '</b></li>')
    if (g.mistakes.has('pack'))
      tips.unshift('<li>Time without your pack <b>' + formatTime(g.separatedTime) + '</b></li>')
    this.render(
      'result',
      title,
      `
      <p class="outcome">${message}</p>
      <div class="stats">
        <div><time>${formatTime(g.burial)}</time>Buried</div>
        <div><time>${formatTime(g.elapsed)}</time>Rescue time</div>
        <div><time>${g.attempts.length}</time>Probes</div>
      </div>
      <p class="note">${g.snow.label} · ${g.depth.toFixed(1)} m burial · ${g.receptionRange} m reception. Retry slope keeps these conditions.</p>
      ${comparison ? '<p class="comparison">' + comparison + '</p>' : ''}
      ${
        tips.length
          ? '<h3>For next time</h3><ul class="tips">' + tips.join('') + '</ul>'
          : '<p class="clean">' + svg('check') + ' Safe approach, early call and efficient gear use.</p>'
      }
      ${reviewMarkup(g)}
      <p class="note">Simulated outcome. In real life, follow emergency services’ instructions.</p>`,
      `<div class="result-buttons">${actionButton('retry', 'Retry slope', 'restart')}${actionButton('start', 'New rescue', 'play', true)}
      <button class="quiet" data-ui="home">Main menu</button></div>`,
    )
    connectReview(this.dialog, g)
  }
}
