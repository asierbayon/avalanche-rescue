import { readFile } from 'node:fs/promises'
import { expect, test as base, type Page } from '@playwright/test'

// Play the production bundle through its normal controls. A repeatable draw
// from the browser's RNG gives each scenario a consistent line and burial.
const test = base.extend<{ seed: number }>({ seed: [440, { option: true }] })
const errors: string[] = []
test.beforeEach(async ({ page, offline, seed }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (event) => {
    if (event.type() === 'error') errors.push(event.text())
  })
  await page.addInitScript((seed) => {
    const fill = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = (array) => {
      if (array instanceof Uint32Array && array.length === 1) {
        array[0] = seed
        return array
      }
      return fill(array)
    }
  }, seed)
  const time = Date.UTC(2026, 0, 16, 12)
  await page.clock.install({ time })
  await page.clock.pauseAt(time + 1000)
  if (offline) {
    // Test the exact HTML in an empty document so there is no web root to
    // resolve stray URLs against. The browser context is offline throughout.
    await page.goto('about:blank')
    page.on('request', (request) => {
      if (!request.url().startsWith('data:')) errors.push('Unexpected resource ' + request.url())
    })
    await page.setContent(await readFile('dist/avalanche-rescue.html', 'utf8'))
  } else await page.goto('/')
  await expect(page.getByRole('heading', { name: /Avalanche Rescue/i })).toBeVisible()
})
test.afterEach(() => expect(errors).toEqual([]))

test('unguided is the default, explicit choices persist and missed probe feedback stays visible', async ({
  page,
}) => {
  const toggle = page.locator('#home [data-ui=guided]')
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await page.evaluate(() =>
    localStorage.setItem('alpine-sim.settings', JSON.stringify({ guided: true, sound: false })),
  )
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await toggle.click({ force: true })
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click({ force: true })
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await page.getByRole('button', { name: 'Start rescue', exact: true }).click({ force: true })
  await page.locator('#skip').waitFor()
  await press(page, 'Space')
  await expect(page.locator('#advice')).toBeHidden()
  await press(page, '4')
  await press(page, '4')
  await press(page, '2')
  await press(page, 'e', 3000)
  await expect(page.locator('#notice')).toContainText('No contact to 2.4 m')
  await page.clock.fastForward(5000)
  await expect(page.locator('#notice')).toHaveText('Probe 1 · No contact to 2.4 m · Withdrawn')
  await expect(page.locator('#interact')).toContainText('Probe here')
  await expect(page.locator('#focus')).toBeHidden()
})

test.describe('portable HTML', () => {
  test.use({ offline: true })
  test('the descent and full rescue work from a single file with no network', async ({ page }) => {
    await page.locator('#home [data-ui=guided]').click({ force: true })
    await page.getByRole('button', { name: 'Start rescue' }).click({ force: true })
    await expect(page.locator('#scene')).toBeVisible({ timeout: 15000 })
    await expect(page.locator('#focus')).toContainText('Léo')
    await expect(page.locator('#clock')).toBeHidden()
    for (let i = 0; i < 24; i++) await page.clock.fastForward(200)
    await expect(page.locator('#caption')).toContainText('Avalanche!')
    await expect(page.locator('#clock')).toBeHidden()
    for (let i = 0; i < 15; i++) await page.clock.fastForward(200)
    await expect(page.locator('#caption')).toContainText('gone under')
    await page.mouse.click(640, 455)
    await page.clock.fastForward(50)
    await expect(page.locator('#focus')).toBeHidden()
    await expect(page.locator('#clock')).toBeVisible()
    for (let i = 0; i < 12; i++) await page.clock.fastForward(200)
    await expect(page.locator('#focus')).toBeHidden()
    for (let i = 0; i < 7; i++) await page.clock.fastForward(200)
    await expect(page.locator('#skip')).toBeHidden()
    await prepare(page)
    await reachPartner(page)
    await expect(page.getByRole('dialog')).toContainText('Partner rescued')
  })
})

