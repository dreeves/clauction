// The pure part of Clauction: the math and the notation. Nothing here touches the web page.
//
// Vocabulary, mostly from the original sketch of 2022-01-15:
//   tini, tfin   start time and end time
//   vini, vfin   start value and end value, i.e., the prices
//   upre, upost  the units: anything non-numeric before/after the number in a value
//   concavity    0 is a straight line, negative sags below it, positive bulges
//                above it. In particular, -1 is exponential and -2 is hyperbolic.
//   hero         the winner's name
//   twon         the time it was won. A clauction doesn't have one till someone buzzes in.
//   params       all of those (minus units) as strings, just as they are in the URL
//   Zulu         UTC, as in "2026-12-25T20:03Z". Datetimes are Zulu in the URL, so that a
//                link means the same thing in every time zone. On the page they're local.

/* ---------------------------------- math ---------------------------------- */

// Interpolate: go from A to B as x goes from a to b (and stay put outside of that).
// It's a lerp (linear interpolation) in disguise: raise A and B to a power p, lerp that, undo
// the power.
// Aka the weighted power mean of A and B, where p = 1 + concavity:
//   p =  1 is the arithmetic mean so the interpolation is linear
//   p =  0 is the geometric  mean so the interpolation is exponential
//   p = -1 is the harmonic   mean so the interpolation is hyperbolic
// (The original sketch had a hyperbolicness parameter, h, which is -p.)
export function blerp(concavity, x, a,b, A,B) {
  const s = Math.min(1, Math.max(0, (x-a)/(b-a))) // fraction of the way from a to b
  const p = 1 + concavity
  return p === 0 ? A**(1-s) * B**s : ((1-s)*A**p + s*B**p)**(1/p)
}

// How many decimal places it takes to see a change of size delta. The 1e-9 is so a
// change of exactly one cent, give or take floating point noise, takes exactly 2.
// (A change of 0 takes 0 decimal places. And 100 is as many as toFixed can do.)
export const places = delta => delta === 0 ? 0 :
  Math.min(100, Math.max(0, Math.ceil(-Math.log10(Math.abs(delta)) - 1e-9)))

/* -------------------------------- notation -------------------------------- */

// In a value, the units before the number can't end with a dot or have a minus sign in them, be
// it a hyphen or a typographic one, because then who knows how much "Rs.500" or "-$5" is
const REAL  = /^-?(?:\d+\.?\d*|\.\d+)$/
const VALUE = /^((?:[^\d−-]*[^\d.−-])?)(-?\d+\.?\d*)(\D*)$/
const LOCAL = /^\d{4}-\d\d-\d\d \d\d:\d\d(?::\d\d)?$/
const ZULU  = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?Z$/

// Unixtime to Zulu, to the second or, with n=16 characters, to the minute
export const zstamp = (t, n=19) => new Date(1000*t).toISOString().slice(0, n) + 'Z'

// Datetime string to the arguments that Date and Date.UTC want
function ymdhms(s) {
  const [y, m, ...rest] = s.match(/\d+/g)
  return [y, m-1, ...rest]
}

// Zulu to unixtime
const unixtime = z => Date.UTC(...ymdhms(z)) / 1000

// Whether something's a Zulu datetime, and one that exists. JavaScript would otherwise
// helpfully turn February 31st into March 3rd.
const isZulu = s => ZULU.test(s) && zstamp(unixtime(s), s.length-1) === s

// What the clocks on the wall say at unixtime t. Or rather, the unixtime when a Zulu clock
// says that, so it can be treated like any other unixtime.
export const wall = t => t - 60 * new Date(1000*t).getTimezoneOffset()

// Translate a datetime from Zulu to local time and leave any other string alone
export const local = z => !isZulu(z) ? z :
  zstamp(wall(unixtime(z)), z.length-1).slice(0, -1).replace('T', ' ')

