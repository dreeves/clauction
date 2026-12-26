// Quals for the pure part: the math and the notation. No browser needed.
import { test } from 'node:test'
import { expect, expectClose, expectThat, expectCrash } from './expect.mjs'
import { blerp, clauction, defaults, zstamp, zulu, local, wall, dhms, terse, query, unquery } from '../blerp.js'

// The original definition from the 2022 version of this app, verbatim except for the name, in
// terms of hyperbolicness h instead of concavity. An independent check on the math.
const { exp, log, abs } = Math
function blerp2022(h, x, a,b, c,d) { // nom: how bout a,b to A,B instead of to c,d?
  if (abs(a-b) < 1e-7) return x <= (a+b)/2 ? c : d // avoid division by 0
  //if (h===-1) return c + (x-a)/(b-a)*(d-c) // lerp case, just for efficiency
  const gexp = (h,x) => h===0 ? exp(x) : (1-h*x)**(-1/h) // generalized exp
  // Find the growth rate needed to make a exp/hyperbolic function with hyper-
  // parameter h go from c to d as its input goes from a to b:
  const r = (h, a,b, c,d) => h===0 ? log(d/c)/(b-a) : ((d/c)**-h-1)/h/(a-b)
  return c * gexp(h, r(h, a,b, c,d) * (x-a))
}

const HOUR = 3600, DAY = 24*HOUR, WEEK = 7*DAY

// A valid set of params to tweak: one hour from $100 to $0, in raw unixtimes. (Except that the
// clock always gives a datetime.)
const base = { tini: '1000000', tfin: '1003600', vini: '$100', vfin: '$0',
               concavity: '-0.75', hero: '', twon: zstamp(1000000) }
const clau = tweaks => clauction({ ...base, ...tweaks })

/* ------------------------------ interpolation ----------------------------- */

test('the curve starts at the start value and ends at the end value', () => {
  for (const [A, B] of [[100, 5], [5, 100], [100, 0], [0, 100], [3, 4000]]) {
    for (const c of [-0.9, -0.75, 0, 0.5, 3]) {
      expectClose(`blerp(${c}, 10, 10,20, ${A},${B})`, blerp(c, 10, 10,20, A,B), A)
      expectClose(`blerp(${c}, 20, 10,20, ${A},${B})`, blerp(c, 20, 10,20, A,B), B)
    }
  }
  expectClose('blerp(-5, 20, 10,20, 3,4000)', blerp(-5, 20, 10,20, 3,4000), 4000)
})

test('concavity 0 is linear', () => {
  expectClose('blerp(0, 12.5, 10,20, 100,20)', blerp(0, 12.5, 10,20, 100,20), 80)
  expectClose('blerp(0, 5, 0,10, 5,-5)',       blerp(0, 5, 0,10, 5,-5), 0)
})

test('concavity -1 is exponential: equal times, equal ratios', () => {
  // the two pictures from the spec: e^-x and e^x as x goes from -1 to 1
  for (const x of [-1, -0.5, 0, 0.5, 1]) {
    expectClose(`e^-x at ${x}`, blerp(-1, x, -1,1, exp(1),exp(-1)), exp(-x))
    expectClose(`e^x at ${x}`,  blerp(-1, x, -1,1, exp(-1),exp(1)), exp(x))
  }
})

test('concavity -2 is hyperbolic: the reciprocal is linear', () => {
  expectClose('1/blerp(-2, 5, 0,10, 100,1)', 1/blerp(-2, 5, 0,10, 100,1), (1/100 + 1/1)/2)
})

test('negative concavity sags below the straight line, positive bulges above it', () => {
  for (const [A, B] of [[100, 5], [5, 100]]) {
    for (const x of [1, 5, 9]) {
      const [sag, straight, bulge] = [-0.75, 0, 0.75].map(c => blerp(c, x, 0,10, A,B))
      expectThat(`${A} to ${B} at ${x}/10 with concavity -0.75, 0, 0.75`,
        sag < straight && straight < bulge, 'increasing', [sag, straight, bulge])
    }
  }
})