async function press(page: Page, key: string, ms = 50) {
  await page.keyboard.press(key)
  await page.clock.fastForward(ms)
}
async function walk(page: Page, key: string, ms: number) {
  await page.keyboard.down(key)
  await page.clock.fastForward(ms)
  await page.keyboard.up(key)
  await page.clock.fastForward(50)
}
async function start(page: Page) {
  const guidance = page.locator('#home [data-ui=guided]')
  if ((await guidance.getAttribute('aria-checked')) === 'false') await guidance.click({ force: true })
  await page.getByRole('button', { name: 'Start rescue' }).click({ force: true })
  await expect(page.locator('#scene')).toBeVisible({ timeout: 15000 })
  await expect(page.locator('#caption')).toContainText('I’ll go first')
  await press(page, 'Space')
  await expect(page.locator('#time')).toHaveText(/00:0[45]/)
}
async function prepare(page: Page) {
  await press(page, 'e', 2450)
  await expect(page.locator('#slot-assess')).toBeDisabled()
  await press(page, 'e', 3600)
  await expect(page.locator('#slot-call')).toBeDisabled()
  await expect(page.locator('#interact')).toContainText('Take beacon')
  await press(page, 'e')
  await expect(page.locator('[data-action=send]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#interact')).toContainText('Switch to Search')
  await press(page, 'm')
  await expect(page.locator('[data-action=search]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#signal')).toContainText('No signal')
  await expect(page.locator('#focus')).toBeHidden()
}
async function reachPartner(page: Page, toolsReady = false) {
  const action = page.locator('#interact')
  // Follow the visible beacon instead of assuming a constant movement speed.
  for (let i = 0; i < 160 && (await page.locator('#signal').getAttribute('data-fine')) !== 'true'; i++) {
    if ((await action.isVisible()) && (await action.innerText()).includes('Face signal'))
      await press(page, 'e')
    await walk(page, 'w', 500)
  }
  await expect(page.locator('#signal i')).toBeHidden()
  await press(page, 'r')
  const reading = async () => parseFloat(await page.locator('#signal strong').innerText())
  for (const [out, back] of [
    ['w', 's'],
    ['d', 'a'],
    ['a', 'd'],
  ]) {
    let best = await reading()
    for (let i = 0; i < 150; i++) {
      await walk(page, out, 150)
      const value = await reading()
      best = Math.min(best, value)
      if (value > best + 0.1) break
    }
    for (let i = 0; i < 150 && (await reading()) > best; i++) await walk(page, back, 150)
  }
  // The probe enters ahead of the player. Back up to the near edge of the minimum.
  const minimum = await reading()
  for (let i = 0; i < 150 && (await reading()) <= minimum; i++) await walk(page, 's', 150)
  expect(
    Number((await page.locator('#signal span').innerText()).match(/[\d.]+/)?.[0]),
  ).toBeLessThanOrEqual(1.5)
  if (!toolsReady) {
    await expect(action).toContainText('Take off pack')
    await press(page, 'e')
    await expect(action).toContainText('Open pack')
    await press(page, 'e')
    await expect(page.locator('#slot-pack')).toContainText('Put on')
  }
  await expect(action).toContainText('Take probe')
  await press(page, 'e')
  await expect(page.locator('#slot-takeProbe')).toHaveAttribute('aria-pressed', 'true')
  await press(page, 'e', 1400)
  await expect(action).toContainText('Take beacon')
  await expect(page.locator('#notice')).toContainText('Probe strike')
  await page.clock.fastForward(4000)
  await expect(page.locator('#notice')).toContainText(
    /Probe 1 · Soft contact at [\d.]+ m · Left in place/,
  )
  await press(page, 'e')
  await expect(action).toContainText('Switch to Send')
  await press(page, 'e')
  await expect(page.locator('[data-action=send]')).toHaveAttribute('aria-pressed', 'true')
  await expect(action).toContainText('Take shovel')
  await expect(page.locator('#dig-mark')).toBeHidden()
  await press(page, 'e')
  await expect(page.locator('#dig-mark')).toBeVisible()
  await expect(page.locator('#dig-mark')).toContainText('Stand here')
  for (let i = 0; i < 50 && (await page.locator('#dig-mark').isVisible()); i++)
    await walk(page, 'w', 150)
  await expect(page.locator('#dig-mark')).toBeHidden()
  await expect(page.locator('#focus')).toBeVisible()
  await expect(page.locator('#focus')).toContainText('Probe')
  await expect(action).toContainText('Take off skis to dig')
  await press(page, 'e', 2600)
  await expect(page.locator('#travel-status')).toContainText('On foot')
  await expect(page.locator('#advice')).toContainText('Dig toward the probe')
  await press(page, 'e', 3000)
  await expect(page.locator('#work')).toContainText('Digging')
  await press(page, 'e')
  await expect(action).toContainText('Keep digging')
  await press(page, 'e')
  for (let i = 0; i < 120 && (await page.locator('#work').isVisible()); i++)
    await page.clock.fastForward(1000)
  await expect(action).toContainText('Uncover face')
  await press(page, 'e', 2550)
  await expect(page.locator('#clock-name')).toHaveText('Rescue time')
  await expect(action).toContainText('Check breathing')
  await press(page, 'e', 3100)
}