// Translate a datetime from local time to Zulu and leave any other string alone, including
// datetimes that don't exist. (Local times that happen twice, when the clocks get turned
// back, are taken to be the first of the two.)
export const zulu = s => s.replace(LOCAL, () => {
  const z = zstamp(new Date(...ymdhms(s)) / 1000, s.length)
  return local(z) === s ? z : s
})

// Seconds to an amount of time like 3d 2h 1m 59s, with thin spaces. It starts with the first unit
// that there's any of, so an hour is 1h 0m 0s and no time at all is 0s.
export const dhms = s => [[s/86400, 'd'], [s/3600 % 24, 'h'], [s/60 % 60, 'm'], [s % 60, 's']]
  .map(([x, unit]) => Math.floor(x) + unit).join('\u2009').replace(/^(0[dhm]\u2009)+/, '')

// Abbreviate a number, like 0.34, 7.2, 123, 45K. Two digits is enough or, if there's another
// number that's delta away, as many as it takes to tell them apart. If it's shorter without the
// K then there's no K, so it's 4.5K but 1091 and not 1.091K.
export function terse(x, delta) {
  const unit = 1000 ** Math.max(0, Math.floor(Math.log10(Math.abs(x)) / 3)) // 1, 1K, 1M, ...
  const least = Math.min(Math.abs(delta), Math.abs(x) / 10)
  const compact = { notation: 'compact', maximumFractionDigits: places(least / unit) }
  return [x.toLocaleString('en', compact), x.toFixed(places(least))]
    .sort((a, b) => a.length - b.length)[0]
}