// Only up to 20-fold price ranges because past that the original loses precision. Like
// going from 3 to 4000 with h=4 it ends at 3999.98. The first qual above covers that.
test('agrees with the original blerp, where h = -1-concavity', () => {
  for (const c of [-5, -2, -1.5, -1, -0.999, -0.5, 0, 0.5, 2]) {
    for (const [A, B] of [[100, 5], [5, 100], [1, 1.01], [3, 40]]) {
      for (const x of [-7, -6.5, 0, 11, 13]) {
        expectClose(`blerp(${c}, ${x}, -7,13, ${A},${B})`,
          blerp(c, x, -7,13, A,B), blerp2022(-1-c, x, -7,13, A,B), 1e-7)
      }
    }
  }
})

test('the price holds still before the start and after the end', () => {
  for (const c of [-0.75, 0, 1]) {
    expectClose(`concavity ${c}, before`, blerp(c, -99, 0,10, 100,0), 100)
    expectClose(`concavity ${c}, after`,  blerp(c,  99, 0,10, 100,0), 0)
  }
})

/* --------------------------------- values --------------------------------- */

test('units are anything non-numeric before/after the number', () => {
  const units = s => {
    const { upre, vini, upost } = clau({ vini: s, vfin: s.replace(/\d[\d.]*/, '7777') })
    return [upre, vini, upost]
  }
  expect('$98.37',      units('$98.37'),      ['$', 98.37, ''])
  expect('98 yootles',  units('98 yootles'),  ['', 98, ' yootles'])
  expect('EUR 5/slice', units('EUR 5/slice'), ['EUR ', 5, '/slice'])
  expect('Rs. 500',     units('Rs. 500'),     ['Rs. ', 500, ''])
  expect('98',          units('98'),          ['', 98, ''])
  expect('98.',         units('98.'),         ['', 98, ''])
})

test('a value that can be read two ways crashes', () => {
  expectCrash('is "-$5" negative 5 dollars or 5 negative dollars?', () => clau({ vini: '-$5' }), 'vini')
  expectCrash('is "−5", with a typographic minus sign, -5 or 5 minuses?', () => clau({ vini: '−5' }), 'vini')
  expectCrash('is "Rs.500" 500 rupees or half a rupee?', () => clau({ vini: 'Rs.500' }), 'vini')
  expectCrash('"$.50" looks the same as that',           () => clau({ vini: '$.50' }), 'vini')
})

test('a value that is not exactly one number crashes', () => {
  for (const s of ['', '$', 'free', '$1,000', '5-10', '1e3', '1.2.3', '$5 for 2']) {
    expectCrash(`start value "${s}"`, () => clau({ vini: s }), 'vini')
    expectCrash(`end value "${s}"`,   () => clau({ vfin: s }), 'vfin')
  }
})

test('start and end value must have the same units', () => {
  for (const s of ['0', '€0', '$0 ', ' $0', '$0/slice']) {
    expectCrash(`$100 to "${s}"`, () => clau({ vfin: s }), 'vfin', 'vini')
  }
})

test('start and end value must differ', () => {
  expectCrash('$5 to $5.00', () => clau({ vini: '$5', vfin: '$5.00' }), 'vfin', 'vini')
})

test('negative values work when linear and otherwise crash', () => {
  expect('$10 to $-10, concavity 0, halfway',
    clau({ vini: '$10', vfin: '$-10', concavity: '0' }).value(1001800), 0)
  expectCrash('$10 to $-10, concavity -0.5',
    () => clau({ vini: '$10', vfin: '$-10', concavity: '-0.5' }), 'vfin', 'concavity')
  expectCrash('$-10 to $10, concavity -0.5',
    () => clau({ vini: '$-10', vfin: '$10', concavity: '-0.5' }), 'vini', 'concavity')
})

test('an exponential or hyperbola never reaches zero so asking for that crashes', () => {
  for (const concavity of ['-1', '-2']) {
    expectCrash(`$100 to $0, concavity ${concavity}`,
      () => clau({ concavity }), 'concavity', 'vfin')
    expectCrash(`$0 to $100, concavity ${concavity}`,
      () => clau({ vini: '$0', vfin: '$100', concavity }), 'concavity', 'vini')
  }
})

test('concavity has to be a number', () => {
  for (const concavity of ['', 'linear', '-', '1e3', '0x1']) {
    expectCrash(`concavity "${concavity}"`, () => clau({ concavity }), 'concavity')
  }
})

