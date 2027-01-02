// Renders the launcher icons from the app mark: bun scripts/render-icons.ts (macOS, uses sips).
import { $ } from 'bun'
import { mark, markCuts, markGround, markSilhouette } from '../mobile/src/lib/art'

const assets = `${import.meta.dir}/../mobile/assets/`
const wrap = (content: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${content}</svg>`
const centred = (scale: number, content: string) => `<g transform="translate(512 512) scale(${scale}) translate(-512 -512)">${content}</g>`
// A launcher shows the middle two thirds of an adaptive icon, so the mark is that size and its cuts and pattern run on to the edge.
const SHOWN = 2 / 3
const icons: [string, string, number][] = [
  ['icon', markGround() + markCuts(), 1024],
  ['android-icon-background', centred(SHOWN, markGround(1)), 1024],
  ['android-icon-foreground', centred(SHOWN, markCuts(undefined, undefined, 300)), 1024],
  ['android-icon-monochrome', centred(SHOWN, markCuts('#FFFFFF', '#FFFFFF', 300)), 1024],
  ['splash-icon', mark.xml.replace(/^<svg[^>]*>|<\/svg>$/g, ''), 1024],
  ['favicon', mark.xml.replace(/^<svg[^>]*>|<\/svg>$/g, ''), 48],
  ['notification-icon', centred(0.84, markSilhouette('#FFFFFF')), 96],
]
for (const [name, content, size] of icons) {
  const svg = `${process.env.TMPDIR ?? '/tmp/'}${name}.svg`
  await Bun.write(svg, wrap(content))
  await $`sips -s format png --resampleWidth ${size} ${svg} --out ${assets}${name}.png`.quiet()
  await $`rm ${svg}`
}
