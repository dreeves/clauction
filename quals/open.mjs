// Open Clauction in a real browser at its real address, https and all, except that everything
// is served from the directory above this one and time is fake: it stands still until told
// otherwise. (Except for smooth scrolling and CSS transitions and animations. There aren't any
// with reducedMotion.)
// Requests to anywhere else are blocked and tattled on.
import * as playwright from 'playwright'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const SITE = 'https://dreeves.github.io/clauction/'
const ROOT = fileURLToPath(new URL('..', import.meta.url))

// Which browser engines to try. Eg, BROWSERS=webkit npm run quals
export const engines = (process.env.BROWSERS ?? 'chromium,firefox,webkit').split(',')

// Real browsers don't let a page change its URL too often. Playwright turns that off, in Chromium
// and Firefox, so turn it back on. Also, Firefox gets suspicious about a site that's always gone
// again in a second without anyone touching it, so tell it not to worry about that.
const launched = {}
const launch = engine => launched[engine] ??= playwright[engine].launch({
  ignoreDefaultArgs: ['--disable-ipc-flooding-protection'],
  firefoxUserPrefs: { 'dom.navigation.navigationRateLimit.count': 200,
                      'privacy.bounceTrackingProtection.mode': 0 } })
export const closeAll = async () => {
  for (const browser of Object.values(launched)) await (await browser).close()
}

// Everything that any page ever complained about in the browser's console and so on
const gripes = []
export const allGripes = () => gripes.flat()

// The time is a unixtime. The default is 2021-12-30, day of the makeshift donut clauction.
export async function open(engine, { params = '', time = 1640870137, tz = 'America/New_York',
                                     width = 1280, height = 800, reducedMotion, touch } = {}) {
  const context = await (await launch(engine)).newContext({ timezoneId: tz, reducedMotion,
    viewport: { width, height }, hasTouch: touch,
    isMobile: touch && engine !== 'firefox' }) // Playwright can't do that with Firefox
  const page = await context.newPage()
  page.setDefaultTimeout(60000) // generous because the computer might be busy
  page.gripes = []
  gripes.push(page.gripes)
  const gripe = s => page.gripes.push(`${engine}, ${width}x${height}, ${params}: ${s}`)
  page.on('pageerror', e => gripe(`crash: ${e.message}`))
  page.on('console', m => ['error', 'warning'].includes(m.type()) && gripe(m.text()))
  await context.route('**/*', route => {
    const url = route.request().url()
    const path = ROOT + url.slice(SITE.length).split('?')[0]
    const file = path === ROOT ? ROOT + 'index.html' : path
    const ours = url.startsWith(SITE) && existsSync(file)
    if (!ours) gripe(`request for ${url}`)
    return ours ? route.fulfill({ path: file }) : route.abort()
  })
  await page.clock.install({ time: 1000*time - 60000 }) // it runs until we pause it
  await page.clock.pauseAt(1000*time)
  await page.addInitScript(() => {
    navigator.clipboard.writeText = async s => { window.pasteboard = s }
    // The menu for sending things to people. Some of these browsers don't have it.
    Object.defineProperty(navigator, 'share', { configurable: true, value: async it => { window.sent = it } })
  })
  await page.goto(SITE + params)
  await page.evaluate(async () => { await document.fonts.ready }) // things move when it gets there

  page.later = seconds => page.clock.runFor(1000*seconds)
  page.price = () => page.locator('#vnow').textContent()
  page.field = name => page.locator(`input[name=${name}]`)
  page.value = name => page.field(name).inputValue()
  page.link  = async () => { // the URL gets updated a fifth of a second after any change
    await page.later(0.2)
    return page.evaluate(() => location.href) // because page.url() lags behind
  }
  page.param = async name => new URL(await page.link()).searchParams.get(name)
  page.focused = () => page.evaluate(() => document.activeElement.id)
  page.oops  = async () => { // complaints come a second after whatever it is that's wrong
    await page.later(1)
    return page.locator('[role=alert]').textContent()
  }
  return page
}