test('a concavity so extreme that the math blows up crashes', () => {
  for (const concavity of ['500', '-500', '-1.00000000000001']) {
    expectCrash(`$100 to $5, concavity ${concavity}`,
      () => clau({ vfin: '$5', concavity }), 'concavity')
  }
})

/* ----------------------------- decimal places ----------------------------- */

test('the example from the original sketch: $98.3724', () => {
  // A week from $100 to $0 in a straight line, 2h44m04s in
  const c = clau({ tini: '0', tfin: `${WEEK}`, concavity: '0' })
  expect('$100 to $0 over a week, linear, after 9844 seconds', c.price(9844), '$98.3724')
})

test('the price as shown moves every second, with no more decimals than that takes', () => {
  for (const [vini, vfin] of [['$100', '$0'], ['$0', '$100'], ['€20', '€5'], ['1', '1000000'], ['$6', '$0']]) {
    for (const concavity of ['-0.9', '-0.75', '-0.5', '0', '1', '2']) {
      for (const span of [60, 10000, WEEK]) {
        const c = clau({ vini, vfin, concavity, tini: zstamp(0), tfin: zstamp(span) })
        const spots = Array.from({ length: 499 }, (_, i) => Math.floor(i * span/499))
        for (const t of [...spots, span-3, span-2, span-1]) {
          const replicata = `${vini} to ${vfin}, concavity ${concavity}, ${span}s, at ${t}s`
          const [now, next] = [c.price(t), c.price(t+1)]
          const [a, b] = [now, next].map(price => +price.replace(/[^\d.]/g, ''))
          expectThat(replicata, Math.sign(b - a) === Math.sign(c.vfin - c.vini),
            'closer to the end value a second later', [now, next])
          const places = (now.split('.')[1] ?? '').length
          const delta = Math.min(abs(c.value(t+1) - c.value(t)), abs(c.value(t) - c.value(t-1)))
          expectThat(replicata, places === 0 || delta < 0.99999999 * 10 ** (1 - places),
            'no superfluous decimal places', [now, next])
        }
      }
    }
  }
})

test('a price that takes hundreds of decimal places to see it move still shows up', () => {
  const c = clau({ concavity: '-0.98' })
  expectThat('$100 to $0 over an hour, concavity -0.98, a second before the end',
    c.price(c.tfin - 1).startsWith('$0.000'), 'something like $0.000', c.price(c.tfin - 1))
})

test('never shows fewer decimal places than were typed', () => {
  const c = clau({ vini: '$1.50', vfin: '$0' })
  expect('$1.50 before the start', c.price(0), '$1.50')
  expect('$1.50 to $0 at the end', c.price(2000000), '$0.00')
  expect('$2 to $0.00 before the start', clau({ vini: '$2', vfin: '$0.00' }).price(0), '$2.00')
})

test('there is no such thing as negative zero', () => {
  const c = clau({ tini: zstamp(0), tfin: zstamp(300), vini: '$5', vfin: '$-1', concavity: '0' })
  expect('$5 to $-1 over 5 minutes, 4:09 to 4:11 into it', [249, 250, 251].map(t => c.price(t)),
    ['$0.02', '$0.00', '$-0.02'])
})

test('the price is the units wrapped around the number', () => {
  const c = clau({ vini: 'EUR 100/slice', vfin: 'EUR 0/slice', concavity: '0' })
  expect('halfway from EUR 100/slice to EUR 0/slice', c.price(1001800), 'EUR 50.00/slice')
  expect('just the number', c.number(1001800), '50.00')
})

test('at rest the price has only as many decimal places as were typed', () => {
  expect('$100 to $0 before the start', clau({}).price(0), '$100')
  expect('$100 to $0 after the end',    clau({}).price(2000000), '$0')
})

/* ---------------------------------- times --------------------------------- */

test('times are real numbers, so this subsumes hyperlerp', () => {
  const c = clau({ tini: '-1', tfin: '1', vini: '1.0000', vfin: '100.0000', concavity: '-1' })
  expect('1 to 100 exponentially as x goes from -1 to 1, at x=0',   c.price(0),   '10.0000')
  expect('1 to 100 exponentially as x goes from -1 to 1, at x=0.5', c.price(0.5), '31.6228')
})

test('datetimes in the URL are Zulu and mean unixtimes', () => {
  const c = clau({ tini: '2021-12-30T13:15Z', tfin: '2021-12-30T13:15:37Z' })
  expect('tini=2021-12-30T13:15Z',    c.tini, 1640870100)
  expect('tfin=2021-12-30T13:15:37Z', c.tfin, 1640870137)
})

