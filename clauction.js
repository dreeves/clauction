// The web page: it puts the clauction on display, once a second, and turns whatever gets
// typed, clicked, or slid into changes to the clauction. The math is all in blerp.js.
import { blerp, places, clauction, defaults, local, zulu, zstamp, wall, dhms, terse, query, unquery }
  from './blerp.js'

const $ = id => document.getElementById(id)
const fields  = document.querySelectorAll('input[name]')
const pickers = document.querySelectorAll('.picker input')
const terms   = document.querySelectorAll('#terms input, #curve input')
const timers  = document.querySelectorAll('.timer')
const now = () => Math.floor(Date.now() / 1000)

/* ---------------------------------- state --------------------------------- */

// The clauction itself. This is the single point of truth and it's what goes in the URL. If
// there's nothing in the URL then you get the default one. (Facebook sticks an fbclid on
// every link that gets clicked there.)
const search = location.search.replace(/[?&]fbclid=[^&]*/g, '')
const params = unquery(search || query(defaults(now())))

const live = c => c.twon // where the clock is on the curve
let look = live          // where we're looking on the curve, normally the same place
let clock                // the time as of the last tick
let timer                // for the next tick or, if something's wrong, the complaint
let saver                // for the URL
let step = 'replaceState' // or 'pushState', if that should be a new step in the browser's history

// Until someone hits the buzzer, it's always about to be won right now. (If there's a winner but
// no time then somebody broke the link, so don't fill that in.)
const shown = () => params.hero ? params : { twon: clock, ...params }

const link = () => new URL(query(params), location).href

// The last link that you got or gave: the one that got you here or, if you've copied or sent any
// since then, the last one of those. Plus the last one that you copied, known.copy, and the last
// one that you sent, known.send. The browser remembers them if you reload the page.
let known = history.state ?? { url: link() }

// The URL waits till there haven't been any changes for a fifth of a second because browsers
// don't let a page change its URL more than 100 or so times in 10 seconds
function set(changes) {
  Object.assign(params, changes)
  clearTimeout(saver)
  saver = setTimeout(save, 200)
  tick()
}
function save() {
  history[step](known, '', link())
  step = 'replaceState'
}

// Every second on the second, plus whenever you do something. If the clauction makes no sense
// then render crashes. That stops the clock till the next time you do something, and it can't
// be won or shared like that. The complaint waits till you haven't done anything for a second
// because things that are half typed tend to make no sense. (If the crash doesn't say which
// fields to blame then it's a bug, so tell the browser about it too.)
function tick() {
  clearTimeout(timer)
  clock = zstamp(now())
  try {
    render()
    complain('')
    timer = setTimeout(tick, 1000 - Date.now() % 1000)
  } catch (e) {
    $('buzz').disabled = $('copy').disabled = $('send').disabled = true
    timer = setTimeout(complain, 1000, e.message, e.fields ?? reportError(e))
  }
}

// Say what's wrong, next to the first of the fields to blame, or next to the title if no
// field is to blame, and make sure it's on the screen
function complain(message, blamed = []) {
  const [culprit = 'new'] = blamed
  $(culprit).closest('.field, header').append($('oops'))
  $('oops').textContent = message
  $('oops').scrollIntoView({ block: 'nearest' })
  for (const el of fields) el.setAttribute('aria-invalid', blamed.includes(el.name))
  document.body.classList.toggle('wrong', message !== '')
}

/* --------------------------------- setting -------------------------------- */

// The parts of the picture that there are a lot of, and the time zone

const TICKS = 12 // how many prices there are around the dial

$('prices').innerHTML = Array.from({ length: TICKS }, (_, i) =>
  `<g style="--i:${i / (TICKS-1)}">
     <title></title><text></text>
     <path class="strike" pathLength="1" d="M-21 4 C-9 -5 6 7 21 -4"/>
   </g>`).join('')

