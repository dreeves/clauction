// Quals for the page, in real browsers
import { describe, test, after } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { expect, expectClose, expectThat } from './expect.mjs'
import { zstamp } from '../blerp.js'
import * as browsers from './open.mjs'

after(browsers.closeAll)

// Open a page and close it again when qual t is done with it. Firefox can't handle dozens of
// them at once.
async function open(t, ...specs) {
  const page = await browsers.open(...specs)
  t.after(() => page.context().close())
  return page
}

// A clauction that's a tenth of the way from $100 to $0 in a straight line at NOON
const NOON = 1640883600 // 2021-12-30 12:00:00 in New York
const live = '?tini=2021-12-30T16:50Z&tfin=2021-12-30T18:30Z&vini=$100&vfin=$0&concavity=0&hero='
const won  = `${live}bee&twon=2021-12-30T17:00Z`
const [EARLY, LATE] = [NOON - 3600, NOON + 86400] // before the start and after the end

// Amounts of time have thin spaces in them
const thin = s => s.replaceAll(' ', '\u2009')

// One that's already been won, s of the way through
const wonAt = s => `?tini=0&tfin=100&vini=$100&vfin=$0&concavity=0&hero=bee&twon=${100*s}`

// Width and height of all sorts of windows, minus roughly what the browser itself takes up
const WINDOWS = { 'phone zoomed to 150%': [260, 443],
                  'tiny phone': [320, 454], 'small phone': [375, 553], 'phone': [390, 664],
                  'small phone on its side': [667, 331], 'phone on its side': [750, 330],
                  'half a laptop': [720, 800],
                  'tablet': [820, 1180], 'tablet on its side': [1180, 820], 'old laptop': [1024, 768],
                  'small laptop': [1366, 625], 'laptop': [1440, 789], 'desktop': [1920, 970] }

// Where the handle of the slider is when the concavity is c. (It's as wide as it is tall, most of
// it see-through so that it's easy to get hold of.)
const handle = (page, c) => page.locator('#bend').evaluate((el, c) => {
  el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  const { left, top, width, height } = el.getBoundingClientRect()
  return [left + height/2 + (width - height) * (c - el.min) / (el.max - el.min), top + height/2]
}, c)

// Type a name and hit the buzzer
async function win(page, name = 'bee') {
  await page.field('hero').fill(name)
  await page.locator('#buzz').click()
}

// The middle of something
const middle = async locator => {
  const { x, y, width, height } = await locator.boundingBox()
  return [x + width/2, y + height/2]
}

for (const engine of browsers.engines) describe(engine, { concurrency: 4 }, () => {

/* ------------------------------- the clock -------------------------------- */

test('a fresh visit is a running clauction whose price changes every second', async t => {
  const page = await open(t, engine)
  const seen = [await page.price()]
  for (let i = 0; i < 5; i++) { await page.later(1); seen.push(await page.price()) }
  expect('watch for 5 seconds; how many different prices?', new Set(seen).size, 6)
})

test('it ticks on the second no matter when the page was opened', async t => {
  const page = await open(t, engine, { params: live, time: NOON - 0.6 })
  await page.later(0.5)
  expect('open it 0.6 seconds before noon and wait 0.5', await page.value('twon'), '2021-12-30 11:59:59')
  await page.later(0.1)
  expect('wait another 0.1', await page.value('twon'), '2021-12-30 12:00:00')
})

test('the price is right', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  expect('open a 100-minute $100 to $0 clauction 10 minutes in', await page.price(), '$90.00')
  await page.later(60)
  expect('a minute later', await page.price(), '$89.00')
})

test('the price is in the tab title', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  expectThat('open a clauction that is at $90.00', (await page.title()).includes('$90.00'),
    'title with $90.00 in it', await page.title())
  await page.later(60)
  expectThat('a minute later', (await page.title()).includes('$89.00'),
    'title with $89.00 in it', await page.title())
})

test('waits at the start value till the start and stays at the end value after the end', async t => {
  const early = await open(t, engine, { params: live, time: EARLY })
  expect('open it before the start', await early.price(), '$100')
  await early.later(5)
  expect('still before the start', await early.price(), '$100')
  const late = await open(t, engine, { params: live, time: LATE })
  expect('open it after the end', await late.price(), '$0')
  await win(late)
  expect('can you still have it for that? who won when?',
    [await late.price(), await late.param('twon')], ['$0', zstamp(LATE)])
})

test('"won at" keeps up with now, grayed out, until someone wins', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  expect('what does "won at" say at noon?', await page.value('twon'), '2021-12-30 12:00:00')
  await page.later(3)
  expect('3 seconds later', await page.value('twon'), '2021-12-30 12:00:03')
  expect('is it grayed out?', await page.field('twon').isDisabled(), true)
})

test('prices on the dial get crossed out as the clock passes them, except the last', async t => {
  const standing = async time => {
    const page = await open(t, engine, { params: live, time, reducedMotion: 'reduce' })
    return page.locator('#prices g').evaluateAll(els =>
      els.filter(el => getComputedStyle(el.querySelector('.strike')).opacity === '0')
         .map(el => el.querySelector('text').textContent))
  }
  const [before, during, after] = await Promise.all([EARLY, NOON + 3000, LATE].map(standing))
  expect('which ones are left before the start of $100 to $0 in a straight line?', before,
    ['100', '91', '82', '73', '64', '55', '45', '36', '27', '18', '9.1', '0'])
  expect('an hour into it, when it is at $40', during, ['36', '27', '18', '9.1', '0'])
  expect('after the end, when it can still be had for $0', after, ['0'])
})

test('the prices on the dial start and end with the start and end value', async t => {
  for (const [vini, vfin, concavity, first, last] of [['$10', '$-1', '0', '10', '-1'],
    ['$100000', '$0.25', '-1', '100K', '0.25'], ['$0', '$5', '-0.7', '0', '5']]) {
    const page = await open(t, engine, { params: '?tini=2021-12-30T17:00Z&tfin=2021-12-30T18:00Z' +
      `&vini=${vini}&vfin=${vfin}&concavity=${concavity}&hero=` })
    const dial = await page.locator('#prices text').allTextContents()
    expect(`${vini} to ${vfin}, concavity ${concavity}`, [dial[0], dial.at(-1)], [first, last])
    expect('is there any negative zero on it?', dial.includes('-0'), false)
  }
})

// Unless the curve is so steep that a few of them are practically 0
test('no two prices on the dial look the same', async t => {
  for (const [vini, vfin, ...concavities] of [['$100', '$0', 0, -0.7], ['$0.25', '$0.18', 0, -0.7], ['$100', '$98', 0, -0.7],
    ['$1250', '$1000', 0, -0.7], ['$1000000', '$0', 0, -0.7], ['$5', '$-5', 0]]) for (const concavity of concavities) {
    const page = await open(t, engine, { params:
      `?tini=2021-12-30T17:00Z&tfin=2021-12-30T18:00Z&vini=${vini}&vfin=${vfin}&concavity=${concavity}&hero=` })
    const dial = await page.locator('#prices text').allTextContents()
    expect(`${vini} to ${vfin}, concavity ${concavity}; which ones are repeats?`, dial.filter((s, i) => dial.indexOf(s) < i), [])
    await page.context().close()
  }
})

test('the prices on the dial fit inside the rim', async t => {
  for (const [vini, vfin] of [['$100', '$0'], ['$1', '$0'], ['$0.0625', '$0'], ['$1000000', '$0'], ['$-7', '$-1234567'], ['$1250', '$1000']]) {
    const page = await open(t, engine, { params:
      `?tini=2021-12-30T17:00Z&tfin=2021-12-30T18:00Z&vini=${vini}&vfin=${vfin}&concavity=0&hero=` })
    const spilled = await page.locator('#dial').evaluate(dial => {
      const middle = ({ left, right, top, bottom }) => [(left + right) / 2, (top + bottom) / 2]
      const face = dial.querySelector('.face').getBoundingClientRect()
      const [x0, y0] = middle(face)
      const px = 320 / face.width // the face is 320 wide in the units of the drawing
      return [...dial.querySelectorAll('#prices text')].filter(el => {
        const [x, y] = middle(el.getBoundingClientRect())
        const height = 0.7 * parseFloat(getComputedStyle(el).fontSize) // of a digit
        return Math.hypot(px * Math.abs(x - x0) + el.getComputedTextLength() / 2,
                          px * Math.abs(y - y0) + height / 2) > 158 // that's where the rim starts
      }).map(el => el.textContent)
    })
    expect(`${vini} to ${vfin}; what sticks out?`, spilled, [])
  }
})

test('counts down to the start and to the end', async t => {
  const page = await open(t, engine, { params: live, time: EARLY })
  const timers = () => page.locator('.timer b').allTextContents()
  expect('50 minutes before the start of a 100-minute clauction', await timers(),
    ['50m 0s', '2h 30m 0s'].map(thin))
  await page.later(1)
  expect('a second later', await timers(), ['49m 59s', '2h 29m 59s'].map(thin))
  const late = await open(t, engine, { params: live, time: NOON })
  expect('10 minutes into it', await late.locator('.timer b').allTextContents(),
    ['0s', '1h 30m 0s'].map(thin))
  await win(late)
  expect('and as soon as it is won', await late.locator('.timer b').allTextContents(),
    ['0s', '0s'])
})

test('a countdown that is not counting down is grayed out', async t => {
  const grayed = async (params, time) => {
    const page = await open(t, engine, { params, time })
    return page.locator('.timer').evaluateAll(els => els.map(el => getComputedStyle(el).opacity < 1))
  }
  expect('before the start; [start, end]', await grayed(live, EARLY),     [false, false])
  expect('during; [start, end]',           await grayed(live, NOON),      [true, false])
  expect('after the end; [start, end]',    await grayed(live, LATE),      [true, true])
  expect('after the win; [start, end]',    await grayed(won,  NOON + 60), [true, true])
})

test('the windmill only turns while the clauction is on', async t => {
  const turns = async (params, time) => {
    const page = await open(t, engine, { params, time, reducedMotion: 'reduce' }) // i.e., no easing
    const pose = () => page.locator('#dial .sails').evaluate(el => getComputedStyle(el).rotate)
    const before = await pose()
    await page.later(1)
    return before !== await pose()
  }
  expect('does it turn before the start?', await turns(live, EARLY), false)
  expect('during?',                        await turns(live, NOON), true)
  expect('after the end?',                 await turns(live, LATE), false)
  expect('after the win?',                 await turns(won,  NOON + 60), false)
})

// Seen from the front, that's how Dutch windmills turn
test('the windmill turns counterclockwise but the clock in the title does not', async t => {
  const page = await open(t, engine, { params: live, time: NOON + 7, reducedMotion: 'reduce' })
  const pose = () => page.locator('#dial .sails, h1 .ticker').evaluateAll(els =>
    els.map(el => parseFloat(getComputedStyle(el).rotate)))
  const before = await pose()
  await page.later(1)
  const after = await pose()
  expect('wait a second; how many degrees clockwise did [the clock, the windmill] turn?',
    after.map((angle, i) => Math.round(angle - before[i])), [6, -6])
})

/* ------------------------------- buzzing in ------------------------------- */

// Type your name first, to be ready to hit the buzzer when the price is right. If typing were
// buzzing in then that's how you'd buy something by accident.
test('typing your name does not stop the clock but then the buzzer does, instantly', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  await page.field('hero').click()
  await page.keyboard.type('bee')
  await page.later(60)
  expect('type a name and wait a minute; price?', await page.price(), '$89.00')
  expect('is the name still there?', await page.value('hero'), 'bee')
  await page.locator('#buzz').click()
  await page.later(60)
  expect('hit the buzzer and wait another minute; price?', await page.price(), '$89.00')
  expect('who won when?', [await page.param('hero'), await page.param('twon')], ['bee', zstamp(NOON + 60)])
})

// Otherwise you could send people a link that says "winner: bee" and think that you've won
test('nobody else can tell that you typed your name until you buzz in', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const link = await page.link()
  await page.field('hero').fill('bee')
  expect('type a name; is the link still the same?', await page.link(), link)
  await page.locator('#buzz').click()
  expect('buzz in; who won, according to the link?', await page.param('hero'), 'bee')
})

test('if you buzz in without a name then the browser says so and the clock keeps going', async t => {
  for (const name of ['', ' ']) {
    const page = await open(t, engine, { params: live, time: NOON })
    await page.evaluate(() => addEventListener('invalid', e => { window.invalid = e.target.id }, true))
    await win(page, name)
    expect(`type "${name}" and hit the buzzer; what's missing, according to the browser?`,
      await page.evaluate(() => window.invalid), 'hero')
    expect('what has the focus?', await page.focused(), 'hero')
    await page.later(60)
    expect('price a minute later?', await page.price(), '$89.00')
    expect('has anyone won?', await page.param('twon'), null)
  }
})

test('hitting the buzzer again does nothing', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  await win(page)
  const link = await page.link()
  await page.later(2)
  await page.locator('#buzz').click({ force: true }) // Playwright doesn't want to because it's gray
  await page.keyboard.type('!')
  expect('hit it, hit it again 2 seconds later, and type something; is the link still the same?',
    await page.link(), link)
})