test('times are shown the way they were given', () => {
  process.env.TZ = 'America/New_York'
  const [tini, tfin] = ['2021-12-30T13:15Z', '2021-12-30T14:15Z']
  expect('datetimes', clau({ tini, tfin }).when(1640870137), '2021-12-30 08:15:37')
  expect('raw numbers', clau({ tini: '0', tfin: '10' }).when(10/3), '3.33')
})

// Everyone who typed 1300, meaning 1pm, got a clauction that started in 1970. In the Netherlands
// they type 13.00. So it's the number that's most likely the mistake.
test('a datetime and a raw number do not go together', () => {
  const [tini, tfin] = ['2021-12-30T13:15Z', '2021-12-30T14:15Z']
  expectCrash('1300 to a datetime', () => clau({ tini: '1300', tfin }), 'tini', 'tfin')
  expectCrash('a datetime to 14.00', () => clau({ tini, tfin: '14.00' }), 'tfin', 'tini')
  expectCrash('won at 1330',        () => clau({ tini, tfin, twon: '1330' }), 'twon')
  // The other way around is what you get if you hit the buzzer
  expect('0 to 10, won at a datetime', clau({ tini: '0', tfin: '10', twon: tini }).twon, 1640870100)
})

test('what y is when x is what', () => {
  // By hand: 1 + 99/4, 100**(1/4), and 1/(1 - 0.99/4)
  for (const [concavity, y] of [['0', '25.75'], ['-1', '3.16'], ['-2', '1.329']]) {
    const c = clau({ tini: '0', tfin: '10', vini: '1', vfin: '100', concavity })
    expect(`1 to 100 as x goes from 0 to 10, concavity ${concavity}, x = 2.5`,
      [c.when(2.5), c.price(2.5)], ['2.50', y])
  }
})

test('pointing at the curve gets you to all the round numbers', () => {
  const PIXELS = 160 // the curve is wider than that, except on a phone that's zoomed in
  const spots = (a, b, n) => Array.from({ length: n+1 }, (_, i) => blerp(0, i, 0,n, a,b))
  for (const [tini, tfin, step] of [['0', '1', 0.05], ['0', '10', 0.5], ['0', '50', 2],
    ['0', '1000', 50], ['1990', '2020', 1], ['0', '1000000', 50000],
    ['2021-12-30T13:00Z', '2021-12-30T14:00Z', 60], ['2021-12-30T13:00Z', '2021-12-31T13:00Z', HOUR]]) {
    const c = clau({ tini, tfin })
    const seen = new Set(spots(c.tini, c.tfin, PIXELS).map(t => c.when(c.snap(t))))
    const round = Array.from({ length: 21 }, (_, i) => c.when(c.tini + i*step))
    expect(`${tini} to ${tfin}; which of the first 20 multiples of ${step} can't you get to?`,
      round.filter(s => !seen.has(s)), [])
  }
})

test('round times are round where you are, even where half past is on the hour in Zulu', () => {
  process.env.TZ = 'Asia/Kolkata'
  const c = clau({ tini: '2021-12-29T18:30Z', tfin: '2022-01-05T18:30Z' }) // midnight to midnight
  expect('point at the start of a week in India and 3 hours after that, more or less',
    [0, 100, 3*HOUR + 100].map(s => c.when(c.snap(c.tini + s))),
    ['2021-12-30 00:00:00', '2021-12-30 00:00:00', '2021-12-30 03:00:00'])
})

test('pointing at the curve never gets you to a fraction of a second', () => {
  const c = clau({ tini: '2021-12-30T13:15Z', tfin: '2021-12-30T13:16Z' })
  expect('a clauction that lasts a minute, 37.4 seconds in', c.snap(1640870137.4), 1640870137)
})

test('the hand of the clock only moves from the start to the end', () => {
  const c = clau({ tini: '5', tfin: '9' })
  expect('5 to 9 at 1, 7, and 99', [1, 7, 99].map(c.hand), [5, 7, 9])
})