test('a full rescue from the ridge to the breathing check, including a break from digging', async ({
  page,
}) => {
  await start(page)
  await prepare(page)
  await reachPartner(page)
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Partner rescued')
  await expect(dialog).toContainText('Safe approach')
  await dialog.locator('summary').click({ force: true })
  await expect(dialog.locator('.timeline')).toContainText('Beacon to Search')
  await expect(dialog.locator('.timeline')).toContainText('Probe strike')
  await expect(dialog.locator('.timeline')).toContainText('Beacon to Send')
  await expect(dialog.locator('.timeline')).toContainText('Breathing checked')
  await expect(dialog.locator('#review canvas')).toBeVisible()
  await expect(dialog.locator('#coverage strong')).toContainText('No separate search passes')
  await dialog.getByRole('button', { name: /First signal/ }).click({ force: true })
  await expect(dialog.getByRole('slider')).toHaveAttribute('aria-valuetext', /First signal/)
  await dialog.getByRole('button', { name: 'Retry slope' }).click({ force: true })
  await press(page, 'Space')
  await expect(page.locator('#interact')).toContainText('Check the slope')
  await expect(page.locator('#slot-takeShovel')).toHaveAttribute('data-state', '')
  await prepare(page)
  await page.clock.fastForward(157_000)
  await reachPartner(page)
  await expect(dialog).toContainText('Critical rescue')
  await expect(dialog).toContainText('may have caused brain injury')
  await expect(dialog.locator('.comparison')).toContainText('13:05 more')
})

test.describe('search pass review', () => {
  // A burial near the runout leaves room for two traverses before reception.
  test.use({ seed: 9 })
  test('the replay shows the gap only after the second traverse', async ({ page }) => {
    await start(page)
    await prepare(page)
    await walk(page, 'w', 2500)
    await walk(page, 'a', 10000)
    await walk(page, 'd', 32000)
    // Recover after the traverse so the next pass stays beyond the 20 m strip.
    await page.clock.fastForward(25000)
    await walk(page, 'w', 5500)
    await walk(page, 'a', 40000)
    await walk(page, 'w', 8000)
    await page.clock.fastForward(360_000)
    await page.locator('#review summary').click({ force: true })
    const result = page.locator('#coverage strong')
    await expect(result).toContainText(/\d+ m² missed between passes/)
    await page.getByRole('button', { name: /Beacon to Search/ }).click({ force: true })
    await expect(result).toContainText('No separate search passes')
    await page.getByRole('button', { name: /First signal/ }).click({ force: true })
    await expect(result).toContainText(/\d+ m² missed between passes/)
  })
})