// If the page scrolls then there's something else where the buzzer was, like the undo button
test('hitting the buzzer a few times in a row is as good as hitting it once', async t => {
  for (const [device, [width, height]] of [...Object.entries(WINDOWS), ['narrow window', [640, 700]]]) {
    for (const spot of [0.5, 0.9]) { // how far across the buzzer
      const page = await open(t, engine, { params: live, time: NOON, width, height, reducedMotion: 'reduce' })
      await page.field('hero').fill('bee')
      await page.locator('#buzz').scrollIntoViewIfNeeded()
      const buzz = await page.locator('#buzz').boundingBox()
      for (let i = 0; i < 4; i++) {
        await page.later(0.9)
        await page.mouse.click(buzz.x + spot * buzz.width, buzz.y + buzz.height / 2)
      }
      expect(`type a name and hit it 4 times, 0.9 seconds apart, on a ${device}; who won when?`,
        [await page.param('hero'), await page.param('twon')], ['bee', zstamp(NOON)])
      await page.context().close()
    }
  }
})

// A button that's pressed moves down, and shouldn't move out from under your finger
test('if it looks like you pressed a button then you did, no matter how close to its edge', async t => {
  for (const [params, selector] of [[live, '#new'], [live, '#buzz'], [live, '#copy'], [live, '.picker'], [won, '#undo']]) {
    const page = await open(t, engine, { params, time: NOON })
    const button = page.locator(selector).first()
    await button.evaluate(el => addEventListener('click', e => {
      window.clicked = el.contains(e.target)
      e.preventDefault()
      e.stopPropagation()
    }, true))
    const { x, y, width, height } = await button.boundingBox()
    const presses = []
    for (const [edge, where] of [['top', y], ['bottom', y + height]]) for (let d = -9.5; d < 10; d++) {
      await page.mouse.move(x + width/2, where + d)
      await page.evaluate(() => { window.clicked = false })
      await page.mouse.down()
      const pressed = await button.evaluate(el => [el.getBoundingClientRect(), el.matches(':active')][1])
      await page.mouse.up()
      presses.push({ edge, d, pressed, clicked: await page.evaluate(() => window.clicked) })
    }
    expect(`press ${selector} near its edges; where does it go down for nothing, or the other way around?`,
      presses.filter(({ pressed, clicked }) => pressed !== clicked), [])
    const counts = presses.filter(({ edge, clicked }) => edge === 'top' && clicked).map(({ d }) => d)
    expectThat(`press ${selector} near its top; how many pixels below that do presses count?`,
      counts[0] <= 0.5, '0.5 or less, and so on', counts)
    await page.context().close()
  }
})

test('there is no buzzing in before the start', async t => {
  const page = await open(t, engine, { params: live, time: NOON - 602 })
  expect('is the buzzer grayed out 2 seconds before the start?', await page.locator('#buzz').isDisabled(), true)
  await page.later(2)
  expect('is it at the start?', await page.locator('#buzz').isDisabled(), false)
})

// Whoever opens that link would see that it's been won, plus an invitation to fill in their name
test('there is no sending a win without a name', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const grayed = () => page.locator('#copy, #send').evaluateAll(els => els.map(el => el.disabled))
  expect('are the copy and send buttons grayed out before anyone wins?', await grayed(), [false, false])
  await win(page)
  expect('buzz in; are they?', await grayed(), [false, false])
  for (const name of ['', ' ']) {
    await page.field('hero').fill(name)
    expect(`change the name to "${name}"; are they?`, await grayed(), [true, true])
  }
  await page.locator('#undo').click()
  expect('undo the win; are they?', await grayed(), [false, false])
})

// If you hit the buzzer, get told that there's no name, and type one, then it's easy to think that
// that was it. Next you'd send people the same link that you got and wait for your pie forever.
test('there is no sending a name without a win, but whoever sets it up can type whatever they like', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const grayed = (which = page) => which.locator('#copy, #send').evaluateAll(els => els.map(el => el.disabled))
  await page.field('hero').fill('bee')
  expect('type a name; are the copy and send buttons grayed out?', await grayed(), [true, true])
  await page.field('hero').fill('')
  expect('clear that; are they?', await grayed(), [false, false])
  await page.field('hero').fill('bee')
  await page.field('vini').fill('$200')
  expect('type a name and change the start value; are they?', await grayed(), [false, false])
  await page.locator('#copy').click()
  expect('copy the link; can you still send it too?', await grayed(), [false, false])
  const fresh = await open(t, engine, { time: NOON })
  await fresh.field('hero').fill('bee')
  expect('type a name into a brand new one, whose link nobody has yet; are they?', await grayed(fresh), [false, false])
  const sold = await open(t, engine, { params: won, time: NOON })
  await sold.locator('#undo').click()
  await sold.locator('#copy').click()
  expect('undo a win that someone sent you and copy the link; can you still send it too?', await grayed(sold), [false, false])
})

test('if you try to send that anyway then you get to what is missing', async t => {
  const [width, height] = WINDOWS['phone']
  for (const button of ['#copy', '#send']) {
    const page = await open(t, engine, { params: live, time: NOON, width, height, reducedMotion: 'reduce' })
    await page.evaluate(() => addEventListener('invalid', e => { window.invalid = e.target.id }, true))
    const hit = async () => {
      await page.locator(button).scrollIntoViewIfNeeded()
      await page.mouse.click(...await middle(page.locator(button)))
    }
    await page.field('hero').click()
    await page.keyboard.type('bee')
    await hit()
    expect(`type a name and hit ${button} without buzzing in; what has the focus?`, await page.focused(), 'buzz')
    const outline = await page.locator('#buzz').evaluate(el => getComputedStyle(el).outlineStyle)
    expect('can you see that?', outline, 'solid')
    await page.locator('#buzz').click()
    await page.later(2)
    await page.field('hero').fill('')
    expect('buzz in and clear the name; is the browser fine with that so far?',
      await page.evaluate(() => window.invalid ?? 'yes'), 'yes')
    await hit()
    expect(`hit ${button}; what's missing, according to the browser?`, await page.evaluate(() => window.invalid), 'hero')
    expect('what has the focus?', await page.focused(), 'hero')
    expect('is the link in the clipboard or on its way to anyone?',
      await page.evaluate(() => window.pasteboard ?? window.sent ?? 'no'), 'no')
    await page.context().close()
  }
})

// The clock stops when you win but that's not the end of it: nobody else knows yet
test('what swings back and forth is what to do next', async t => {
  const swinging = async page => {
    const angles = () => page.locator('#buzz, #copy').evaluateAll(els =>
      els.map(el => [el.id, el.getAnimations().length, getComputedStyle(el).rotate]))
    await page.waitForTimeout(500) // real time
    const before = await angles()
    await page.later(1)
    await page.waitForTimeout(500)
    const after = await angles()
    return after.filter(([, animations, angle], i) => animations > 0 || angle !== before[i][2]).map(([id]) => id)
  }
  const page = await open(t, engine, { params: live, time: NOON })
  expect('which buttons swing when you get there?', await swinging(page), [])
  await page.field('vini').fill('$200')
  expect('change the start value; which ones now?', await swinging(page), [])
  await page.field('hero').fill('bee')
  expect('type a name; which ones now?', await swinging(page), ['buzz'])
  await page.locator('#buzz').click()
  expect('buzz in; which ones now?', await swinging(page), ['copy'])
  await page.locator('#copy').click()
  expect('copy the link; which ones now?', await swinging(page), [])
  const late = await open(t, engine, { params: live, time: LATE })
  await late.field('hero').fill('bee')
  expect('type a name after the end; which ones swing?', await swinging(late), ['buzz'])
})

// Otherwise some versions of Firefox go back to where you started in their calendar
test('the page leaves its fields alone unless there is something new to put in them', async t => {
  for (const [params, ticking] of [[live, ['twon']], [won, []]]) {
    const page = await open(t, engine, { params, time: NOON + 60 })
    await page.evaluate(() => {
      window.changed = new Set()
      for (const key of ['value', 'valueAsNumber']) {
        const { get, set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, key)
        Object.defineProperty(HTMLInputElement.prototype, key, { get, set(x) {
          window.changed.add(this.id || `calendar for ${this.dataset.for}`)
          set.call(this, x)
        } })
      }
    })
    await page.later(3)
    expect(`${params}; what does it put something in within 3 seconds?`,
      await page.evaluate(() => [...window.changed]), ticking)
  }
})

test('clearing the name does not undo the win', async t => {
  const page = await open(t, engine, { params: won, time: NOON + 600 })
  await page.field('hero').fill('')
  await page.later(60)
  expect('clear the name of a clauction won at $90 and wait; price?', await page.price(), '$90.00')
})

test('an accidental win can be undone', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const undo = page.locator('#undo')
  expect('is undo grayed out before anyone wins?', await undo.isDisabled(), true)
  const before = await page.link()
  await win(page)
  await page.later(60)
  expect('price a minute after buzzing in', await page.price(), '$90.00')
  await undo.click()
  expect('price after undoing that', await page.price(), '$89.00')
  expect('is the link the same as before?', await page.link(), before)
  expect('is the name still there, so you can have another go?', await page.value('hero'), 'bee')
  expect('does the price have the focus?',
    await page.evaluate(() => document.activeElement.matches('.board')), true)
  await page.later(60)
  expect('price a minute after that', await page.price(), '$88.00')
  for (const id of ['buzz', 'copy', 'undo']) await page.locator('#' + id).click()
  expect('buzz in again, copy the link, and undo that; what has the focus? (next up is sending the new link)',
    await page.focused(), 'copy')
})

// Otherwise the exact time of the win would be lost for good
test('the back button undoes the undo', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  await win(page)
  const link = await page.link()
  await page.later(60)
  await page.locator('#undo').click()
  expect('win and undo that a minute later; price?', await page.price(), '$89.00')
  await page.link() // it takes a moment
  await page.goBack()
  await page.waitForFunction(() => document.querySelector('#undo').disabled === false)
  expect('go back; price?', await page.price(), '$90.00')
  expect('is the link the same as before?', await page.link(), link)
})

test('a complaint about when it was won does not get in the way of typing a name', async t => {
  const page = await open(t, engine, { params: won, time: NOON })
  await page.field('hero').fill('')
  await page.field('twon').fill('2021-12-30 11:00') // that's before the start
  await page.field('hero').focus()
  await page.keyboard.type('ann')
  expect('clear the name, amend "won at" to before the start, and type ann; name?', await page.value('hero'), 'ann')
  expectThat('any complaints?', (await page.oops()) !== '', 'yes', await page.oops())
})

test('undoing a win leaves the page where it is', async t => {
  for (const device of ['tiny phone', 'phone', 'phone on its side']) {
    const [width, height] = WINDOWS[device]
    const page = await open(t, engine, { params: won, time: NOON + 600, width, height, reducedMotion: 'reduce' })
    await page.locator('#undo').evaluate(el => el.scrollIntoView({ block: 'end' }))
    const before = await page.evaluate(() => scrollY)
    await page.locator('#undo').evaluate(el => el.click()) // Playwright's own click likes to scroll
    expect(`scroll down to the undo button on a ${device} and tap it; scroll position?`,
      await page.evaluate(() => scrollY), before)
    const oops = await open(t, engine, { params: live, time: NOON, width, height, reducedMotion: 'reduce' })
    await oops.field('hero').evaluate(el => { el.value = 'bee' })
    for (const id of ['buzz', 'undo']) await oops.locator('#' + id).evaluate(el => el.click())
    await oops.later(3)
    expect('buzz in and undo that right away; where does it scroll to?', await oops.evaluate(() => scrollY), 0)
  }
})

test('hitting Enter twice, or for too long, does not undo the undo', async t => {
  const page = await open(t, engine, { params: won, time: NOON + 600 })
  await page.locator('#undo').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  expect('undo a win and hit Enter again; who won when?',
    [await page.param('hero'), await page.param('twon')], ['', null])
})

// Otherwise all it takes is one stray tap to change what the winner owes
test('once it is won the terms are set in stone, unless you undo the win', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const locked = () => page.locator('#terms input, #curve input').evaluateAll(els =>
    els.map(el => el.disabled))
  const dashed = (which = page) => which.locator('#terms input[name], .picker, #concavity').evaluateAll(els =>
    els.map(el => getComputedStyle(el).borderStyle === 'dashed'))
  const all = Array(8).fill(true)  // 5 fields, 2 pickers, and a slider
  const most = Array(7).fill(true) // the slider doesn't have an outline
  expect('are they locked before anyone wins?', await locked(), all.map(x => !x))
  expect('do they look like it?',               await dashed(), most.map(x => !x))
  await win(page)
  expect('buzz in; are they locked?', await locked(), all)
  expect('do they look like it?',     await dashed(), most)
  await page.locator('#undo').click()
  expect('undo that; are they locked?', await locked(), all.map(x => !x))
  expect('do they look like it?',       await dashed(), most.map(x => !x))
  const typo = await open(t, engine, { params: won.replace('17:00Z', '17:0Z'), time: NOON })
  expect('open a link with a typo in "won at"; do they look locked?', await dashed(typo), most)
})