// The query string for the given params. URLSearchParams would do this too but would
// turn $100 into %24100 and people will want to read and edit these.
// The winner's name goes last. That way, wherever a link gets cut off, there's a parameter
// missing, which is a mistake, or else all that's missing is a piece of the name.
const encode = s => encodeURI(s).replace(/[&+#=]/g, encodeURIComponent)
export const query = params => '?' + Object.entries(params)
  .sort(([a], [b]) => (a === 'hero') - (b === 'hero'))
  .map(kv => kv.map(encode).join('=')).join('&')

// And back. If a parameter is in there twice then you get both, strung together. That makes no
// sense as a time or a number so it gets complained about like any other typo.
export function unquery(search) {
  const q = new URLSearchParams(search)
  return Object.fromEntries([...q.keys()].map(k => [k, q.getAll(k).join(' & ')]))
}

/* -------------------------------- clauctions ------------------------------ */

// What you get if there's nothing in the URL: $100 to $0 over an hour starting this minute.
// Concavity -0.7 means it's down to $10 by halftime and takes it slow after that.
export const defaults = now => ({
  tini: zstamp(now, 16),
  tfin: zstamp(now + 3600, 16),
  vini: '$100',
  vfin: '$0',
  concavity: '-0.7',
  hero: '',
})
const PARAMS = [...Object.keys(defaults(0)), 'twon'] // no twon by default: no one's won yet

// Crash unless something's true, with a message for the user and which fields to blame,
// starting with the one that the message should be next to
function insist(truth, message, ...fields) {
  if (!truth) throw Object.assign(new Error(message), { fields })
}

// Quote what someone typed, but so that they can see it if there's a space at either end
const quote = s => `“${s.replace(/^\s|\s$/g, '␣')}”`

function parseTime(field, s) {
  // Error when there's a local time in the URL, most likely because someone edited it by
  // hand. Say how to write that time in a URL.
  insist(zulu(s) === s, `ERROR 1549: In nexu hoc tempus ita scribitur: ${zulu(s)}`, field)

  // Error when a time makes no sense or doesn't exist, like February 31st, with examples
  // of ones that do, both am, so it's clear that there has to be a 0 in front of the 8, and pm,
  // each on its own line. Maybe say that 20:03 is 8:03pm because not everyone knows that. Plain
  // numbers are fine too, and so are seconds, but if you say so, with an example like 1000, then
  // people type 1300 when they mean 1pm.
  insist(isZulu(s) || REAL.test(s),
    `ERROR 1550: Tempus non intellegitur: ${quote(s)}. Exempla:\n2026-12-25 08:03\n2026-12-25 20:03`, field)
  return isZulu(s) ? unixtime(s) : +s
}

function parseValue(field, s) {
  const match = s.match(VALUE)
  // Error when a start/end value doesn't have exactly one number in it. Like none, or two,
  // as in "$100 for 2 pies". Or there's a comma, as in "$1,000" or, in most of Europe, "€0,50".
  // Or it's ambiguous, like "-$5" (instead of "$-5"), "$.50" (instead of "$0.50"), or "Rs.500"
  // (instead of "Rs. 500"). Say how to do it right, i.e., "One number, no commas, not “Rs.500 for
  // 2 pies” but like $1000.50 or Rs. 500 for two pies". In 80 characters or so, not counting what
  // they typed, or else it doesn't fit. (\xA0 is a space that's never a line break.)
  insist(match, `ERROR 1551: Unus numerus sine commatibus, non ${quote(s)} sed ut $1000.50 aut ` +
    'Rs.\xA0500 pro libis duobus', field)
  const [, upre, number, upost] = match
  return { upre, v: +number, upost, decimals: `${number}.`.split('.')[1].length }
}

function parseConcavity(field, s) {
  // Error when the concavity isn't a plain number, with examples of ones that are
  insist(REAL.test(s), `ERROR 1552: Concavitas non intellegitur: ${quote(s)}. Exempla: -0.7, 0, 1`, field)
  return +s
}

// Turn params (strings) into a clauction (numbers), or crash if they make no sense. There has
// to be a twon. Until someone wins, that's the current time.
// Besides the numbers there are these functions of time:
//   value(t)   the price as a number
//   number(t)  that, as shown to humans, with enough decimal places to see it change
//   price(t)   that, with units
//   when(t)    the time itself, as shown to humans
//   snap(t)    the roundest time that's about the same as t
//   hand(t)    where the hand of the clock is. It only moves from tini to tfin.
export function clauction(params) {
  const missing = PARAMS.filter(k => !(k in params))
  // Error when there's something missing from the URL, most likely because the link got cut
  // off, i.e., "This link is incomplete. Missing: vfin, concavity, hero"
  insist(missing.length === 0, `ERROR 1553: Nexus mancus est. Caret: ${missing.join(', ')}`)

  const alien = Object.keys(params).filter(k => !PARAMS.includes(k))
  // Error when the URL has a parameter in it that Clauction doesn't know about
  insist(alien.length === 0, `ERROR 1554: Parametrum ignotum: ${alien[0]}`)

  const tini = parseTime('tini', params.tini)
  const tfin = parseTime('tfin', params.tfin)
  const twon = parseTime('twon', params.twon)
  const ini = parseValue('vini', params.vini)
  const fin = parseValue('vfin', params.vfin)
  const concavity = parseConcavity('concavity', params.concavity)

  // Error when the start is a datetime and the end is a plain number or vice versa, with
  // an example of a datetime because most likely someone typed 1300, or 13.00 as the Dutch do,
  // and meant 1pm. (That's why the plain number is the first to blame.)
  insist(isZulu(params.tini) === isZulu(params.tfin), 'ERROR 1555: Initium et finis eiusdem generis ' +
    'esse debent: aut tempora, ut\n2026-12-25 20:03, aut numeri',
    ...['tini', 'tfin'].sort((a, b) => isZulu(params[a]) - isZulu(params[b])))

  // Error when it starts at a datetime but was won at a plain number, for the same reason,
  // i.e., "This has to be a time too, like 2026-12-25 20:03"
  insist(isZulu(params.twon) || !isZulu(params.tini),
    'ERROR 1556: Hic quoque tempus desideratur, ut\n2026-12-25 20:03', 'twon')

  // Error when it was won before it started, most likely because someone typed 08:00 and
  // meant 8pm. (If there's no name then twon can be just the current time.)
  insist(params.hero === '' || tini <= twon, 'ERROR 1557: Ante initium vinci non potest', 'twon')

  // Error when the end time isn't after the start time, most likely because someone typed
  // 01:00 and meant 1pm, i.e., "The end time has to be after the start time (1pm is 13:00)"
  insist(tini < tfin, 'ERROR 1558: Finis post initium esse debet (1pm = 13:00)', 'tfin')

  // Error when the start and end values have different units, like $100 and €0
  insist(ini.upre === fin.upre && ini.upost === fin.upost,
    `ERROR 1559: Mensurae discrepant: ${quote(params.vini)} et ${quote(params.vfin)}`, 'vfin', 'vini')

  // Error when the start and end values are the same so the price never changes
  insist(ini.v !== fin.v, 'ERROR 1600: Pretia initii et finis differre debent', 'vfin', 'vini')

  for (const [field, { v }] of [['vini', ini], ['vfin', fin]]) {
    // Error when a value is negative and the concavity isn't 0. (Curves that sag or
    // bulge involve powers and logs so only a straight line can go below zero.)
    insist(concavity === 0 || v >= 0,
      'ERROR 1601: Infra nihilum sola linea recta descendit: concavitas 0 esse debet', field, 'concavity')

    // Error when a value is zero and the concavity is -1 or less. (Exponentials and
    // hyperbolas get ever closer to zero without getting there.)
    insist(concavity > -1 || v > 0,
      'ERROR 1602: Curva tam cava ad nihilum numquam pervenit: concavitas maior quam -1 esse debet',
      'concavity', field)
  }

  const value = t => blerp(concavity, t, tini,tfin, ini.v,fin.v)

  // Error when the concavity is so extreme that the numbers overflow. (How extreme
  // depends on the prices, but dozens at least. Or it's -1.000000000001 or so, which isn't
  // extreme so much as extremely hard to tell from -1.)
  const hits = (t, v) => Math.abs(value(t) - v) <= 1e-6 * Math.abs(v)
  insist(hits(tini, ini.v) && hits(tfin, fin.v), 'ERROR 1603: Concavitas nimia', 'concavity')

  // Times are shown the way they were given: as datetimes or as plain numbers. For each of those,
  //   grain  is the smallest difference in time that matters: a second or, since plain numbers
  //          could be from 0 to 1, a thousandth of the way if that's less
  //   steps  is what times can be rounded to, like to the hour, from round to not so round
  //   shift  is what to add to a time to round it by the clocks on the wall. In India the hour
  //          strikes when it's half past in Zulu.
  const power = 10 ** Math.ceil(Math.log10(tfin - tini))
  const [when, grain, steps, shift] = isZulu(params.tini)
    ? [t => local(zstamp(t)), 1, [3600, 600, 60, 10, 1], wall(tini) - tini]
    : [t => t.toFixed(places(grain)), Math.min(1, (tfin - tini) / 1000),
       [1, 10, 100, 1000, 10000].map(k => power / k), 0]

  const decimals = Math.max(ini.decimals, fin.decimals) // how many places they were given with
  function number(t) {
    const [before, now, after] = [t-grain, t, t+grain].map(value)
    const delta = Math.min(Math.abs(now - before), Math.abs(after - now))
    return now.toFixed(Math.max(decimals, places(delta)))
      .replace(/^-(?=[0.]*$)/, '') // there's no such thing as negative zero
  }
  const price = t => ini.upre + number(t) + ini.upost

  // About the same means within a 300th of the way, or half a grain if that's more. As long as
  // the curve is more than 150 pixels wide, there's a pixel for every round time.
  const same = Math.max(grain / 2, (tfin - tini) / 300)
  const snap = t => steps.map(s => Math.round((t + shift) / s) * s - shift)
                         .find(u => Math.abs(u - t) <= same)
  const hand = t => Math.max(tini, Math.min(tfin, t))

  return { tini, tfin, twon, vini: ini.v, vfin: fin.v, upre: ini.upre, upost: ini.upost,
           decimals, value, number, price, when, snap, hand }
}