test('leaving the pack on the ridge forces a timed climb to retrieve it', async ({ page }) => {
  await page.locator('#home [data-ui=settings]').click()
  await page.locator('[data-ui=rate-1]').click()
  await page.locator('#dialog .cta').click()
  await start(page)
  await prepare(page)
  await press(page, '4')
  await expect(page.locator('#slot-pack')).toContainText('Open pack')
  await walk(page, 'w', 16_000)
  await press(page, '2')
  await expect(page.locator('#notice')).toHaveText('Your probe is in the pack')
  await expect(page.locator('#slot-takeProbe')).toHaveAttribute('data-state', 'away')
  await expect(page.locator('#pack-mark')).toContainText('Pack')
  await press(page, '4')
  await expect(page.locator('#slot-pack')).toContainText('Find pack')
  await expect(page.locator('#interact')).toBeHidden()
  for (let i = 0; i < 200 && (await page.locator('#slot-pack').innerText()).includes('Find pack'); i++) {
    const metres = Number((await page.locator('#pack-mark').innerText()).match(/([\d.]+) m/)?.[1])
    await walk(page, 'w', metres > 4 ? 5000 : 1000)
  }
  await expect(page.locator('#slot-pack')).toContainText('Open pack')
  await press(page, 'e')
  const [minutes, seconds] = (await page.locator('#time').innerText()).split(':').map(Number)
  expect(minutes * 60 + seconds).toBeGreaterThan(150)
  await expect(page.locator('#interact')).toContainText('Take probe')
  await press(page, 'e')
  await press(page, '3')
  await expect(page.locator('#slot-takeShovel')).toHaveAttribute('data-state', 'active')
  await press(page, '4')
  await expect(page.locator('#notice')).toHaveText('Pack back on')
  await expect(page.locator('#pack-mark')).toBeHidden()
  await press(page, '1')
  await press(page, 'r')
  // The pack is picked up slightly downhill of the original starting point.
  await reachPartner(page, true)
  await expect(page.getByRole('dialog')).toContainText('Partner rescued')
  await expect(page.getByRole('dialog')).not.toContainText('moved out of signal range')
  await expect(page.getByRole('dialog')).toContainText('Time without your pack')
  await expect(page.getByRole('dialog')).toContainText(/Time returning for gear \d{2}:\d{2}/)
  await page.locator('#review summary').click({ force: true })
  await page.getByRole('button', { name: /Tool missing/ }).click({ force: true })
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuetext', /Tool missing/)
})

test('the clock stops in menus and can reach oxygen loss, injury risk and a fatal outcome', async ({
  page,
}) => {
  await start(page)
  await press(page, 'Escape', 50000)
  await expect(page.getByRole('dialog')).toContainText('Paused')
  await expect(page.locator('#time')).toHaveText('00:05')
  await press(page, 'Escape')
  await page.clock.fastForward(125000)
  await expect(page.locator('#danger')).toHaveText('Low oxygen')
  await press(page, 'h', 10000)
  await expect(page.getByRole('dialog')).toContainText('Field guide')
  await press(page, 'Escape', 80000)
  await expect(page.locator('#danger')).toContainText('Brain injury')
  await page.clock.fastForward(120000)
  await expect(page.getByRole('dialog')).toContainText('Rescue too late')
  await page.getByRole('button', { name: 'Main menu' }).click({ force: true })
  await expect(page.locator('#home')).toBeVisible()
})