test('"won at" can be amended once there is a winner', async t => {
  const page = await open(t, engine, { params: won, time: NOON + 600 })
  await page.field('twon').fill('2021-12-30 12:01')
  await page.later(1)
  expect('won a minute later than they said', await page.price(), '$89.00')
  await page.field('twon').fill('')
  expectThat('clear it', (await page.oops()) !== '', 'a complaint', await page.oops())
  await page.field('twon').fill('2021-12-30 12:02')
  expect('fill it in again', await page.price(), '$88.00')
})

test('there is a stamp on the clock when it is won and when it ends without that', async t => {
  const stamps = async (params, time) => {
    const page = await open(t, engine, { params, time })
    return page.locator('.stamp').evaluateAll(els =>
      els.filter(el => getComputedStyle(el).visibility === 'visible').map(el => el.className))
  }
  expect('which stamps are there before the start?', await stamps(live, EARLY), [])
  expect('during?',                      await stamps(live, NOON), [])
  expect('after the end?',               await stamps(live, LATE), ['stamp unsold'])
  expect('after a win?',                 await stamps(won, NOON + 60), ['stamp sold'])
  expect('after a win at the very end?', await stamps(wonAt(1), NOON), ['stamp sold'])
  expect('and if it makes no sense?',    await stamps(won.replace('$0', '€0'), NOON), [])
})

test('the slice of pie on the clock goes from where the hand is to where it ends up', async t => {
  for (const s of [0, 0.3, 0.8, 1]) { // fraction of the way through
    const page = await open(t, engine, { params: wonAt(s), reducedMotion: 'reduce' })
    const slice = await page.locator('.left').evaluate(el => {
      const turned = parseFloat(getComputedStyle(el).rotate)
      return Array.from({ length: 360 }, (_, i) => i + 0.5).filter(angle => { // from the top
        const rad = (angle - 90 - turned) * Math.PI/180
        return el.isPointInStroke(new DOMPoint(80 * Math.cos(rad), 80 * Math.sin(rad)))
      })
    })
    expect(`${100*s}% of the way through; at which angles is there pie?`, slice,
      Array.from({ length: 360 }, (_, i) => i + 0.5).filter(angle => 15 + 330*s < angle && angle < 345))
  }
})

test('the hand points at the winning price and the stamp does not cover it', async t => {
  for (const s of [0, 0.05, 0.2, 0.3, 0.5, 0.7, 0.8, 0.95, 1]) { // fraction of the way through
    for (const params of [wonAt(s), ...s === 1 ? [wonAt(1).replace('bee&twon=100', '')] : []]) {
      const page = await open(t, engine, { params, reducedMotion: 'reduce' })
      // The hand starts and ends at 15 degrees from the top. Is the stamp on top of its tip?
      const [angle, covered] = await page.locator('#dial').evaluate(dial => {
        const { x, y, width: w } = dial.getBoundingClientRect()
        const angle = parseFloat(getComputedStyle(dial.querySelector('.hand')).rotate)
        const rad = angle * Math.PI/180
        const tip = [x + w/2 + w/4*Math.sin(rad), y + w/2 - w/4*Math.cos(rad)]
        return [angle, document.elementsFromPoint(...tip).some(el => el.matches('.stamp'))]
      })
      expectClose(`${params}; which way does the hand point, in degrees?`, angle, 15 + 330*s, 0.001)
      expect(`${params}; is the tip of the hand covered?`, covered, false)
      await page.context().close()
    }
  }
})

test('the price board does not cover the stamp, not even if that takes up two lines', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    for (const [stamp, params] of [['sold', wonAt(0.1)], ['unsold', wonAt(1).replace('bee&twon=100', '')]]) {
      const page = await open(t, engine, { params, width, height, reducedMotion: 'reduce' })
      const [bottom, top] = await page.evaluate(stamp => [document.querySelector(`.${stamp}`).getBoundingClientRect().bottom,
                                                          document.querySelector('.board').getBoundingClientRect().top], stamp)
      expectThat(`${params} on a ${device}; how far down does the stamp go?`, bottom <= top + 1,
        `not past ${top}, where the price board starts`, bottom)
      await page.context().close()
    }
  }
})

test('a link to a won clauction shows the same thing forever and everywhere', async t => {
  const here = await open(t, engine, { params: live, time: NOON })
  await win(here, 'Zoë & co')
  const there = await open(t, engine, { params: new URL(await here.link()).search,
                                     time: NOON + 1e7, tz: 'Europe/Amsterdam' })
  expect('win, and open the link much later in Amsterdam; price?', await there.price(), await here.price())
  expect('winner?', await there.value('hero'), 'Zoë & co')
  expect('won at?', await there.value('twon'), '2021-12-30 18:00:00')
})

test('after buzzing in you can see what to do next', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    const page = await open(t, engine, { params: live, time: NOON, width, height, reducedMotion: 'reduce' })
    await win(page)
    await page.later(1)
    for (const what of ['#hero', '#undo', '#why', '#copy', '#send']) {
      const { top, bottom } = await page.locator(what).evaluate(el => el.getBoundingClientRect().toJSON())
      expectThat(`win on a ${device} and wait a second; is ${what} on the screen?`, 0 <= top && bottom <= height, `from 0 to ${height}`, [top, bottom])
    }
    await page.context().close()
  }
})

// A phone's keyboard takes up half the screen. When you tap a field, browsers scroll it into view.
// In some of them the window also gets smaller.
test('while you type your name you can see the buzzer', async t => {
  for (const [device, left] of [['tiny phone', 200], ['tiny phone', 260], ['small phone', 290], ['phone', 330],
                                ['phone on its side', 160], ['small phone on its side', 160]]) {
    const [width, height] = WINDOWS[device]
    const page = await open(t, engine, { params: live, time: NOON, width, height, reducedMotion: 'reduce' })
    await page.setViewportSize({ width, height: left })
    await page.field('hero').evaluate(el => el.scrollIntoView({ block: 'nearest' }))
    for (const what of ['#hero', '#buzz']) {
      const { top, bottom } = await page.locator(what).evaluate(el => el.getBoundingClientRect().toJSON())
      expectThat(`get to the field for your name on a ${device}, with ${left}px left above the keyboard; where's ${what}?`,
        0 <= top && bottom <= left, `from 0 to ${left}`, [top, bottom])
    }
    await page.context().close()
  }
})

// Hitting Enter is what makes a phone's keyboard go away, so that can't be buzzing in. And on a
// phone, not everyone knows how to paste things.
test('Enter gets you from your name to the buzzer to the button for sending or copying the link', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    const page = await open(t, engine, { params: live, time: NOON, width, height, reducedMotion: 'reduce' })
    const send = await page.locator('#send').isVisible()
    await page.field('hero').focus()
    await page.keyboard.type('bee')
    await page.keyboard.press('Enter')
    expect(`type a name and hit Enter on a ${device}; what has the focus?`, await page.focused(), 'buzz')
    await page.later(60)
    expect('price a minute later?', await page.price(), '$89.00')
    await page.keyboard.press('Enter')
    expect('hit Enter again; what has the focus?', await page.focused(), send ? 'send' : 'copy')
    await page.later(60)
    expect('price a minute later?', await page.price(), '$89.00')
    for (const what of ['#why', '#copy', '#send']) {
      const { top, bottom } = await page.locator(what).evaluate(el => el.getBoundingClientRect().toJSON())
      expectThat(`...and is ${what} in view?`, 0 <= top && bottom <= height, `from 0 to ${height}`, [top, bottom])
    }
    await page.context().close()
  }
  const [width, height] = WINDOWS['phone']
  const page = await open(t, engine, { params: live, time: NOON, width, height })
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }))
  await win(page)
  expect("and if that phone's browser can't send things?", await page.focused(), 'copy')
})

test('holding down Enter after typing your name does not buzz you in', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  await page.field('hero').focus()
  await page.keyboard.type('bee')
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter') // that's what it does till you let go
  await page.keyboard.up('Enter')
  await page.later(60)
  expect('type a name and hold down Enter; price a minute later?', await page.price(), '$89.00')
  expect('what has the focus?', await page.focused(), 'buzz')
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await page.later(60)
  expect('hold it down again; price a minute later?', await page.price(), '$89.00')
  expect('what has been copied or sent?', await page.evaluate(() => [window.pasteboard, window.sent]), [undefined, undefined])
})

// A phone's keyboard is there for as long as the field has the focus
test('before the start, hitting Enter after your name also makes the keyboard go away', async t => {
  const page = await open(t, engine, { params: live, time: EARLY })
  await page.field('hero').focus()
  await page.keyboard.type('bee')
  await page.keyboard.press('Enter')
  expect('type a name before the start and hit Enter; does it still have the focus?',
    await page.focused() === 'hero', false)
  expect('is the name still there?', await page.value('hero'), 'bee')
})

// Waiting for the right price can take hours, and phones close pages that nobody's looking at. When
// you come back, browsers fill in what you had typed.
test('if you type your name, leave, and come back then it is still there', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const link = await page.link()
  await page.field('hero').click()
  await page.keyboard.type('bee')
  await page.later(1)
  await page.locator('#new').click()
  await page.waitForURL(url => url.search === '')
  await page.goBack()
  await page.waitForFunction(() => document.querySelector('#hero').value !== '', null, { timeout: 5000 }).catch(() => {})
  expect('type a name, start a new clauction, and go back; is the link the same as before?', await page.link(), link)
  expect('name?', await page.value('hero'), 'bee')
})

test('if you hit Enter without typing your name then the browser says so', async t => {
  for (const [keys, accepted] of [['', false], [' ', false], [' bee', true]]) {
    const page = await open(t, engine, { params: live, time: NOON })
    await page.evaluate(() => {
      window.accepted = false
      addEventListener('submit', () => { window.accepted = true })
    })
    await page.field('hero').focus()
    await page.keyboard.type(keys)
    await page.keyboard.press('Enter')
    expect(`type "${keys}" for a name and hit Enter; is the browser fine with that?`,
      await page.evaluate(() => window.accepted), accepted)
    expect('what has the focus?', await page.focused(), accepted ? 'buzz' : 'hero')
  }
})

/* ----------------------------- setting it up ------------------------------ */

test('the address bar always has the whole clauction in it', async t => {
  const page = await open(t, engine, { time: NOON })
  await page.field('tini').fill('2021-12-30 11:50')
  await page.field('tfin').fill('2021-12-30 13:30')
  await page.field('vini').fill('80 yootles')
  await page.field('vfin').fill('20 yootles')
  await page.field('concavity').fill('0')
  const again = await open(t, engine, { params: new URL(await page.link()).search, time: NOON })
  expect('price after filling in the form', await page.price(), '74.00 yootles')
  expect('price at the resulting link', await again.price(), '74.00 yootles')
  for (const name of ['tini', 'tfin', 'vini', 'vfin', 'concavity']) {
    expect(`${name} at the resulting link`, await again.value(name), await page.value(name))
  }
})

test('a link is a full specification even if nothing was edited', async t => {
  const page = await open(t, engine, { time: NOON })
  const again = await open(t, engine, { params: new URL(await page.link()).search, time: NOON + 600 })
  await page.later(600)
  expect('open the link 10 minutes later', await again.price(), await page.price())
})

test('everyone sees the same price in every time zone', async t => {
  const [ny, ams] = await Promise.all(['America/New_York', 'Europe/Amsterdam'].map(
    tz => open(t, engine, { params: live, time: NOON, tz })))
  expect('price in Amsterdam vs New York', await ams.price(), await ny.price())
  expect('start time in New York',  await ny.value('tini'),  '2021-12-30 11:50')
  expect('start time in Amsterdam', await ams.value('tini'), '2021-12-30 17:50')
  const label = page => page.locator('label[for=tini]').innerText()
  expectThat('which time zone is that?', (await label(ny)).includes('America/New_York'),
    'something with America/New_York in it', await label(ny))
  expectThat('which time zone is that?', (await label(ams)).includes('Europe/Amsterdam'),
    'something with Europe/Amsterdam in it', await label(ams))
})

test('the date/time picker starts from what is in the field and fills it in', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const picker = page.locator('input[type=datetime-local][data-for=tfin]')
  expect('end time 13:30; where does the picker start?', await picker.inputValue(), '2021-12-30T13:30')
  await picker.fill('2021-12-30T12:10')
  expect('pick 12:10pm for the end time', await page.value('tfin'), '2021-12-30 12:10')
  expect('price after that', await page.price(), '$50.00')
  await page.field('tini').fill(`${NOON}`)
  await page.field('tfin').fill(`${NOON + 1200}`)
  expect('end time as a unixtime; where does the picker start?', await picker.inputValue(), '2021-12-30T12:20')
})

// In Firefox only a small part of the browser's own picker, which is on top of the icon, is a
// button. The rest is invisible digits.
test('clicking anywhere on the calendar icon opens the picker', async t => {
  for (const [across, down] of [[0.25, 0.5], [0.5, 0.5], [0.75, 0.5], [0.5, 0.03], [0.5, 0.97]]) {
    const page = await open(t, engine, { params: live, time: NOON })
    const icon = page.locator('.picker').first()
    const { width, height } = await icon.boundingBox()
    await icon.click({ position: { x: across * width, y: down * height }, delay: 50 })
    const opened = page.waitForFunction(() => document.querySelector('.picker input').matches(':open'))
    expect(`click ${100*across}% of the way across and ${100*down}% of the way down; does it open?`,
      await opened.then(() => true, () => false), true)
    await page.context().close()
  }
})