$('petals').innerHTML = Array.from({ length: 48 }, (_, i) =>
  `<i style="--x:${Math.random()};--y:${Math.random()};--z:${Math.random()};
             --c:var(--${['tulip', 'ochre', 'oranje', 'white'][i % 4]})"></i>`).join('')

$('zone').textContent = Intl.DateTimeFormat().resolvedOptions().timeZone

// The seconds that turn the windmill are counted from the start of the minute when the page
// was loaded, because Firefox keeps angles as 32-bit floats and those can't tell one second
// from the next once there have been billions of them
const minute = now() - now() % 60

// The size of the plot: W by H, plus a ledge on either side because the price holds still
// before the start and after the end
const box = $('plot').querySelector('svg').viewBox.baseVal
const [W, H, LEDGE] = [box.width + 2*box.x, box.height, -box.x]

/* ---------------------------------- show ---------------------------------- */

// Put x there but only if it's new. Otherwise browsers announce it again, or take down their
// message about the missing name, or forget which month you got to in their calendar.
const put = (el, key, x) => { if (el[key] !== x) el[key] = x }

function render() {
  const p = shown()
  const won = 'twon' in params
  for (const el of fields) put(el, 'value', local(p[el.name] ?? '')) // blank if it's missing from the URL
  put($('bend'), 'value', `${+p.concavity}`)
  for (const el of terms) el.disabled = won
  $('hero').disabled = $('twon').disabled = $('undo').disabled = !won
  $('twon').closest('.field').setAttribute('aria-hidden', !won) // till then it's just a clock
  $('buzz').setAttribute('aria-disabled', won) // it looks grayed out but hitting it is harmless
  const news = known.url !== link()
  document.body.classList.toggle('news', news)
  for (const how of ['copy', 'send']) $(how).dataset.done = !news && known[how] === known.url

  const c = clauction(p)
  const price = c.price(c.twon)
  document.body.classList.toggle('won', won)
  document.body.classList.toggle('over', !won && c.twon >= c.tfin)
  $('buzz').disabled = c.twon < c.tini
  $('copy').disabled = !$('hero').checkValidity() // there's no use in sending a win without a name
  $('send').disabled = $('copy').disabled || !navigator.share // not all browsers have that
  for (const el of pickers) put(el, 'valueAsNumber', 1000 * wall(c[el.dataset.for]))
  $('lasts').textContent = `+${dhms(c.tfin - c.tini)}`
  put($('hammer'), 'textContent', price) // that announces it
  document.title = `${price} Clauction`
  showBoard(c, won)
  showDial(c)
  showCurve(c)
}

// The price and the countdowns are split-flap displays. Replacing a flap is what makes it
// flip so only the ones that changed get replaced. Digits are all the same width so that
// nothing jiggles, and units shrink so that they never take up more room than 3 digits. (By
// trial and error, that's what these numbers do, one for all the text and one for each word.
// They leave room for capitals.)
function flap(is, was) {
  const el = document.createElement('span')
  el.textContent = is
  el.dataset.was = was
  el.dataset.digit = /^\d+$/.test(is)
  el.setAttribute('aria-hidden', true) // the board has a label
  const longest = Math.max(...is.split(/\s/).map(word => word.length))
  el.style.setProperty('--shrink', Math.min(1, 1.45 / Math.sqrt(is.length), 3 / longest))
  return el
}
function show(board, strings) {
  while (board.children.length > strings.length) board.lastChild.remove()
  while (board.children.length < strings.length) board.append(flap('', ''))
  strings.forEach((s, i) => {
    const el = board.children[i]
    if (el.textContent !== s) el.replaceWith(flap(s, el.textContent))
  })
  board.style.setProperty('--room', strings.reduce((n, s) => n + Math.min(3, s.length), 0))
  board.setAttribute('aria-label', strings.join(''))
}