test.describe('phone controls', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  test('the stick moves downhill and the belt is reachable in both orientations', async ({ page }) => {
    const tap = async (selector: string, ms = 50) => {
      await page.locator(selector).tap({ force: true })
      await page.clock.fastForward(ms)
    }
    await expect(page.locator('#home [data-ui=guided]')).toHaveAttribute('aria-checked', 'false')
    await tap('#home [data-ui=settings]')
    await tap('[data-ui=rate-1]')
    await tap('#dialog .cta')
    await tap('[data-ui=start]')
    await expect(page.locator('#scene')).toBeVisible({ timeout: 15000 })
    await tap('#skip')
    await expect(page.locator('#advice')).toBeHidden()
    await expect(page.getByRole('meter', { name: /Stamina/ })).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#snow-condition')).toContainText('debris')
    await expect(page.locator('#rate')).toHaveText('1×')
    await expect(page.locator('#interact')).toBeHidden()
    await tap('#slot-assess', 2500)
    await tap('#slot-call', 3600)
    await expect(page.locator('#interact')).toBeHidden()
    await tap('#slot-beacon')
    await expect(page.locator('[data-action=send]')).toHaveAttribute('aria-pressed', 'true')
    await tap('[data-action=search]')
    await tap('#reset-view')
    await expect(page.locator('#signal')).toContainText('No signal')
    const stick = await page.locator('#stick').boundingBox()
    expect(stick).toBeTruthy()
    const cdp = await page.context().newCDPSession(page)
    const x = stick!.x + stick!.width / 2,
      y = stick!.y + stick!.height / 2
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 45 }] })
    await page.clock.fastForward(9000)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.clock.fastForward(50)
    await expect(page.locator('#signal i')).toBeVisible()
    await expect(page.locator('#time')).toHaveText('00:20')
    const metres = async () => parseFloat(await page.locator('#signal strong').innerText())
    const startDistance = await metres()
    const staminaBefore = await page.locator('#stamina').getAttribute('value')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 76 }] })
    await expect(page.locator('#stick')).toHaveClass('hurrying')
    await page.clock.fastForward(2000)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.clock.fastForward(50)
    await expect(page.locator('#stick')).not.toHaveClass('hurrying')
    expect(startDistance - (await metres())).toBeGreaterThan(5)
    expect(Number(await page.locator('#stamina').getAttribute('value'))).toBeLessThan(
      Number(staminaBefore),
    )
    await page.setViewportSize({ width: 720, height: 360 })
    await page.clock.fastForward(50)
    await tap('[data-action=send]')
    await expect(page.locator('#signal strong')).toBeHidden()
    await expect(page.locator('#signal i')).toBeHidden()
    await tap('[data-action=search]')
    await expect(page.locator('#signal i')).toBeVisible()
    const tools = page.locator('#tools button')
    await expect(tools).toHaveCount(6)
    for (const button of await tools.all()) await expect(button).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#skis')).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('meter', { name: /Stamina/ })).toBeInViewport({ ratio: 1 })
    const travelBox = await page.locator('#travel').boundingBox()
    expect(travelBox!.y).toBeGreaterThan(180)
    await tap('#skis', 2600)
    await expect(page.locator('#travel-status')).toContainText('On foot')
    await tap('#skis', 4050)
    await expect(page.locator('#travel-status')).toContainText('On skis')
    await tap('#slot-takeProbe')
    await expect(page.locator('#interact')).toContainText('Take off pack')
    await expect(page.locator('#slot-takeProbe')).toHaveAttribute('aria-pressed', 'false')
    await tap('#slot-pack')
    await expect(page.locator('#slot-pack')).toContainText('Open pack')
    await tap('#slot-takeProbe')
    await expect(page.locator('#slot-takeProbe')).toHaveAttribute('aria-pressed', 'false')
    await tap('#slot-pack')
    await expect(page.locator('#slot-pack')).toContainText('Put on')
    await tap('#slot-takeProbe')
    await expect(page.locator('#slot-takeProbe')).toHaveAttribute('aria-pressed', 'true')
    await tap('#slot-pack')
    await expect(page.locator('#slot-pack')).toContainText('Take off')
    await tap('#play [data-ui=pause]')
    await expect(page.getByRole('dialog')).toContainText('Paused')
  })
})

test('skis can be removed, located and recovered with keyboard and touch controls', async ({ page }) => {
  await start(page)
  await expect(page.locator('#travel-status')).toHaveText('On skis · Deep powder')
  await press(page, '5', 1000)
  await expect(page.locator('#work')).toContainText('Taking off skis')
  await expect(page.locator('#travel-status')).toContainText('On skis')
  await press(page, 'e')
  await expect(page.locator('#skis-mark')).toBeHidden()
  await page.locator('#skis').click()
  await page.clock.fastForward(2600)
  await expect(page.locator('#travel-status')).toHaveText('On foot · Deep powder')
  await expect(page.locator('#skis-mark')).toContainText('Skis')
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 720, height: 360 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport)
    const notice = await page.locator('#notice').boundingBox()
    const travel = await page.locator('#travel').boundingBox()
    expect(notice!.y + notice!.height).toBeLessThan(travel!.y)
    await expect(page.locator('#skis')).toBeInViewport({ ratio: 1 })
  }
  await walk(page, 'w', 15000)
  const staminaAfterPowder = Number(await page.locator('#stamina').getAttribute('value'))
  expect(staminaAfterPowder).toBeLessThan(0.9)
  await expect(page.locator('#skis')).toHaveAccessibleName('Find skis')
  await page.locator('#skis').click()
  await page.clock.fastForward(50)
  await expect(page.locator('#work')).toBeHidden()
  for (let i = 0; i < 100 && (await page.locator('#skis').innerText()).includes('Find skis'); i++)
    await walk(page, 'w', 500)
  await expect(page.locator('#skis')).toHaveAccessibleName('Put on skis')
  expect(Number(await page.locator('#stamina').getAttribute('value'))).toBeLessThan(staminaAfterPowder)
  await page.locator('#skis').click()
  await page.clock.fastForward(4050)
  await expect(page.locator('#travel-status')).toContainText('On skis')
  await expect(page.locator('#skis-mark')).toBeHidden()
})