test('raw numbers work, so this subsumes hyperlerp', async t => {
  const page = await open(t, engine, { params:
    '?tini=0&tfin=10&vini=1&vfin=100&concavity=0&hero=x&twon=5' })
  expect('halfway from 1 to 100', await page.price(), '50.50')
  expect('start time shows as the raw number', await page.value('tini'), '0')
  await page.field('twon').fill('2.5')
  expect('a quarter of the way', await page.price(), '25.75')
  await page.locator('#undo').click()
  await page.field('concavity').fill('-1')
  await win(page)
  await page.field('twon').fill('2.5')
  expect('exponentially', await page.price(), '3.16')
  await page.locator('#undo').click()
  await page.field('tfin').fill('9999999999999999') // more seconds than JavaScript has dates for
  expect('any complaints about a really big number?', await page.oops(), '')
})

test('it is clear how long a clauction lasts', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const label = () => page.locator('label[for=tfin]').innerText()
  expectThat('11:50 to 13:30', (await label()).includes(thin('1h 40m 0s')), 'something with 1h 40m 0s in it', await label())
  await page.field('tfin').fill('2022-12-30 13:30')
  expectThat('oops, wrong year', (await label()).includes(thin('365d 1h 40m 0s')),
    'something with 365d 1h 40m 0s in it', await label())
})

// Like if you type 08:00 to 09:30 when you mean 8pm to 9:30pm. On a phone you don't see the
// clock when you do that.
test('it is clear that the end time has already passed', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const label = () => page.locator('label[for=tfin]').innerText()
  const before = await label()
  await page.field('tini').fill('2021-12-30 08:00')
  await page.field('tfin').fill('2021-12-30 09:40')
  expectThat('move it to this morning; what does it say next to the end time?',
    await label() !== before, `something other than "${before}"`, await label())
  const sold = await open(t, engine, { params: won, time: LATE })
  expect('what if it was won in time?', await sold.locator('label[for=tfin]').innerText(), before)
})

// When Firefox restores a tab, it puts back whatever was in the fields as if you typed that, unless
// they say not to. For the slider that may not be what's in the URL, only the closest it can get.
test('the browser never fills in anything but your name', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  expect('which fields can it fill in?',
    await page.locator('input:not([autocomplete=off])').evaluateAll(els => els.map(el => el.id)), ['hero'])
})

test('editing in the middle of a field does not make the cursor jump', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  await page.field('tini').focus()
  await page.keyboard.press('End')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Backspace')  // 11:50 -> 1:50
  await page.keyboard.type('0')           // 1:50  -> 01:50
  await page.later(2)
  await page.keyboard.press('Backspace')
  await page.keyboard.type('1')
  expect('change 11:50 to 01:50 and back', await page.value('tini'), '2021-12-30 11:50')
})

test('the copy button copies the link', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  await page.locator('#copy').click()
  expect('click it; what is in the clipboard?', await page.evaluate(() => window.pasteboard), await page.link())
  expect('does it want your name?', await page.focused() === 'hero', false)
})

// Not everyone knows how to paste things on a phone
test('on a phone you can send the link with the same menu that you send everything else with', async t => {
  const [width, height] = WINDOWS['phone']
  const page = await open(t, engine, { params: live, time: NOON, width, height })
  const color = () => page.locator('#send').evaluate(el => getComputedStyle(el).backgroundColor)
  const plain = await color()
  await win(page)
  expect('win; is the button lit up?', await color() !== plain, true)
  await page.locator('#send').click()
  expect('hit it; what goes in the menu?', await page.evaluate(() => window.sent), { url: await page.link() })
  expect('is it still lit up?', await color() !== plain, false)
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }))
  await page.later(1)
  expect('is it grayed out in a browser without such a menu?', await page.locator('#send').isDisabled(), true)
})

test('if you close that menu without sending the link then nobody has it yet', async t => {
  const [width, height] = WINDOWS['phone']
  const page = await open(t, engine, { params: live, time: NOON, width, height })
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: async () => { throw new Error('closed') } }))
  await win(page)
  const color = () => page.locator('#send').evaluate(el => getComputedStyle(el).backgroundColor)
  const lit = await color()
  const crash = page.waitForEvent('pageerror')
  await page.locator('#send').click()
  await crash
  await page.later(1)
  expect('win, hit the button, and close the menu; is it still lit up?', await color() === lit, true)
  page.gripes.length = 0 // that crash
})

test('the copy button only claims to have copied the link as long as that is true', async t => {
  const page = await open(t, engine, { params: won, time: NOON })
  const label = () => page.locator('#copy').innerText()
  const before = await label()
  await page.locator('#copy').click()
  const after = await label()
  expectThat('click it', after !== before, `something other than "${before}"`, after)
  await page.later(60)
  expect('wait a minute', await label(), after)
  await page.field('hero').pressSequentially('!')
  expect('change the winner so the link is different', await label(), before)
})

// Phones like to reload pages, like when you come back after a phone call
test('you can always tell whether you gave people the link, and how', async t => {
  const [width, height] = WINDOWS['phone']
  for (const [one, other] of [['#copy', '#send'], ['#send', '#copy']]) {
    const page = await open(t, engine, { params: live, time: NOON, width, height })
    const says = () => page.evaluate(() => ({ '#copy': document.querySelector('#copy').innerText,
                                              '#send': document.querySelector('#send').innerText }))
    const before = await says()
    const changed = async () => {
      const after = await says()
      return ['#copy', '#send'].filter(button => after[button] !== before[button])
    }
    await win(page)
    expect('win; which buttons say something else than before?', await changed(), [])
    await page.locator(one).click()
    expect(`hit ${one}`, await changed(), [one])
    await page.link() // it takes a moment for the URL to be up to date
    await page.reload()
    expect('reload the page', await changed(), [one])
    await page.locator(other).click()
    expect(`hit ${other} too`, await changed(), ['#copy', '#send'])
    await page.link()
    await page.reload()
    expect('reload the page again', await changed(), ['#copy', '#send'])
    await page.locator('#undo').click()
    expect('undo the win', await changed(), [])
    await page.context().close()
  }
})

// Like if you buzz in, or if you bend the curve by accident and wonder why the price is different
test('the copy button lights up when it has news for whoever sent you the link', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const color = (which = page) => which.locator('#copy').evaluate(el => getComputedStyle(el).backgroundColor)
  const plain = await color()
  await page.later(60)
  expect('open a link and wait a minute; is it lit up?', await color() !== plain, false)
  await page.field('vini').fill('$80')
  expect('change the start value', await color() !== plain, true)
  await page.locator('#copy').click()
  expect('copy the link', await color() !== plain, false)
  await win(page)
  expect('buzz in', await color() !== plain, true)
  await page.field('twon').fill('')
  expect('and if it makes no sense?', await color(), 'rgba(0, 0, 0, 0)')
  const sold = await open(t, engine, { params: won, time: NOON + 60 })
  expect('open a link to one that has been won', await color(sold) !== plain, false)
  const regret = await open(t, engine, { params: live, time: NOON })
  await win(regret)
  await regret.locator('#copy').click()
  await regret.locator('#undo').click()
  expect('win, copy the link, and then undo the win', await color(regret) !== plain, true)
  await regret.link() // it takes a moment for the URL to be up to date
  await regret.reload()
  expect('reload the page; is it still lit up?', await color(regret) !== plain, true)
  const second = await open(t, engine, { params: live, time: NOON })
  await second.field('vini').fill('$80')
  await second.link()
  await second.locator('#copy').click()
  await second.goBack()
  await second.waitForFunction(() => document.querySelector('#vini').value === '$100')
  expect('change the start value, copy the link, and go back; is it lit up?', await color(second) !== plain, true)
})

test('reloading gets you back to where you were on the page, without gliding there', async t => {
  const [width, height] = WINDOWS['phone']
  const page = await open(t, engine, { params: live, time: NOON, width, height })
  await page.addInitScript(() => { // from the next page on
    window.stops = new Set()
    addEventListener('scroll', () => window.stops.add(scrollY))
  })
  for (const y of [200, 400, 200, 400]) {
    await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y)
    await page.waitForTimeout(300) // real time
    await page.reload()
    await page.waitForTimeout(1000)
    const stops = await page.evaluate(() => [...window.stops])
    expectThat(`scroll down ${y}px on a phone and reload; where does it stop on its way back there?`,
      stops.length <= 3, 'at most 3 places', stops)
    expect('and where does it end up?', await page.evaluate(() => scrollY), y)
  }
})

const fresh = page => page.waitForFunction(() =>
  !document.body.matches('.won') && document.querySelector('#tini').value !== '')

test('the button next to the title gets you a brand new clauction', async t => {
  const page = await open(t, engine, { params: won, time: NOON })
  await page.locator('#new').click()
  await fresh(page)
  expect('click it; start time?', await page.value('tini'), '2021-12-30 12:00')
  expect('winner?', await page.param('hero'), '')
})

// If you're looking at a brand new one already then nothing else changes
test('the button next to the title also draws your eye to where you set it up', async t => {
  const page = await open(t, engine, { time: NOON })
  await page.addInitScript(() => { // from the next page on
    window.flashed = []
    document.addEventListener('animationstart', e => window.flashed.push(e.target.name))
  })
  await page.locator('#new').click()
  const flash = page.waitForFunction(() =>
    ['tini', 'tfin', 'vini', 'vfin'].every(name => window.flashed?.includes(name)), null, { timeout: 20000 })
  expect('click it; do the start and end times and values flash?', await flash.then(() => true, () => false), true)
})

test('starting a new clauction on a phone gets you to where you set it up', async t => {
  const [width, height] = WINDOWS['phone']
  const page = await open(t, engine, { params: won, time: NOON, width, height })
  await page.locator('#new').click()
  await fresh(page)
  const spots = () => page.locator('#copy, #terms input[name]').evaluateAll(els =>
    els.map(el => el.getBoundingClientRect()).flatMap(({ top, bottom }) => [top, bottom]))
  const inView = ys => 0 <= Math.min(...ys) && Math.max(...ys) <= height
  for (let i = 0; i < 50 && !inView(await spots()); i++) await page.waitForTimeout(100) // real time
  expectThat('where are the copy button and the start and end times and values?',
    inView(await spots()), `0 to ${height}`, await spots())
})

// On a phone, the buttons for giving people the link are above what you set up. And if the keyboard
// is there then there isn't much room for anything. (On a tiny phone zoomed to 150% there's none.)
test('while you set things up you can see both what you are doing and how to send the link', async t => {
  const { 'phone zoomed to 150%': _, 'phone on its side': __, 'small phone on its side': ___, ...most } = WINDOWS
  const windows = [...Object.entries(most), ['tiny phone with its keyboard', [320, 220]],
                   ['small phone with its keyboard', [375, 290]], ['phone with its keyboard', [390, 330]]]
  for (const [device, [width, height]] of windows) {
    const page = await open(t, engine, { params: live, time: NOON, width, height, reducedMotion: 'reduce' })
    const ids = ['tini', 'tfin', 'vini', 'vfin', 'concavity', 'bend']
    for (const id of [...ids, ...ids.toReversed()]) {
      await page.locator('#' + id).focus()
      const look = () => page.locator(`#${id}, #copy, .give`).evaluateAll(
        (els, id) => [id, 'copy', ''].map(id => els.find(el => el.id === id).getBoundingClientRect().toJSON()), id)
      const what = ([it, copy, strip]) => ({ // for a field, some browsers only care about the text in it
        'it is on the screen': 0 < it.top + it.bottom && (it.top + it.bottom)/2 < height,
        'it is behind the copy button': it.top < strip.bottom && strip.top < it.bottom &&
                                        it.left < strip.right && strip.left < it.right,
        'the copy button is on the screen': 0 <= copy.top && copy.bottom <= height })
      const good = { 'it is on the screen': true, 'it is behind the copy button': false,
                     'the copy button is on the screen': true }
      for (let i = 0; i < 50 && !isDeepStrictEqual(what(await look()), good); i++) await page.waitForTimeout(100) // real time
      expect(`go to ${id} on a ${device}`, what(await look()), good)
    }
    await page.context().close()
  }
})

// Facebook sticks a tracking parameter on every link that gets clicked there
test('a link still works after a trip through Facebook', async t => {
  for (const [params, price] of [[`${live}&fbclid=IwAR0xyz`, '$89.98'], ['?fbclid=IwAR0xyz', '$99.91'],
                                 [`${live}&fbclid=IwAR0xyz&fbclid=IwAR1abc`, '$89.98']]) {
    const page = await open(t, engine, { params, time: NOON })
    expect(`${params}; any complaints?`, await page.oops(), '')
    expect('price?', await page.price(), price)
    expect('is it still in the URL?', await page.param('fbclid'), null)
  }
})

const steps = page => page.evaluate(() => history.length)