test('a time that is neither a real number nor a datetime crashes', () => {
  for (const s of ['', 'noon', '12:00', '1e9', '2026-12-25', '2026-12-25 12:00', // no Z
                   '2026-02-31T12:00Z', '2026-13-01T12:00Z', '2026-12-25T24:01Z']) {
    expectCrash(`tini="${s}"`, () => clau({ tini: s }), 'tini')
    expectCrash(`tfin="${s}"`, () => clau({ tfin: s }), 'tfin')
    expectCrash(`twon="${s}"`, () => clau({ twon: s }), 'twon')
  }
})

test('a local time in the URL crashes and tells you what it is in Zulu', () => {
  process.env.TZ = 'America/New_York'
  let oops = ''
  try { clau({ tini: '2021-12-30 08:15' }) } catch (e) { oops = e.message }
  expectThat('?tini=2021-12-30 08:15 in New York', oops.includes('2021-12-30T13:15Z'),
    'something with 2021-12-30T13:15Z in it', oops)
})

// Most likely someone changed "won at" to 08:00 and meant 8pm
test('there is no winning it before the start', () => {
  const [tini, tfin] = ['2021-12-30T13:15Z', '2021-12-30T14:15Z']
  expectCrash('starts at 13:15, bee won at 13:14', () =>
    clau({ tini, tfin, hero: 'bee', twon: '2021-12-30T13:14Z' }), 'twon')
  expect('starts at 13:15, it is 13:14, and no one has won; price?',
    clau({ tini, tfin, twon: '2021-12-30T13:14Z' }).price(1640870040), '$100')
  expect('bee won right at the start; when?', clau({ tini, tfin, hero: 'bee', twon: tini }).twon, 1640870100)
})

test('the end has to come after the start', () => {
  expectCrash('start = end', () => clau({ tini: '5', tfin: '5' }), 'tfin')
  expectCrash('start > end', () => clau({ tini: '6', tfin: '5' }), 'tfin')
})

test('fields show local time, the URL has Zulu time, and nothing is lost in translation', () => {
  const zones = { 'America/Los_Angeles': ['2026-12-25 12:03', '2026-12-25 12:03:59'],
                  'Europe/Amsterdam':    ['2026-12-25 21:03', '2026-12-25 21:03:59'],
                  'Asia/Kolkata':        ['2026-12-26 01:33', '2026-12-26 01:33:59'] }
  for (const [zone, [minutes, seconds]] of Object.entries(zones)) {
    process.env.TZ = zone
    expect(`20:03Z in ${zone}`,        local('2026-12-25T20:03Z'), minutes)
    expect(`20:03:59Z in ${zone}`,     local('2026-12-25T20:03:59Z'), seconds)
    expect(`${minutes} in ${zone}`,    zulu(minutes), '2026-12-25T20:03Z')
    expect(`${seconds} in ${zone}`,    zulu(seconds), '2026-12-25T20:03:59Z')
  }
})

test('raw numbers, half-typed datetimes, and garbage are left exactly as typed', () => {
  process.env.TZ = 'America/Los_Angeles'
  for (const s of ['', '0', '-1.5', '1640870137', 'garbage', '2026-12-25', '2026-12-25 12:0',
                   ' 2026-12-25 12:00', '2026-12-25 12:00 ']) {
    expect(`zulu("${s}")`, zulu(s), s)
    expect(`local("${s}")`, local(s), s)
  }
})

test('datetimes that do not exist are not quietly turned into ones that do', () => {
  process.env.TZ = 'America/Los_Angeles'
  for (const s of ['2026-02-31 12:00', '2026-13-01 12:00', '2026-12-25 25:00',
                   '2026-03-08 02:30']) { // clocks jump from 2am to 3am
    expect(`zulu("${s}")`, zulu(s), s)
  }
  for (const s of ['2026-02-31T12:00Z', '2026-13-01T12:00Z', '2026-12-25T24:01Z']) {
    expect(`local("${s}")`, local(s), s)
  }
})

test('a clock on the wall shows local time', () => {
  for (const [zone, hours] of [['America/New_York', 8], ['Europe/Amsterdam', 14]]) {
    process.env.TZ = zone
    const day = Date.UTC(2021, 11, 30) / 1000
    expect(`2021-12-30T13:00Z in ${zone}, in hours since midnight`,
      (wall(day + 13*HOUR) - day) / HOUR, hours)
  }
})