function showBoard(c, won) {
  show($('vnow'), [c.upre, ...c.number(c.twon), c.upost])
  for (const el of timers) {
    const left = won ? 0 : Math.max(0, c[el.dataset.for] - c.twon) // once it's won it's over
    show(el.querySelector('.flaps'), dhms(left).match(/\d+|\D+/g))
    el.setAttribute('aria-hidden', left === 0) // it also gets grayed out
  }
}

function showDial({ tini, tfin, twon, vini, vfin, decimals, value, price, when, hand }) {
  const t = hand(twon)
  const style = document.documentElement.style
  style.setProperty('--s', blerp(0, t, tini,tfin, 0,1))
  style.setProperty('--t', t - minute)
  style.setProperty('--tock', Math.cos(Math.PI * t))

  const marks = Array.from({ length: TICKS }, (_, i) => blerp(0, i, 0,TICKS-1, tini,tfin))
  const label = mark => `${when(mark)}: ${price(mark)}`
  // These numbers get rounded so that when 0 comes out as 0.00000000000000044 it still says 0. So
  // do prices that are practically 0 compared to the rest. Adding 0 turns -0 into 0.
  const digits = Math.max(decimals, places((vini - vfin) / 1e4))
  marks.forEach((mark, i) => {
    const g = $('prices').children[i]
    const text = terse(+value(mark).toFixed(digits) + 0, (vini - vfin) / (TICKS-1))
    g.querySelector('text').textContent = text
    g.style.setProperty('--n', text.length)
    g.querySelector('title').textContent = label(mark)
    g.classList.toggle('crossed', mark < t)
  })
  $('plot').setAttribute('aria-label', marks.map(label).join(', '))
}

// The y-axis always includes 0, aka sea level
function showCurve(c) {
  const { tini, tfin, twon, vini, vfin, value, number, price, when, hand } = c
  const [lo, hi] = [Math.min(0, vini, vfin), Math.max(0, vini, vfin)]
  const X = t => blerp(0, t, tini,tfin, 0,W)
  const Y = t => blerp(0, value(t), lo,hi, H,0)
  const sea = blerp(0, 0, lo,hi, H,0)
  const path = (t0, t1) => Array.from({ length: 129 }, (_, i) => {
    const t = blerp(0, i, 0,128, t0,t1)
    return `${X(t).toFixed(2)} ${Y(t).toFixed(2)}`
  }).join(' L')
  const draw = (selector, attribute, x) => {
    for (const el of $('plot').querySelectorAll(selector)) el.setAttribute(attribute, x)
  }

  draw('.road', 'd', `M${-LEDGE} ${Y(tini)} L${path(tini, tfin)} H${W+LEDGE}`)
  draw('.hill', 'd', `M${X(twon)} ${sea} L${path(hand(twon), tfin)} H${W+LEDGE} V${sea} Z`)
  draw('.sea',  'd', `M${-LEDGE} ${sea} H${W+LEDGE}`)

  const dt = (tfin - tini) / W
  const slope = Math.atan2(Y(twon+dt) - Y(twon-dt), 2) * 180/Math.PI
  draw('.here', 'transform', `translate(${X(twon)} ${Y(twon)}) rotate(${slope})`)

  draw('.vini', 'transform', `translate(0 ${Y(tini)})`)
  draw('.vfin', 'transform', `translate(${W} ${Y(tfin)})`)
  $('plot').querySelector('text.vini').textContent = number(tini)
  $('plot').querySelector('text.vfin').textContent = number(tfin)

  const t = hand(look(c))
  draw('.peek', 'transform', `translate(${X(t)} 0)`)
  draw('.peek circle', 'cy', Y(t))
  draw('.peek path', 'd', `M0 ${Y(t)} V${H}`)
  $('peek').style.setProperty('--x', (X(t) + LEDGE) / (W + 2*LEDGE))
  $('peek').firstElementChild.textContent = `${when(t)}\n${price(t)}`
}

/* ----------------------------------- do ----------------------------------- */