test('after winning, the back button still gets you to wherever you came from', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const before = await steps(page)
  await win(page)
  for (const name of ['ann', 'bee', 'cee']) { await page.field('hero').fill(name); await page.later(1) }
  expect('win and change the name 3 times; how many more steps back?', await steps(page) - before, 0)
  const bent = await open(t, engine, { params: live, time: NOON })
  await bent.later(1)
  await bent.mouse.move(...await handle(bent, 0))
  await bent.mouse.down()
  await bent.mouse.move(...await handle(bent, 0.5), { steps: 3 })
  await bent.mouse.move(...await handle(bent, 0), { steps: 3 })
  await bent.mouse.up()
  const unbent = await steps(bent)
  await bent.field('hero').fill('bee')
  await bent.later(1)
  await bent.locator('#buzz').click()
  await bent.later(1)
  expect('bend the curve, change your mind while you are at it, type your name, and win; more steps back?',
    await steps(bent) - unbent, 0)
})

// It's the obvious thing to try if you've bent the curve by accident
test('the back button gets you back to how it was before you changed the terms', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const link = await page.link()
  const before = await steps(page)
  for (const s of ['$80', '$70', '$60']) { await page.field('vini').fill(s); await page.later(1) }
  await page.field('vfin').fill('$5')
  await page.later(1)
  expect('make 4 changes; how many more steps back?', await steps(page) - before, 1)
  await page.goBack()
  await page.waitForFunction(() => document.querySelector('#vini').value === '$100')
  expect('go back; is the link the same as before?', await page.link(), link)
  await page.locator('#bend').focus()
  await page.keyboard.press('ArrowLeft')
  expect('bend the curve; concavity?', await page.param('concavity'), '-0.1')
  await page.goBack()
  await page.waitForFunction(() => document.querySelector('#concavity').value === '0')
  expect('go back; is the link the same as before?', await page.link(), link)
})

// On a phone, if your finger happens to start out on the handle then that bends the curve until the
// browser finds out that you're scrolling
test('scrolling with a finger on the slider does not use up the first change of the curve', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const before = await steps(page)
  await page.locator('#bend').evaluate(el => {
    el.dispatchEvent(new PointerEvent('pointerdown'))
    el.value = 0.1
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new PointerEvent('pointercancel'))
  })
  await page.later(1)
  expect('scroll that way; how many more steps back?', await steps(page) - before, 0)
  await page.field('vini').fill('$200')
  await page.later(1)
  await page.field('concavity').fill('1')
  await page.later(1)
  expect('change the start value and bend the curve; how many more steps back?', await steps(page) - before, 2)
})

/* ------------------------------- the curve -------------------------------- */

const label = async page => (await page.locator('#peek').innerText()).split('\n')

test('pointing at the curve tells you what the price is when', async t => {
  const params = live.replace('concavity=0', 'concavity=-0.7')
  const page = await open(t, engine, { params, time: NOON })
  await page.locator('#plot').scrollIntoViewIfNeeded()
  await page.mouse.move(...await middle(page.locator('#plot svg')))
  const [when, price] = await label(page)
  expectThat('point at the middle of a clauction from 11:50 to 13:30',
    ['12:39', '12:40'].some(hhmm => when.includes(hhmm)), 'about 12:40', when)
  const [h, m, s] = when.split(' ')[1].split(':').map(Number)
  await page.later((h-12)*3600 + m*60 + s)
  expect(`wait till ${when}; price?`, await page.price(), price)
  await page.locator('h1').hover()
  await page.later(1)
  expect('point somewhere else; does the label keep up with the clock again?',
    (await label(page))[1], await page.price())
})

test('tapping the curve also tells you that, till you tap somewhere else', async t => {
  const [width, height] = WINDOWS['phone']
  const page = await open(t, engine, { params: live, time: NOON, width, height, touch: true })
  await page.locator('#plot').scrollIntoViewIfNeeded()
  await page.touchscreen.tap(...await middle(page.locator('#plot svg')))
  await page.later(2)
  const [when, price] = await label(page)
  expectThat('tap on the middle of a clauction from 11:50 to 13:30, wait 2 seconds; what does it say?',
    ['12:39', '12:40'].some(hhmm => when.includes(hhmm)), 'about 12:40', when)
  expectClose('and the price?', +price.slice(1), 50, 0.01)
  await page.touchscreen.tap(...await middle(page.locator('label[for=concavity]')))
  await page.later(1)
  expect('tap somewhere else; is it back to the price right now?', (await label(page))[1], await page.price())
})

test('the label under the curve is right below the dot, unless it would stick out', async t => {
  for (const width of [390, 1280]) {
    for (const s of [0, 0.1, 0.35, 0.5, 0.65, 1]) { // fraction of the way through
      const page = await open(t, engine, { width, params: wonAt(s) })
      const spans = async selector => page.locator(selector).evaluateAll(els => els.map(el => {
        const { left, right } = el.getBoundingClientRect()
        return { left, right, middle: (left + right) / 2 }
      }))
      const [[dot], [plot], [label]] =
        await Promise.all(['.peek circle', '#plot', '#peek span'].map(spans))
      const half = label.middle - label.left
      const ideal = Math.max(plot.left + half, Math.min(plot.right - half, dot.middle))
      expectThat(`${width}px wide screen, ${100*s}% of the way through; where is the label?`,
        Math.abs(label.middle - ideal) < 2, `centered on ${ideal}`, label.middle)
      await page.context().close()
    }
  }
})

test('the curve starts at the start value and ends at the end value, and the bike is on it', async t => {
  for (const s of [0, 0.25, 1]) { // fraction of the way through
    const page = await open(t, engine, { params: wonAt(s) })
    const [vini, vfin, bike, dot] = await page.locator('#plot').evaluate(plot =>
      ['.vini', '.vfin', '.here', '.peek circle'].map(selector => {
        const el = plot.querySelector(selector)
        const { a, d, e, f } = el.getScreenCTM()
        return [e + a*(el.cx?.baseVal.value ?? 0), f + d*(el.cy?.baseVal.value ?? 0)]
      }))
    expectThat('which flag is higher up when it goes from $100 to $0?', vini[1] < vfin[1] - 50, 'the first', [vini, vfin])
    for (const [what, spot] of Object.entries({ bike, dot })) for (const i of [0, 1]) {
      const ideal = vini[i] + s * (vfin[i] - vini[i])
      expectThat(`${100*s}% of the way through, in a straight line; ${'xy'[i]} of the ${what}?`,
        Math.abs(spot[i] - ideal) < 1, ideal, spot[i])
    }
  }
})

test('the green goes right up to the curve, even if the start is a long way off', async t => {
  for (const concavity of ['-0.7', '0.9']) {
    const params = live.replace('concavity=0', `concavity=${concavity}`)
    const page = await open(t, engine, { params, time: NOON - 86400 })
    const gaps = await page.locator('#plot').evaluate(plot => {
      const [road, hill, sea] = ['.road', '.hill', '.sea'].map(selector => plot.querySelector(selector))
      const green = (x, y) => hill.isPointInFill(new DOMPoint(x, y))
      return Array.from({ length: 99 }, (_, i) => road.getPointAtLength((i+1)/100 * road.getTotalLength()))
        .filter(({ x, y }) => sea.getPointAtLength(x).y - y > 3) // down there it's too thin to tell
        .filter(({ x, y }) => x > 0 && !(green(x, y + 1) && !green(x, y - 1)))
        .map(({ x, y }) => [Math.round(x), Math.round(y)])
    })
    expect(`concavity ${concavity}, a day before the start; where is it green above the curve or not green below it?`, gaps, [])
  }
})

test('the bike does not cover the end value on its way there', async t => {
  const page = await open(t, engine,
    { params: '?tini=0&tfin=100&vini=$100&vfin=$10.05&concavity=0&hero=bee&twon=80' })
  await page.addStyleTag({ content: '#plot svg * { pointer-events: auto }' })
  expect('what do you hit when you poke at the end value?', await page.locator('text.vfin').evaluate(el => {
    const { left, right, top, bottom } = el.getBoundingClientRect()
    return document.elementFromPoint((left + right) / 2, (top + bottom) / 2).textContent
  }), '10.05')
})

// Otherwise all it takes is one stray tap to end up with a price that nobody else sees
test('clicking next to the handle of the slider does nothing', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  for (const c of [-2, -1, 1, 2]) {
    await page.mouse.click(...await handle(page, c))
    expect(`click where the handle would be at ${c}; concavity?`, await page.value('concavity'), '0')
  }
})

test('the slider is where the concavity is', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  for (const [concavity, spot] of [['-0.7', '-0.7'], ['0.32', '0.3'], ['-1', '-1'], ['-9', '-2'], ['9', '2'], ['1.', '1']]) {
    await page.field('concavity').fill(concavity)
    expect(`concavity ${concavity}; where's the slider?`, await page.locator('#bend').inputValue(), spot)
    expect('is the field still what was typed?', await page.value('concavity'), concavity)
  }
})

test('the marks on the slider are where they should be and what they say is right below', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    const page = await open(t, engine, { params: live, time: NOON, width, height })
    const marks = await page.locator('.scale small').evaluateAll(els => els.map(el => {
      el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      const { left, right, top } = el.getBoundingClientRect()
      const mark = getComputedStyle(el, '::before') // that's as wide as the line is thick
      return { c: +el.style.getPropertyValue('--c'), left, right, top, line: parseFloat(mark.width),
        start: top + parseFloat(mark.top), middle: left + parseFloat(mark.left) + parseFloat(mark.width)/2 }
    }))
    expect(`what are they for on a ${device}?`, marks.map(({ c }) => c), [-1, 0])
    for (const { c, left, right, top, line, start, middle } of marks) {
      const [x, y] = await handle(page, c)
      expectThat(`put the handle at ${c}; how far is what it says there from the middle of the handle?`,
        Math.abs((left + right)/2 - x) < 1 && 8 < top - y && top - y < 24, 'right below it', [(left + right)/2 - x, top - y])
      expectThat('where is the mark?', Math.abs(middle - x) < 1, 'right there', middle - x)
      expectThat('how far does it reach into the line?', y + line/2 - start >= 0.5, 'at least half a pixel', y + line/2 - start)
    }
    expectThat('how much room is there between those?', marks[1].left - marks[0].right >= 4, 'at least 4px',
      marks[1].left - marks[0].right)
    await page.context().close()
  }
})

test('the handle of the slider covers up the mark behind it, also when it is grayed out', async t => {
  const page = await open(t, engine, { params: won, time: NOON, reducedMotion: 'reduce' })
  const [x, y] = await handle(page, 0)
  const clip = { x: x - 4, y: y + 2, width: 8, height: 8 }
  const before = await page.screenshot({ clip })
  await page.addStyleTag({ content: '.scale small { display: none }' })
  expect('open one that was won at concavity 0 and remove the marks; does the handle look the same?',
    before.equals(await page.screenshot({ clip })), true)
})

test('you can also read what the marks on the slider say when that has the focus', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    const page = await open(t, engine, { params: live, time: NOON, width, height })
    await page.field('concavity').focus()
    await page.keyboard.press('Tab')
    expect('Tab from the concavity; where does that get you?', await page.focused(), 'bend')
    const [outline, ...words] = await page.locator('#bend, .scale small').evaluateAll(([bend, ...marks]) => {
      const { outlineOffset, outlineWidth } = getComputedStyle(bend)
      const pen = document.createElement('canvas').getContext('2d')
      return [bend.getBoundingClientRect().bottom + parseFloat(outlineOffset) + parseFloat(outlineWidth),
        ...marks.map(el => { // where its tallest letter starts
          const { font } = getComputedStyle(el), { top, height } = el.getBoundingClientRect()
          pen.font = font
          const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down, actualBoundingBoxAscent: tall } =
            pen.measureText(el.lastChild.textContent)
          return top + (height - up - down)/2 + up - tall
        })]
    })
    expectThat(`how far down does its outline go on a ${device}?`, outline <= Math.min(...words) + 0.5,
      `no further than ${Math.min(...words)}`, outline)
    await page.context().close()
  }
})

test('screen readers also say where the marks on the slider are', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  for (const [c, text] of await page.locator('.scale small').evaluateAll(els =>
    els.map(el => [el.style.getPropertyValue('--c'), el.textContent]))) {
    expectThat(`there is a mark at ${c}; what does it say?`, text.split(' ').includes(c), `something with ${c} in it`, text)
  }
})

// Those are what people are most likely to want
test('the marks on the slider are easy to hit', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    const page = await open(t, engine, { params: live, time: NOON, width, height })
    const pixels = await page.locator('#bend').evaluate(el =>
      (el.clientWidth - el.clientHeight) * el.step / (el.max - el.min))
    expectThat(`how many pixels wide is each concavity on a ${device}?`, pixels >= 3.5, 'at least 3.5', pixels)
    await page.context().close()
  }
})

test('there is nothing impossible on the slider unless one of the prices is zero or less', async t => {
  for (const params of [live.replace('$0', '$1'), live.replace('$100', '$1').replace('$0', '$100')]) {
    const page = await open(t, engine, { params, time: NOON })
    await page.locator('#bend').focus()
    await page.keyboard.press('Home')
    for (let i = 0; i <= 40; i++) {
      expect(`${params}, concavity ${await page.value('concavity')}; any complaints?`, await page.oops(), '')
      await page.keyboard.press('ArrowRight')
    }
    expect('hold down the right arrow key; does it get to the end?',
      await page.locator('#bend').evaluate(el => el.value === el.max), true)
    expect('concavity in the URL vs in the field', await page.param('concavity'),
      await page.value('concavity'))
  }
})

