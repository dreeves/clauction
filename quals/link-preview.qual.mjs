// Quals for what a link to Clauction looks like in a chat, and for the icons in browser tabs,
// in bookmarks, and on home screens. All of that comes from the raw HTML and the files it
// points to, no JavaScript involved.
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { open, closeAll } from './open.mjs'
import { expect, expectThat } from './expect.mjs'

const SITE = 'https://dreeves.github.io/clauction/'
const read = path => readFileSync(new URL('../' + path, import.meta.url))
const html = read('index.html').toString()
const attr = (tag, name) => tag.match(new RegExp(`${name}="([^"]*)"`))?.[1]
const tags = kind => [...html.matchAll(new RegExp(`<${kind}\\s[^>]*>`, 'g'))].map(m => m[0])
const meta = key => tags('meta').filter(t => [attr(t, 'property'), attr(t, 'name')].includes(key))
                                .map(t => attr(t, 'content'))
const link = rel => tags('link').filter(t => attr(t, 'rel') === rel)
const pngSize = path => [read(path).readUInt32BE(16), read(path).readUInt32BE(20)]

test('every link preview has a title, a description, and a picture', () => {
  for (const key of ['og:title', 'og:description', 'og:image', 'og:image:alt', 'og:type',
                     'og:site_name', 'twitter:card', 'description', 'theme-color']) {
    expectThat(`meta tag for ${key}`, meta(key).length === 1 && meta(key)[0],
      'exactly one, not empty', meta(key))
  }
  expect('big picture', meta('twitter:card'), ['summary_large_image'])
  expect('both descriptions agree', meta('description'), meta('og:description'))
})

test('the picture exists, at an absolute URL, and is the size it says it is', () => {
  const [url] = meta('og:image')
  expectThat('og:image', url.startsWith(SITE), `starts with ${SITE}`, url)
  const size = [meta('og:image:width'), meta('og:image:height')].map(([s]) => +s)
  expect('actual size', pngSize(url.slice(SITE.length)), size)
  expect('the size everyone wants', size, [1200, 630])
})

// Sharing from Chrome on Android or Safari on iOS shares the canonical URL, if there is one,
// instead of what's in the address bar. Since the whole clauction is in the query string, a
// canonical URL would mean sharing a link to a different clauction. Same idea with og:url.
test('nothing claims that all clauctions are the same page', () => {
  expect('<link rel="canonical">', link('canonical'), [])
  expect('og:url', meta('og:url'), [])
})

test('all the icons exist', () => {
  expect('how many for browser tabs? (one SVG, one PNG)', link('icon').length, 2)
  for (const tag of [...link('icon'), ...link('apple-touch-icon')]) {
    expectThat(tag, read(attr(tag, 'href')).length > 0, 'a nonempty file', attr(tag, 'href'))
  }
  expect('icon for iPhone home screens', pngSize(attr(link('apple-touch-icon')[0], 'href')),
    [180, 180])
})

// Otherwise they're out of date, or drawing them doesn't work anymore. (Text looks slightly
// different on every kind of computer, hence the 1%.)
test('the pictures look like what you get if you draw them again', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'clauction-'))
  t.after(async () => { rmSync(dir, { recursive: true }); await closeAll() })
  execFileSync(process.execPath, ['images/draw.mjs', dir], { cwd: new URL('..', import.meta.url) })
  const page = await open('chromium')
  for (const name of readdirSync(dir)) {
    const pngs = [read(`images/${name}`), readFileSync(join(dir, name))].map(png => png.toString('base64'))
    const changed = await page.evaluate(async pngs => {
      const [before, after] = await Promise.all(pngs.map(async png => {
        const image = new Image()
        image.src = `data:image/png;base64,${png}`
        await image.decode()
        const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')
        pen.drawImage(image, 0, 0)
        return pen.getImageData(0, 0, image.width, image.height).data
      }))
      return before.filter((x, i) => Math.abs(x - after[i]) > 32).length / before.length
    }, pngs)
    expectThat(`npm run images; how much of ${name} changes?`, changed < 0.01, 'less than 1%', changed)
  }
})

test('the manifest is for this site and its icons are the size they say they are', () => {
  const path = attr(link('manifest')[0], 'href')
  const manifest = JSON.parse(read(path))
  const at = relative => new URL(relative, SITE + path).href.slice(SITE.length)
  expect('start_url', new URL(manifest.start_url, SITE + path).href, SITE)
  expectThat('which sizes are there?', ['192x192', '512x512'].every(size =>
    manifest.icons.some(({ sizes }) => sizes === size)), '192x192 and 512x512 at least', manifest.icons)
  for (const { src, sizes } of manifest.icons) {
    expect(src, pngSize(at(src)).join('x'), sizes)
  }
})

test('the browser and the splash screen are the same color as the sky', () => {
  const manifest = JSON.parse(read(attr(link('manifest')[0], 'href')))
  const [, sky] = read('clauction.css').toString().match(/--sky: *(#\w+);/)
  expect('theme-color, and theme_color and background_color in the manifest',
    [...meta('theme-color'), manifest.theme_color, manifest.background_color], [sky, sky, sky])
})
