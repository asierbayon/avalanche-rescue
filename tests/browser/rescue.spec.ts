import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

// Play the production bundle through its normal controls. A repeatable draw
// from the browser's RNG gives every run the same line and burial.
const errors: string[] = []
test.beforeEach(async ({ page, offline }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (event) => {
    if (event.type() === 'error') errors.push(event.text())
  })
  await page.addInitScript(() => {
    const fill = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = (array) => {
      if (array instanceof Uint32Array && array.length === 1) {
        array[0] = 440
        return array
      }
      return fill(array)
    }
  })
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

test.describe('portable HTML', () => {
  test.use({ offline: true })
  test('the descent and full rescue work from a single file with no network', async ({ page }) => {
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
  await page.getByRole('button', { name: 'Start rescue' }).click({ force: true })
  await expect(page.locator('#scene')).toBeVisible({ timeout: 15000 })
  await expect(page.locator('#caption')).toContainText('I’ll go first')
  await press(page, 'Space')
  await expect(page.locator('#time')).toHaveText('00:05')
}
async function prepare(page: Page) {
  await press(page, 'e', 2450)
  await expect(page.locator('#slot-assess')).toBeDisabled()
  await press(page, 'e', 3600)
  await expect(page.locator('#slot-call')).toBeDisabled()
  await press(page, 'e')
  await expect(page.locator('#signal')).toContainText('No signal')
  await expect(page.locator('#focus')).toBeHidden()
}
async function reachPartner(page: Page, travel = 15000) {
  const action = page.locator('#interact')
  await walk(page, 'w', travel)
  await expect(page.locator('#signal i')).toBeVisible()
  await walk(page, 'd', 950)
  await walk(page, 'w', 6100)
  await expect(page.locator('#signal i')).toBeHidden()
  await expect(page.locator('#signal')).toContainText('Min 1.5 m')
  await expect(action).toContainText('Take probe')
  await press(page, 'e')
  await expect(page.locator('#slot-takeProbe')).toHaveAttribute('aria-pressed', 'true')
  await press(page, 'e', 1400)
  await expect(action).toContainText('Take shovel')
  await expect(page.locator('#dig-mark')).toBeVisible()
  await press(page, 'e')
  await walk(page, 'w', 2900)
  await expect(page.locator('#advice')).toContainText('Dig toward the probe')
  await press(page, 'e', 3000)
  await expect(page.locator('#work')).toContainText('Digging')
  await press(page, 'e')
  await expect(action).toContainText('Keep digging')
  await press(page, 'e', 28100)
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
  await expect(dialog.locator('.timeline')).toContainText('Probe strike')
  await expect(dialog.locator('.timeline')).toContainText('Breathing checked')
  await expect(dialog.locator('#review canvas')).toBeVisible()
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

test('leaving the pack on the ridge forces a timed climb to retrieve it', async ({ page }) => {
  await start(page)
  await prepare(page)
  await press(page, '4')
  await expect(page.locator('#slot-pack')).toContainText('Pick up')
  await walk(page, 'w', 16_000)
  await press(page, '2')
  await expect(page.locator('#notice')).toHaveText('Your probe is in the pack')
  await expect(page.locator('#slot-takeProbe')).toHaveAttribute('data-state', 'away')
  await expect(page.locator('#pack-mark')).toContainText('Pack')
  await press(page, '4')
  await expect(page.locator('#slot-pack')).toContainText('Find pack')
  await expect(page.locator('#interact')).toBeHidden()
  await walk(page, 'w', 64_500)
  await expect(page.locator('#slot-pack')).toContainText('Pick up')
  await press(page, 'e')
  await expect(page.locator('#notice')).toHaveText('Pack recovered')
  await expect(page.locator('#pack-mark')).toBeHidden()
  await expect(page.locator('#time')).toHaveText('07:19')
  await press(page, '3')
  await expect(page.locator('#slot-takeShovel')).toHaveAttribute('data-state', 'active')
  await press(page, '1')
  await press(page, 'r')
  // The pack is picked up slightly downhill of the original starting point.
  await reachPartner(page, 14624)
  await expect(page.getByRole('dialog')).toContainText('Partner rescued')
  await expect(page.getByRole('dialog')).not.toContainText('moved out of signal range')
  await expect(page.getByRole('dialog')).toContainText('Time without your pack')
  await expect(page.getByRole('dialog')).toContainText('From missing gear to pack retrieval 05:23')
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
    await tap('#home [data-ui=guided]')
    await tap('#home [data-ui=settings]')
    await tap('[data-ui=rate-1]')
    await tap('#dialog .cta')
    await tap('[data-ui=start]')
    await expect(page.locator('#scene')).toBeVisible({ timeout: 15000 })
    await tap('#skip')
    await expect(page.locator('#advice')).toBeHidden()
    await expect(page.locator('#rate')).toHaveText('1×')
    await expect(page.locator('#interact')).toBeHidden()
    await tap('#slot-assess', 2500)
    await tap('#slot-call', 3600)
    await expect(page.locator('#interact')).toBeHidden()
    await tap('#slot-beacon')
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
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 76 }] })
    await expect(page.locator('#stick')).toHaveClass('hurrying')
    await page.clock.fastForward(2000)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.clock.fastForward(50)
    await expect(page.locator('#stick')).not.toHaveClass('hurrying')
    expect(startDistance - (await metres())).toBeGreaterThan(10)
    await page.setViewportSize({ width: 720, height: 360 })
    await page.clock.fastForward(50)
    const tools = page.locator('#tools button')
    await expect(tools).toHaveCount(6)
    for (const button of await tools.all()) await expect(button).toBeInViewport({ ratio: 1 })
    await tap('#slot-pack')
    await expect(page.locator('#slot-pack')).toContainText('Pick up')
    await tap('#slot-pack')
    await expect(page.locator('#slot-pack')).toContainText('Drop pack')
    await tap('#play [data-ui=pause]')
    await expect(page.getByRole('dialog')).toContainText('Paused')
  })
})