// Exponentials don't get to zero
test('if one of them is, sliding too far is a mistake like any other', async t => {
  for (const params of [live, live.replace('$100', '$0').replace('vfin=$0', 'vfin=$100')]) {
    const page = await open(t, engine, { params, time: NOON })
    await page.locator('#bend').focus()
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowLeft')
    expect(`${params}; slide it to just short of -1; concavity?`, await page.value('concavity'), '-0.9')
    expect('any complaints?', await page.oops(), '')
    await page.keyboard.press('ArrowLeft')
    expectThat('slide it to -1', (await page.oops()) !== '', 'a complaint', await page.oops())
    expect('is concavity flagged?', (await blamed(page)).includes('concavity'), true)
    await page.keyboard.press('ArrowRight')
    expect('slide it back; any complaints?', await page.oops(), '')
  }
})

test('a finger that was on the slider before the page was ready does no harm', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  await page.locator('#bend').dispatchEvent('pointercancel') // without a pointerdown before it
  expect('put your finger on it, let the page load, and scroll; concavity?', await page.value('concavity'), '0')
})

// Browsers don't let a page change its URL more than about 100 times in 10 seconds and a finger
// on a phone moves about that many times in one second
test('sliding the slider back and forth for a long time is fine', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  await page.locator('#bend').evaluate(el => {
    for (let i = 0; i < 500; i++) {
      el.value = Math.sin(i)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect('move it 500 times; any complaints?', await page.oops(), '')
  expect('concavity in the URL vs in the field', await page.param('concavity'),
    await page.value('concavity'))
})

test('on a phone, swiping up or down scrolls, wherever your finger is',
  { skip: engine !== 'chromium' && 'only Chromium has a way to fake a swipe' }, async t => {
  const [width, height] = WINDOWS['phone']
  const page = await open(t, engine, { params: live.replace('concavity=0', 'concavity=-0.7'),
                                    time: NOON, width, height, touch: true })
  const link = await page.link()
  const wayBack = await steps(page)
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const swipe = async (x, y, dx, dy, rest = 0) => {
    await touch('touchStart', { x, y })
    await page.later(rest)
    for (let i = 1; i <= 10; i++) await touch('touchMove', { x: x + dx*i/10, y: y + dy*i/10 })
    await page.waitForTimeout(150) // real time, or else it keeps gliding after you lift your finger
    await touch('touchMove', { x: x + dx, y: y + dy })
    await touch('touchEnd')
  }
  const on = async selector => {
    await page.locator(selector).scrollIntoViewIfNeeded()
    return middle(page.locator(selector))
  }
  for (const [what, spot] of Object.entries({
    'the clock': () => on('#dial'), 'the terms': () => on('#terms .floor'), 'the curve': () => on('#plot'),
    'the middle of the slider': () => handle(page, 0), 'its handle': () => handle(page, -0.7),
    'the edge of its handle': () => handle(page, -0.7).then(([x, y]) => [x + 12, y - 12]) })) {
    const [x, y] = await spot()
    const before = await page.evaluate(() => scrollY)
    await swipe(x, y, 0, before > 0 ? 80 : -80) // the page starts out at the top
    expectThat(`swipe starting from ${what}; does it scroll?`,
      await page.evaluate(() => scrollY) !== before, `something other than ${before}`, before)
    expect(`swipe starting from ${what}; is it still the same clauction?`, await page.link(), link)
  }
  const [edge, middling] = await handle(page, -0.7)
  await swipe(edge + 12, middling, 0, 80, 0.5)
  expect('rest your finger on the edge of the handle for half a second and then scroll; same clauction?',
    await page.link(), link)
  expect('do all that; how many more steps back?', await steps(page) - wayBack, 0)
  const [[x, y], [goal]] = [await handle(page, -0.7), await handle(page, 0.5)]
  await swipe(x, y, goal - x, 0)
  expectClose('swipe the handle to the side, to 0.5; concavity?', +await page.value('concavity'), 0.5, 0.06)
  await page.later(1)
  expect('how many more steps back?', await steps(page) - wayBack, 1)
})

// Like to read the prices on the curve
test('on a phone, spreading two fingers zooms in, wherever they are',
  { skip: engine !== 'chromium' && 'only Chromium has a way to fake that' }, async t => {
  const [width, height] = WINDOWS['phone']
  for (const [what, selector] of Object.entries({
    'the clock': '#dial', 'the terms': '#terms .floor', 'the curve': '#plot' })) {
    const page = await open(t, engine, { params: live, time: NOON, width, height, touch: true })
    await page.locator(selector).scrollIntoViewIfNeeded()
    const [x, y] = await middle(page.locator(selector))
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.synthesizePinchGesture', { x, y, scaleFactor: 2, gestureSourceType: 'touch' })
    await page.waitForTimeout(150) // real time
    const zoom = await page.evaluate(() => visualViewport.scale)
    expectThat(`spread two fingers on ${what} till they're twice as far apart; how much bigger is it?`,
      zoom > 1.5, 'about twice', zoom)
  }
})

/* ------------------------------ when it's wrong --------------------------- */

const blamed = page =>
  page.locator('input[aria-invalid=true]').evaluateAll(els => els.map(el => el.name))

test('mistakes are loud, point at the culprits, and are forgiven once fixed', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  expect('any complaints to begin with?', await page.oops(), '')
  await page.field('vfin').fill('€0')
  expectThat('$100 to €0', (await page.oops()) !== '', 'a complaint', await page.oops())
  await page.locator('#oops').waitFor({ state: 'visible' })
  expect('which fields are flagged?', await blamed(page), ['vini', 'vfin'])
  const faded = () => page.locator('#dial').evaluate(el => getComputedStyle(el).filter !== 'none')
  expect('is the clock grayed out?', await faded(), true)
  await page.later(5)
  await page.field('vfin').fill('$0')
  expect('fix it; any complaints?', await page.locator('#oops').textContent(), '')
  expect('which fields are flagged now?', await blamed(page), [])
  expect('is the clock still grayed out?', await faded(), false)
  expect('did the clock keep going?', await page.price(), '$89.87')
  await page.field('concavity').fill('Infinity')
  await page.oops()
  expect('make the concavity Infinity; which fields are flagged?', await blamed(page), ['concavity'])
})

test('complaints wait till you stop typing', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const oops = page.locator('#oops')
  await page.field('tfin').fill('')
  const seen = []
  for (const key of '2021-12-30 13:20') {
    seen.push(await oops.textContent())
    await page.later(0.5)
    await page.keyboard.type(key)
  }
  expect('type an end time, 2 keys per second; how many complaints on the way?',
    seen.filter(Boolean), [])
  await page.keyboard.type('x')
  await page.later(0.9)
  expect('type an x and wait 0.9 seconds', await oops.textContent(), '')
  await page.later(0.2)
  expectThat('wait another 0.2 seconds', (await oops.textContent()) !== '', 'a complaint', '')
  await page.keyboard.type('y')
  expectThat('type a y; is there still a complaint?', (await oops.textContent()) !== '', 'yes', '')
})

test('a clauction that makes no sense cannot be won or shared', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const grayed = () => page.locator('#buzz, #copy, #send').evaluateAll(els => els.map(el => el.disabled))
  expect('are the buzzer and the copy and send buttons grayed out?', await grayed(), [false, false, false])
  await page.field('tfin').fill('18:00')
  expect('how about with a bad end time?', await grayed(), [true, true, true])
  await page.field('tfin').fill('2021-12-30 13:30')
  expect('and after fixing it?', await grayed(), [false, false, false])
})

test('the complaint is next to a culprit and does not cover anything you can use', async t => {
  const mistakes = [['tini', '2021-12-30 23:00', '2021-12-30 11:50'], ['tini', '11.50', '2021-12-30 11:50'],
                    ['tfin', '18:00', '2021-12-30 13:30'], ['tfin', '13.30', '2021-12-30 13:30'],
                    ['vini', '€100', '$100'], ['vfin', '$0 for 2 pies', '$0'], ['concavity', '-1', '0'],
                    ['twon', '', '2021-12-30 12:00']]
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    const page = await open(t, engine, { params: live, time: NOON, width, height, reducedMotion: 'reduce' })
    for (const [name, mistake, right] of mistakes) {
      if (name === 'twon') await win(page)
      await page.field(name).fill(mistake)
      const replicata = `enter "${mistake}" for ${name} on a ${device}`
      expectThat(replicata, (await page.oops()) !== '', 'a complaint', '')
      const { oops, near, covered } = await page.evaluate(() => {
        const box = el => el.getBoundingClientRect().toJSON()
        const boxes = selector => [...document.querySelectorAll(selector)].map(box)
        const [oops] = boxes('#oops')
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
        const gap = b => Math.max(b.left - oops.right, oops.left - b.right,
                                  b.top - oops.bottom, oops.top - b.bottom) / rem
        return { oops, near: Math.min(...boxes('.field:has([aria-invalid=true])').map(gap)), covered:
          [...document.querySelectorAll('a, button, .picker, input[name], #bend, h1')]
            .filter(el => !el.disabled && gap(box(el)) < 0).map(el => el.id || el.className || el.tagName) }
      })
      expect(`${replicata}; what does the complaint cover?`, covered, [])
      expectThat(`${replicata}; how far is the complaint from a culprit?`, near < 2, '< 2rem', near)
      expectThat(`${replicata}; is the complaint on the screen?`, oops.width > 100 &&
        0 <= oops.left && oops.right <= width && -1 < oops.top && oops.bottom < height + 1,
        `within ${width}x${height}`, oops)
      await page.field(name).fill(right)
    }
    await page.context().close()
  }
})

test('on a phone, complaints scroll past behind the buttons for sending the link', async t => {
  const [width, height] = WINDOWS['phone']
  const page = await open(t, engine, { params: live, time: NOON, width, height, reducedMotion: 'reduce' })
  await page.field('tini').fill('bzzt')
  await page.oops()
  const front = await page.evaluate(() => {
    scrollBy(0, document.querySelector('#oops').getBoundingClientRect().top - 20)
    const { left, right, top, height } = document.querySelector('.give').getBoundingClientRect()
    const oops = document.querySelector('#oops').getBoundingClientRect()
    return { overlap: oops.top < top + height,
             front: document.elementFromPoint((left + right) / 2, top + height/2).closest('#oops, .give').id }
  })
  expect('make a mistake in the start time and scroll till the complaint is where the buttons are; is it in front?',
    front, { overlap: true, front: '' })
})

// Otherwise it takes a second look to see that they're dates
test('examples of datetimes stay in one piece', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    const page = await open(t, engine, { params: live, time: NOON, width, height })
    const enter = async (name, mistake) => {
      await page.field(name).fill(mistake)
      await page.oops()
      const lines = await page.locator('#oops').evaluate(({ firstChild: text }) =>
        [...text.data.matchAll(/\d{4}-\d\d-\d\d \d\d:\d\d/g)].map(({ 0: s, index }) => {
          const range = document.createRange()
          range.setStart(text, index)
          range.setEnd(text, index + s.length)
          return new Set([...range.getClientRects()].map(b => b.top)).size
        }))
      expectThat(`enter "${mistake}" for ${name} on a ${device}; how many lines does each example take?`,
        lines.length > 0 && lines.every(n => n === 1), 'one line each', lines)
    }
    await enter('tfin', '2021-12-30 1pm')
    await enter('tfin', '1330')
    await page.field('tfin').fill('2021-12-30 13:30')
    await win(page)
    await enter('twon', '1200')
    await page.context().close()
  }
})

test('if the browser refuses to copy the link it says so', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new Error('computer says no') }
  })
  const said = page.waitForEvent('dialog').then(async dialog => {
    await dialog.dismiss()
    return dialog.message()
  })
  const crash = page.waitForEvent('pageerror')
  const before = await page.locator('#copy').innerText()
  await page.locator('#copy').click()
  expect('click the copy button', await said, 'computer says no')
  expect('what does the button say?', await page.locator('#copy').innerText(), before)
  await crash
  page.gripes.length = 0 // that crash
})

// Apps with a browser in them, like Facebook, inject scripts into pages, and those have bugs
test('a crash in some other script does not stop the clock', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const popups = []
  page.on('dialog', dialog => { popups.push(dialog.message()); dialog.dismiss() })
  for (const bug of ['nonexistentCallbackHandler()', 'Promise.reject(new Error("no network"))']) {
    const crash = page.waitForEvent('pageerror')
    await page.addScriptTag({ content: bug })
    await crash
  }
  await page.later(60)
  expect('price a minute after that', await page.price(), '$89.00')
  expect('any complaints?', await page.oops(), '')
  expect('anything popping up?', popups, [])
  page.gripes.length = 0 // those crashes
})