for (const el of fields) el.oninput = () => set({ [el.name]: zulu(el.value) })
for (const el of pickers) {
  el.oninput = () => set({ [el.dataset.for]: zulu(el.value.replace('T', ' ')) })
}
// You can see what the slider does while you're sliding it but it doesn't count till you let go
$('bend').oninput = () => { params.concavity = $('bend').value; tick() }
$('bend').onchange = () => set({})

// Changing the terms or the curve makes it a different clauction. The first time that happens
// in each of those houses, it's a new step in the browser's history so that the back button gets
// you back to how it was. (But what's `known` stays known.)
const watch = house => $(house).addEventListener('input', () => { step = 'pushState' }, { once: true })
watch('terms')
watch('curve')
onpopstate = () => {
  history.replaceState(known, '')
  location.reload()
}

// On a phone, if you scroll and your finger happens to start out on the handle of the slider
// then that moves it before the browser catches on. So put it back, as if it never happened.
let unbent = params.concavity
$('bend').onpointerdown = () => { unbent = params.concavity }
$('bend').onpointercancel = () => {
  step = 'replaceState'
  watch('curve')
  set({ concavity: unbent })
}

// Buzz in. If you've already won then you still have. On a small screen, scroll to where you can
// see what's next, all the way to the copy button or, if there's not enough room, starting with
// the winner. But not till you've stopped hitting the buzzer for a second, or else you'd hit
// whatever is in that spot by then, like the undo button. And winning is never a new step in the
// browser's history, not even if you've just moved the slider and put it back.
let scroller
$('buzz').onclick = () => {
  step = 'replaceState'
  set({ twon: shown().twon })
  $('hero').focus({ preventScroll: true })
  clearTimeout(scroller)
  scroller = setTimeout(() => $('buzz').closest('.floor').scrollIntoView({ block: 'nearest' }), 1000)
}

// After you type your name and hit Enter, the next thing to do is send people the link. On a
// phone there's a button for just that. Otherwise the last line here does nothing. (If you hit
// Enter without typing your name then the browser says so itself.)
$('hero').form.onsubmit = e => {
  e.preventDefault()
  $('copy').focus()
  $('send').focus()
}
// Until you've typed your name, those buttons are grayed out. If you hit them anyway then what
// you're really hitting is the box that they're in, and the browser says what's missing.
$('copy').parentElement.onclick = () => $('hero').reportValidity()
// Undoing a win is a new step in the browser's history, in case it was a mistake. And the focus
// has to go somewhere, but not to the buzzer because then hitting Enter twice would win it again.
// If you're not using a keyboard then nothing should move.
$('undo').onclick = () => {
  clearTimeout(scroller)
  step = 'pushState'
  delete params.twon
  set({ hero: '' })
  $('copy').focus({ preventScroll: true })
}
// Give people the link, one way or the other. If that crashes then nobody has it yet.
const give = (how, way) => {
  $(how).onclick = async () => {
    const url = link()
    await way(url)
    known = { ...known, url, [how]: url }
    set({})
  }
}
give('copy', async url => {
  try {
    await navigator.clipboard.writeText(url)
  } catch (e) {
    alert(e.message) // the browser refuses, so let it say why
    throw e
  }
})
// On a phone, there's also the menu that you send everything else with. If you close it without
// sending anything then, says the browser, that's a crash.
give('send', url => navigator.share({ url }))

// Point at the curve to see when the price is what. On a phone, tap it. The click comes after
// your finger's gone so it stays like that till you tap something else.
$('plot').onpointermove = $('plot').onclick = e => {
  const { left, right } = $('plot').getBoundingClientRect()
  const x = blerp(0, e.clientX, left,right, -LEDGE,W+LEDGE)
  look = c => c.snap(blerp(0, x, 0,W, c.tini,c.tfin))
  tick()
}
$('plot').onpointerleave = $('plot').onmouseleave = () => {
  look = live
  tick()
}

set({})