test('amounts of time look like 3d 2h 1m 59s, with thin spaces', () => {
  const thin = s => s.replaceAll(' ', '\u2009')
  expect('all sorts of units', dhms(3*DAY + 2*HOUR + 60 + 59), thin('3d 2h 1m 59s'))
  expect('an hour',            dhms(HOUR),     thin('1h 0m 0s'))
  expect('a day less a bit',   dhms(DAY - 1),  thin('23h 59m 59s'))
  expect('59.9 seconds',       dhms(59.9),     '59s')
  expect('0 seconds',          dhms(0),        '0s')
  expect('100 days',           dhms(100*DAY),  thin('100d 0h 0m 0s'))
})

// The number, how far it is to the next one, and what should be on the dial. There's room for 4
// characters at full size.
test('prices on the dial are as short as they can be without looking the same', () => {
  for (const [x, delta, s] of [[100, 9.1, '100'], [90.9, 9.1, '91'], [9.09, 9.1, '9.1'], [0.342, 1, '0.34'],
    [0, 9.1, '0'], [-5, 1, '-5'], [99.8182, 0.18, '99.8'], [0.2436, 0.0064, '0.244'],
    [1000, 9.1, '1K'], [1090.9, 9.1, '1091'], [4545.5, 454.5, '4.5K'], [45454.5, 9091, '45K'],
    [909091, 90909, '909K'], [1000000, 90909, '1M']]) {
    expect(`${x}, with the next one ${delta} away`, terse(x, delta), s)
  }
})

/* ----------------------------------- URL ---------------------------------- */

test('any params survive the trip through the URL', () => {
  const nasty = { ...base, hero: 'a&b=c+d #1 100% "é" ☃ ?x=y', vini: '$100/slice' }
  expect(`the query string ${query(nasty)}`,
    unquery(new URL('https://example.com/' + query(nasty)).search), nasty)
})

test('a parameter that is in the URL twice crashes rather than one of them being ignored', () => {
  for (const s of ['vini=$100', 'tini=1', 'concavity=0']) {
    const q = `${query(base)}&${s}`
    expectCrash(q, () => clauction(unquery(q)), s.split('=')[0])
  }
})

test('a parameter that is missing from the URL crashes', () => {
  for (const q of ['?tfin=1003600&vini=$100&vfin=$0&concavity=0&hero=',
                   '?tini=1000000&tfin=1003600&vini=$100&vfin=$0&concavity=0']) {
    expectCrash(q, () => clauction({ twon: '1000000', ...unquery(q) }))
  }
})

// Chats do that to links. If you don't notice then you're looking at some other clauction.
test('no matter where a link gets cut off, that crashes, unless it is in the name', () => {
  const live = { ...defaults(1640870137) }
  for (const params of [live, { ...live, hero: 'bee', twon: '2021-12-30T13:22:59Z' }]) {
    const whole = query(params)
    for (let n = 1; n < whole.length; n++) {
      const cut = unquery(whole.slice(0, n))
      try { clauction({ twon: '2021-12-30T13:25:00Z', ...cut }) } catch { continue }
      expect(`${whole.slice(0, n)} instead of ${whole}`, { ...cut, hero: '' }, { ...params, hero: '' })
    }
  }
})

test('the URL is readable: dollar signs and colons are not mangled', () => {
  const q = query({ ...base, tini: '2026-12-25T20:03Z' })
  expectThat('query string for $100 at 2026-12-25T20:03Z',
    q.includes('$100') && q.includes('T20:03Z'), 'contains $100 and T20:03Z', q)
})

test('unknown params crash rather than being ignored', () => {
  expectCrash('?vstart=$100', () => clau({ vstart: '$100' }))
  expectCrash('?toString=1',  () => clau({ toString: '1' })) // every object has one of those
})

/* -------------------------------- defaults -------------------------------- */

test('a fresh clauction is already running, hits $10 by halfway, and ends at $0', () => {
  const now = 1640870137
  const c = clauction({ ...defaults(now), twon: zstamp(now) })
  expectThat('fresh clauction', c.tini <= now && now < c.tfin, 'has started, not ended', c)
  expectThat('fresh clauction at halftime', c.value((c.tini + c.tfin)/2) <= 10,
    'at most 10', c.value((c.tini + c.tfin)/2))
  expect('fresh clauction at the end', c.price(c.tfin), '$0')
  expect('has a fresh clauction been won?', 'twon' in defaults(now), false)
})