test('each thing is announced once, not every second', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  await page.evaluate(() => {
    window.changes = 0
    for (const el of document.querySelectorAll('[role=alert], [role=status]')) {
      new MutationObserver(() => window.changes++).observe(el,
        { childList: true, characterData: true, subtree: true })
    }
  })
  const changes = () => page.evaluate(() => window.changes)
  await page.field('concavity').fill('banana')
  await page.oops()
  const mistaken = await changes()
  await page.later(30)
  expect('make a mistake and wait 30 seconds; how many more announcements?', await changes() - mistaken, 0)
  await page.field('concavity').fill('0')
  await win(page)
  const won = await changes()
  await page.later(30)
  expect('win and wait 30 seconds; how many more?', await changes() - won, 0)
})

// Because some screen readers read those out again whenever they change. So the price can't be the
// description of the buzzer.
test('what things are called and how they are described does not change every second',
  { skip: engine !== 'chromium' && 'only Chromium has a way to look that up' }, async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const cdp = await page.context().newCDPSession(page)
  const said = async () => (await cdp.send('Accessibility.getFullAXTree')).nodes
    .filter(it => it.role?.value !== 'RootWebArea') // the title does change
    .filter(it => it.properties?.some(({ name, value }) => name === 'focusable' && value.value))
    .map(it => [it.role.value, it.name?.value, it.description?.value])
  const before = await said()
  expectThat('is there a buzzer?', before.some(([, name]) => name?.startsWith('Buzz in!')), 'yes', before)
  await page.later(3)
  expect('for everything that can have the focus, what is it 3 seconds later?', await said(), before)
})

test('a link with a typo in it says so', async t => {
  for (const typo of ['vstart=$50', 'vini=$50']) { // unknown and given twice, respectively
    const page = await open(t, engine, { params: `${live}&${typo}`, time: NOON })
    expectThat(`?${typo}`, (await page.oops()) !== '', 'a complaint', await page.oops())
    expect('are the buzzer and the copy button grayed out?',
      await page.locator('#buzz, #copy').evaluateAll(els => els.map(el => el.disabled)), [true, true])
  }
})

test('a long complaint about a link does not run into the edge of the window', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    const page = await open(t, engine, { params: `${live}&${'gezellig'.repeat(20)}=1`, time: NOON, width, height })
    await page.oops()
    const box = await page.locator('#oops').boundingBox()
    const [left, right] = [box.x, width - box.x - box.width]
    expectThat(`open a link with a very long typo on a ${device}; how far is the complaint from the edges?`,
      left >= 8 && right >= 8, 'at least 8 pixels', [left, right])
    await page.context().close()
  }
})

// Chats like to cut off links. If what's missing got filled in then you'd be looking at some
// other clauction without knowing it.
test('a link with a piece missing says so', async t => {
  for (const [name, params] of [['vfin', live.split('&vfin')[0]], ['concavity', live.split('&conc')[0]],
                                ['tini', live.replace(/tini=.*?&/, '')], ['hero', live.split('&hero')[0]],
                                ['twon', `${live}bee`]]) { // if there's a winner, there has to be a time
    const [width, height] = WINDOWS['phone']
    const page = await open(t, engine, { params, time: NOON, width, height })
    expectThat(params, (await page.oops()).includes(name), `a complaint about ${name}`, await page.oops())
    const { top, bottom } = await page.locator('#oops').evaluate(el => el.getBoundingClientRect().toJSON())
    expectThat('is it on the screen of a phone?', -1 < top && bottom < height + 1, `within 0 to ${height}`, [top, bottom])
    expect(`what does it say for ${name}?`, await page.value(name), '')
    expect('does it say "undefined" anywhere?', (await page.content()).includes('undefined'), false)
    expect('are the buzzer and the copy button grayed out?',
      await page.locator('#buzz, #copy').evaluateAll(els => els.map(el => el.disabled)), [true, true])
  }
})

/* --------------------------------- layout --------------------------------- */

test('nothing jiggles as the clock ticks', async t => {
  const page = await open(t, engine, { params: live, time: EARLY - 6600 - 11 }) // starts in 2h 40m 11s
  const spots = () => page.locator('.board, .board p, .board span').evaluateAll(els =>
    els.map(el => el.getBoundingClientRect().x))
  const before = await spots()
  for (let i = 0; i < 3; i++) {
    await page.later(1)
    expect(`where is everything on the board, ${i+1}s later?`, await spots(), before)
  }
  const running = await open(t, engine, { params: live, time: NOON + 1 }) // $89.98
  const digits = () => running.locator('#vnow span').evaluateAll(els =>
    els.map(el => el.getBoundingClientRect().x))
  const start = await digits()
  for (let i = 0; i < 4; i++) {
    await running.later(1)
    expect(`where is each digit of the price, ${i+1}s later?`, await digits(), start)
  }
  // The closer it gets to 0, the more decimal places there are
  const pie = live.replace('$100', '$100 for the last slice of pie').replace('$0', '$0 for the last slice of pie')
                  .replace('concavity=0', 'concavity=-0.9')
  for (const device of ['phone', 'tablet', 'small laptop', 'desktop']) {
    const [width, height] = WINDOWS[device]
    const tops = async time => {
      const page = await open(t, engine, { params: pie, time, width, height })
      return page.locator('.house, footer').evaluateAll(els => els.map(el => el.getBoundingClientRect().top))
    }
    expect(`where are the houses and the water on a ${device}, 5 seconds before the end?`,
      await tops(NOON + 5395), await tops(NOON))
  }
})

// Units can be as long as you like, eg, to say what's for sale
const long = live.replace('$100', '100 yootles/slice').replace('$0', '0 yootles/slice')
                 .replace('concavity=0', 'concavity=-0.95')
const longer = live.replace('$100', '$100 for the last slice of that amazing pie')
                   .replace('$0', '$0 for the last slice of that amazing pie')
const picture = live.replace('$100', '100 https://example.com/pictures/last_slice_of_pie.jpg')
                    .replace('$0', '0 https://example.com/pictures/last_slice_of_pie.jpg')
const farOff = live.replaceAll('2021', '2031')

// What spills out of its flap, or the whole board
const spilled = page => page.locator('#vnow, #vnow span').evaluateAll(els => els.filter(el =>
  el.scrollWidth > el.clientWidth + 1 ||
  el.scrollHeight > 1.1 * el.clientHeight) // letters have invisible space above and below
  .map(el => el.textContent))

test('fits on any screen without sideways scrolling, no matter how long things are', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    for (const params of [live, won, long, longer, picture, farOff]) {
      const page = await open(t, engine, { params, time: NOON + 4800, width, height, reducedMotion: 'reduce' })
      await page.addStyleTag({ content: 'html, body { overflow-x: visible !important }' }) // no hiding
      const [content, screen] = await page.evaluate(() =>
        [document.documentElement.scrollWidth, document.documentElement.clientWidth])
      expectThat(`${params} on a ${device}; how wide is the page?`, content <= screen, `<= ${screen}`, content)
      expect('what spills out of its flap, or the board?', await spilled(page), [])
      const stray = await page.locator('.board').evaluate(board => {
        const { left, right } = board.getBoundingClientRect()
        return [...board.querySelectorAll('*')].map(el => [el.textContent, el.getBoundingClientRect()])
          .filter(([, b]) => b.width > 0 && (b.left < left + 5 || b.right > right - 5)).map(([s]) => s)
      })
      expect(`${params} on a ${device}; what is on or over the edge of the board?`, stray, [])
      await page.context().close()
    }
  }
})

test('the time it was won is never cut off', async t => {
  const page = await open(t, engine, { params: won.replace('2021-12-30T17:00Z', '2028-08-08T12:08:08Z'), time: NOON })
  const cut = []
  for (let width = 260; width <= 1600; width += width < 500 ? 4 : 50) {
    await page.setViewportSize({ width, height: 700 })
    if (await page.field('twon').evaluate(el => el.scrollWidth > el.clientWidth)) cut.push(width)
  }
  expect('make the window wider and wider; at which widths is it?', cut, [])
})

test('names of things stay in one piece, even in time zones with a long name', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    const page = await open(t, engine, { params: live, time: NOON, width, height,
                                         tz: 'America/Argentina/Buenos_Aires' })
    const broken = await page.locator('label').evaluateAll(els => els.filter(el => {
      const range = document.createRange()
      range.selectNodeContents(el.firstChild)
      return range.getClientRects().length > 1
    }).map(el => el.innerText))
    expect(`which ones take up more than one line on a ${device}?`, broken, [])
    await page.context().close()
  }
})

test('what it says on the buttons fits on the buttons', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    const page = await open(t, engine, { params: won, time: NOON, width, height })
    const spilled = () => page.locator('button, a.button').evaluateAll(els => els.filter(el => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const box = el.getBoundingClientRect()
      return [...range.getClientRects()].some(text => // one for each line
        text.top < box.top || text.bottom > box.bottom || text.left < box.left || text.right > box.right)
    }).map(el => el.innerText))
    expect(`which ones don't on a ${device}?`, await spilled(), [])
    await page.locator('#copy').click()
    expect('and once the link is copied?', await spilled(), [])
    const big = width < 375 ? 125 : 200 // there's no way to fit a buzzer twice as big on a tiny phone
    await page.addStyleTag({ content: `:root { font-size: ${big}% !important }` })
    expect(`and with the font at ${big}%?`, await spilled(), [])
    await page.context().close()
  }
})

test('the title is never smaller than the text, however big that is', async t => {
  for (const device of ['phone zoomed to 150%', 'tiny phone', 'phone']) for (const zoom of [1, 1.5, 2]) {
    const [width, height] = WINDOWS[device]
    const page = await open(t, engine, { params: live, time: NOON, width, height })
    await page.addStyleTag({ content: `:root { font-size: ${100*zoom}% !important }` })
    const [title, text] = await page.locator('h1, header p:not(#oops)').evaluateAll(els =>
      els.map(el => parseFloat(getComputedStyle(el).fontSize)))
    expectThat(`make the font ${zoom} times as big on a ${device}; how big is the title?`,
      title >= text, `at least ${text}`, title)
    const [a, b] = await page.locator('h1, #new').evaluateAll(els => els.map(el => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getBoundingClientRect().toJSON()
    }))
    expectThat('are the title and the button next to it on the screen and not on top of each other?',
      Math.max(a.right, b.right) <= width && (a.right < b.left || a.bottom < b.top), 'yes', [a, b])
    await page.context().close()
  }
})

test('units show up exactly as typed', async t => {
  const units = ' <i>yootles</i> &amp; "co"'
  const page = await open(t, engine, { params: live, time: NOON })
  await page.field('vfin').fill(`0${units}`)
  await page.field('vini').fill(`100${units}`)
  expect(`100${units}`, await page.price(), `90.00${units}`)
})

test('units fit on their flap, even in capitals', async t => {
  const page = await open(t, engine, { params: live, time: NOON, reducedMotion: 'reduce' })
  for (const units of [' yootles', '/slice', ' for a pie', ' EUROS', ' POUNDS', ' DOLLARS', ' MWK', '/MWh']) {
    await page.field('vfin').fill(`0${units}`)
    await page.field('vini').fill(`100${units}`)
    expect(`100${units} to 0${units}; what spills out?`, await spilled(page), [])
  }
})

test('long units do not make the number small', async t => {
  for (const device of ['phone', 'laptop']) {
    const [width, height] = WINDOWS[device]
    const digit = async units => {
      const params = live.replace('$100', `100${units}`).replace('$0', `0${units}`)
      const page = await open(t, engine, { params, time: NOON, width, height })
      return (await page.locator('#vnow [data-digit=true]').first().boundingBox()).height
    }
    const [short, long] = await Promise.all(['€', ' yootles/slice'].map(digit))
    expectThat(`digit height for " yootles/slice" on a ${device}`, long >= 0.75*short,
      `at least 3/4 of the ${short} for "€"`, long)
  }
})

// Like if it's on a tablet in the kitchen. Everyone wants to know who won.
test('the name of the winner is big enough to read from afar but not too big for the field', async t => {
  for (const [device, [width, height]] of [...Object.entries(WINDOWS), ['small window', [1000, 700]]]) {
    const page = await open(t, engine, { params: won, time: NOON, width, height })
    const { name, price, text, room } = await page.evaluate(() => {
      const [hero, digit] = ['#hero', '#vnow [data-digit=true]'].map(selector => document.querySelector(selector))
      const style = getComputedStyle(hero)
      const pen = document.createElement('canvas').getContext('2d')
      pen.font = `${getComputedStyle(hero, '::placeholder').fontWeight} ${style.fontSize} ${style.fontFamily}`
      return { name: parseFloat(style.fontSize), price: parseFloat(getComputedStyle(digit).fontSize),
               text: pen.measureText(hero.placeholder).width,
               room: hero.offsetWidth - 2 * (parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth)) }
    })
    expectThat(`how wide would "your name here, hurry!" be on a ${device}?`, text <= room, `at most ${room}`, text)
    if (['tablet', 'tablet on its side', 'desktop'].includes(device)) {
      expectThat(`how big is the name on a ${device}, compared to a price of ${price}px?`,
        name >= price / 3, 'at least a third of that', name)
    }
    await page.context().close()
  }
})

