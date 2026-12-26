// Draw all the PNGs: the icons, from icon.svg, and the picture for link previews, which
// is the actual page, zoomed in, and with windows in place of the forms.
// Rerun this with `npm run images` whenever any of that changes.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { open, closeAll, allGripes } from '../quals/open.mjs'

const [,, dir] = process.argv
assert(dir, 'usage: node images/draw.mjs DIRECTORY')

// How big, how much of that the icon takes up, and what's behind it. The ones that go on
// home screens have to be opaque and leave room for the corners getting cut off.
const SKY = JSON.parse(readFileSync(new URL('../clauction.webmanifest', import.meta.url))).background_color
const icons = [
  ['icon-96.png',   96, 1.00, 'transparent'],
  ['icon-180.png', 180, 0.80, SKY],
  ['icon-192.png', 192, 0.75, SKY],
  ['icon-512.png', 512, 0.75, SKY],
]

async function drawIcon([name, size, zoom, background]) {
  const page = await open('chromium', { width: size, height: size })
  await page.setContent(`<body style="margin:0; height:100vh; display:grid; place-items:center;
    background:${background}"><img src="images/icon.svg" style="width:${100*zoom}vw">`)
  await page.locator('img').evaluate(img => img.decode())
  await page.screenshot({ path: join(dir, name), omitBackground: true })
}

async function drawPreview() {
  // When it hits $3.14, for pie, and the clock in the title has its hands in a nice pose
  const page = await open('chromium', { width: 1200, height: 630, time: 1640870464,
    params: '?tini=2021-12-30T13:00:24Z&tfin=2021-12-30T13:32:24Z&vini=$100&vfin=$0&concavity=-0.7&hero=' })
  await page.evaluate(() => {
    const draw = (house, drawing) => document.querySelector(`#${house} .floor`).insertAdjacentHTML(
      'beforeend', `<svg class="shop" viewBox="0 0 300 184" preserveAspectRatio="xMidYMax">${drawing}</svg>`)
    const use = (id, transform) => `<use href="art.svg#${id}" transform="${transform}"/>`
    const windows = use('window', 'translate(88 100) scale(1.3)') + use('sill', 'translate(88 100) scale(1.3)') +
                    use('window', 'translate(212 100) scale(1.3)') + use('sill', 'translate(212 100) scale(1.3)')
    draw('terms', windows + use('pot', 'translate(150 184)'))
    draw('curve', windows + use('fiets', 'translate(150 184) scale(1.9)'))
  })
  await page.addStyleTag({ content: `
    :root { font-size: 17px; }
    h1 { font-size: 5rem; }
    header p { font-size: 1.6rem; }
    .floor > :not(.awning, .shop), .give, .timer, #new, footer p { display: none !important; }
    .shop { position: absolute; inset: 0; width: 100%; overflow: visible; }
    .tower { width: 19rem; }
    #klok .floor { display: block; padding: 0; }
    #terms .floor, #curve .floor { flex: none; height: 11.5rem; }
    *, ::before, ::after { transition: none !important; animation: none !important; }
    #vnow span::before, #vnow span::after { display: none; }
  `})
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: join(dir, 'preview.png') })
}

await Promise.all([...icons.map(drawIcon), drawPreview()])
await closeAll()
assert.deepEqual(allGripes(), [])