test('the name of the winner is never smaller than when that was, however big the font is', async t => {
  for (const device of ['tiny phone', 'phone']) for (const zoom of [1, 1.5, 2]) {
    const [width, height] = WINDOWS[device]
    const page = await open(t, engine, { params: won, time: NOON, width, height })
    await page.addStyleTag({ content: `:root { font-size: ${100*zoom}% !important }` })
    const [name, when] = await page.locator('#hero, #twon').evaluateAll(els =>
      els.map(el => parseFloat(getComputedStyle(el).fontSize)))
    expectThat(`make the font ${zoom} times as big on a ${device}; how big is the name?`, name >= when, `at least ${when}`, name)
    await page.context().close()
  }
})

test('the price and the buzzer are visible without scrolling', async t => {
  const { 'phone zoomed to 150%': _, 'phone on its side': __, 'small phone on its side': ___, ...most } = WINDOWS
  for (const [device, [width, height]] of [...Object.entries(most),
    ['foldable phone', [580, 640]], ['half of a small laptop', [683, 625]],
    ['laptop zoomed to 150%', [960, 526]], ['small laptop zoomed to 125%', [1093, 500]]]) {
    const page = await open(t, engine, { params: live, time: NOON, width, height })
    for (const id of ['vnow', 'buzz']) {
      const b = await page.locator('#' + id).boundingBox()
      expectThat(`bottom of #${id} on a ${device}`, b.y + b.height <= height, `<= ${height}`, b)
    }
    await page.context().close()
  }
})

// There's no room for all of it but at least you can see that it's there
test('on a phone on its side the price and most of the buzzer are visible without scrolling', async t => {
  for (const device of ['phone on its side', 'small phone on its side']) {
    const [width, height] = WINDOWS[device]
    const page = await open(t, engine, { params: live, time: NOON, width, height })
    const [vnow, buzz] = await Promise.all(['#vnow', '#buzz'].map(id => page.locator(id).boundingBox()))
    expectThat(`where is the bottom of the price on a ${device}?`, vnow.y + vnow.height <= height, `<= ${height}`, vnow)
    expectThat(`where is the middle of the buzzer on a ${device}?`, buzz.y + buzz.height/2 <= height, `<= ${height}`, buzz)
  }
})

test('the title is on the sky, not on the gable', async t => {
  for (const [device, [width, height]] of [...Object.entries(WINDOWS),
    ['smaller phone on its side', [720, 330]], ['laptop zoomed to 200%', [722, 394]],
    ['even smaller phone on its side', [656, 330]], ['short window', [1000, 400]]]) {
    const page = await open(t, engine, { params: live, time: NOON, width, height })
    const touching = await page.locator('h1, hgroup p').evaluateAll(els => els.filter(el => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const { left, right, top, bottom } = range.getBoundingClientRect()
      return Array.from({ length: 21 }, (_, i) => left + (right - left) * i/20).some(x => [top, bottom].some(y =>
        document.elementsFromPoint(x, y).some(hit => hit.tagName === 'use' && hit.closest('.gable'))))
    }).map(el => el.innerText))
    expect(`what touches it on a ${device}?`, touching, [])
    await page.context().close()
  }
})

// They're drawn in the same style so if they're on top of each other it's a tangle
test('the boat is never in front of the things on the quay', async t => {
  for (const device of ['phone', 'tablet', 'small laptop', 'laptop', 'desktop']) for (const s of [0, 1]) {
    const [width, height] = WINDOWS[device]
    const page = await open(t, engine, { params: wonAt(s), width, height })
    const [boat, left, right] = await Promise.all(['.boot', '.links', '.rechts'].map(selector =>
      page.locator(selector).boundingBox()))
    expectThat(`${s === 0 ? 'before the start' : 'after the end'} on a ${device}; where's the boat?`,
      left.x + left.width <= boat.x + 1 && boat.x + boat.width <= right.x + 1,
      `from ${left.x + left.width} to ${right.x}`, [boat.x, boat.x + boat.width])
    await page.context().close()
  }
})

test('the whole street fits on a decent-sized screen', async t => {
  for (const [width, height] of [[1024, 768], [1280, 720], [1280, 800], [1440, 900], [1920, 1080]]) {
    const page = await open(t, engine, { params: live, time: NOON, width, height })
    const content = await page.evaluate(() => document.documentElement.scrollHeight)
    expectThat(`height of the page at ${width}x${height}`, content <= height, `<= ${height}`, content)
    await page.context().close()
  }
})

test('everything clickable can actually be clicked, at any size', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) for (const params of [live, won]) {
    const page = await open(t, engine, { params, time: NOON, width, height })
    const covered = await page.locator('a, button, .picker, input[name]').evaluateAll(els =>
      els.filter(el => !el.disabled && el.checkVisibility()).flatMap(el => {
        el.scrollIntoView({ block: 'center', behavior: 'instant' })
        const { left, right, top, bottom } = el.getBoundingClientRect()
        const y = (top + bottom) / 2
        const hits = [left + 3, (left + right) / 2, right - 3].map(x => document.elementFromPoint(x, y))
        return hits.every(hit => el.contains(hit)) ? []
          : [`${el.id || el.href || el.className} under ${hits.map(h => h?.outerHTML.slice(0, 40))}`]
      }))
    expect(`${params} on a ${device}; what is covered by something else?`, covered, [])
    await page.context().close()
  }
})

test('the calendar icons are next to their fields, however wide the window is', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  for (const width of [320, 360, 600, 655, 656, 657, 719, 720, 721, 850, 999, 1000, 1001, 1002, 1003, 1010, 1119, 1120, 1300]) {
    await page.setViewportSize({ width, height: 700 })
    const tops = await page.locator('#tini, #tini + .picker').evaluateAll(els =>
      els.map(el => el.getBoundingClientRect().top))
    expect(`${width}px wide; how far down are the start time and its calendar icon?`, tops[1], tops[0])
  }
})

test('the clock in the title is right on top of the o, at any size', async t => {
  for (const [device, [width, height]] of Object.entries(WINDOWS)) {
    const page = await open(t, engine, { params: live, time: NOON, width, height })
    const [x, y] = await page.locator('h1').evaluate(h1 => {
      const middle = ({ left, right, top, bottom }) => [(left + right) / 2, (top + bottom) / 2]
      const o = document.createRange()
      o.setStart(h1.firstChild, 'Claucti'.length)
      o.setEnd(h1.firstChild, 'Clauctio'.length)
      const [[x0, y0], [x1, y1]] = [o, h1.querySelector('svg')].map(it => middle(it.getBoundingClientRect()))
      const em = parseFloat(getComputedStyle(h1).fontSize)
      return [(x1 - x0) / em, (y1 - y0) / em]
    })
    expectThat(`${device}; how far is the middle of the clock from the middle of the o, in ems?`,
      Math.abs(x) < 0.04 && Math.abs(y - 0.125) < 0.04, // an o is a bit below the middle of its line
      '[0, 0.125], give or take a pixel', [x, y])
    await page.context().close()
  }
})

test('things to tap are big enough to tap', async t => {
  for (const device of ['tiny phone', 'phone', 'tablet']) {
    const [width, height] = WINDOWS[device]
    const page = await open(t, engine, { params: won, time: NOON, width, height })
    const small = await page.locator('input:not([type=datetime-local]), button, .button').evaluateAll(
      els => els.filter(el => el.checkVisibility())
                .map(el => [el.name || el.id, el.getBoundingClientRect()])
                .filter(([, b]) => b.width < 40 || b.height < 40)
                .map(([name, b]) => `${name}: ${b.width}x${b.height}`))
    expect(`anything under 40px on a ${device}?`, small, [])
  }
})

// Chrome on Android has a setting for that
test('the page stays light in a browser that darkens everything',
  { skip: engine !== 'chromium' && 'only Chromium does that' }, async t => {
  const page = await open(t, engine, { params: live, time: NOON, reducedMotion: 'reduce' })
  const before = await page.screenshot()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setAutoDarkModeOverride', { enabled: true })
  expect('turn on dark mode for all sites; does this one still look the same?',
    before.equals(await page.screenshot()), true)
})

/* ------------------------------ accessibility ----------------------------- */

test('the clock ticks but nothing dances for people who prefer reduced motion', async t => {
  const page = await open(t, engine, { params: live, time: NOON, reducedMotion: 'reduce' })
  const swings = () => page.locator('.swing, #buzz').evaluateAll(els => els.map(el => getComputedStyle(el).rotate))
  const moving = () => page.evaluate(() => document.getAnimations().length)
  await page.field('hero').fill('bee')
  const before = await swings()
  await page.later(1)
  expect('type a name; do the pie, the tail, the boat, and the buzzer hold still?', await swings(), before)
  expect('how many other things are moving?', await moving(), 0)
  await page.locator('#buzz').click()
  expect('buzz in; how many things are flying around?', await moving(), 0)
})

test('usable with only a keyboard', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  await page.field('tini').focus()
  for (const stop of ['copy', 'buzz', 'hero']) {
    await page.keyboard.press('Shift+Tab')
    expect('back up from the start time; where are you now?', await page.focused(), stop)
  }
  await page.keyboard.type('bee')
  for (let i = 0; i < 3; i++) await page.keyboard.press('Enter')
  await page.later(5)
  expect('get to the name, bee, Enter, Enter, Enter; price?', await page.price(), '$90.00')
  expect('winner?', await page.param('hero'), 'bee')
  expect('what is in the clipboard?', await page.evaluate(() => window.pasteboard), await page.link())
  await page.locator('#undo').click()
  await page.field('tini').focus()
  const stops = []
  for (let i = 0; i < 5; i++) { await page.keyboard.press('Tab'); stops.push(await page.focused()) }
  expect('from the start time, where does Tab get you?', stops, ['tfin', 'vini', 'vfin', 'concavity', 'bend'])
  await page.field('hero').focus()
  for (let i = 0; i < 3; i++) await page.keyboard.down('Tab') // that's what it does till you let go
  await page.keyboard.up('Tab')
  expect('and if you hold it down, starting from the name?', await page.focused(), 'tini')
})

test('screen readers get each number once and not the flaps that it is made of', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  await page.later(1)
  const heard = (await page.locator('#klok').ariaSnapshot()).match(/\$[\d.]+|(\d+[dhms]\s?)+/g)
  expect('listen to the house with the clock, 10 minutes after the start', heard, ['$89.98', '1h 29m 59s'])
  expect('listen to the title', await page.getByRole('heading', { name: 'Clauction', exact: true }).count(), 1)
})

// Chrome would tell them -0.699999988079071, and the slider only goes up to 2
test('screen readers say the same concavity for the slider as for the field', async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  for (const c of ['-0.7', '5']) {
    await page.field('concavity').fill(c)
    expect(`type concavity ${c}; what is the slider at?`,
      await page.locator('#bend').getAttribute('aria-valuetext'), c)
  }
})

// Buzzing in gets you straight to the button
test('screen readers also say why to copy the link, not just that you can', async t => {
  const page = await open(t, engine, { params: won, time: NOON })
  const [why, ...said] = await page.locator('#why, #copy, #send').evaluateAll(([p, ...buttons]) =>
    [p.innerText, ...buttons.map(el => document.getElementById(el.getAttribute('aria-describedby'))?.innerText)])
  expect('focus on the copy or send button; what do they say besides its name?', said, [why, why])
})

test('screen readers announce the win, with the price, and the end', async t => {
  const status = async page =>
    (await page.locator('[role=status]').ariaSnapshot()).replace(/^- status:?/, '').trim()
  const page = await open(t, engine, { params: live, time: NOON })
  expect('what is announced before anyone wins?', await status(page), '')
  await win(page)
  expectThat('and when someone does, at $90.00?', (await status(page)).includes('$90.00'),
    'something with $90.00 in it', await status(page))
  const late = await open(t, engine, { params: live, time: NOON + 5399 })
  expect('a second before the end?', await status(late), '')
  await late.later(1)
  expectThat('at the end?', (await status(late)) !== '', 'something', await status(late))
})

})

// This one is by itself because Firefox cancels a drag if another window opens in the meantime
for (const engine of browsers.engines) test(`sliding the slider bends the curve on the spot in ${engine}`, async t => {
  const page = await open(t, engine, { params: live, time: NOON })
  const road = () => page.locator('.road').getAttribute('d')
  const straight = await road()
  await page.mouse.move(...await handle(page, 0))
  await page.mouse.down()
  for (const c of ['-0.9', '2']) {
    await page.mouse.move(...await handle(page, c), { steps: 5 })
    expectClose(`slide it to ${c}; concavity?`, +await page.value('concavity'), +c, 0.06)
    expectThat('did the curve move?', await road() !== straight, 'not a straight line anymore', await road())
  }
  await page.mouse.up()
  expect('let go; concavity in the URL vs in the field', await page.param('concavity'),
    await page.value('concavity'))
  await page.field('concavity').fill('5')
  await page.later(1)
  await page.mouse.move(...await handle(page, 2))
  await page.mouse.down()
  for (const c of [0.8, 2]) await page.mouse.move(...await handle(page, c), { steps: 5 })
  await page.mouse.up()
  await page.later(1)
  expect('type 5, which is as far as the slider goes, slide it down and back up, and let go; in the URL vs in the field',
    await page.param('concavity'), await page.value('concavity'))
})

test('no errors, no warnings, and nothing from other sites', () => {
  expect('do all of the above; what did the browsers have to say about it?', browsers.allGripes(), [])
})
