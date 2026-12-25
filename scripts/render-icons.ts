// Renders the launcher icons from the app mark: bun scripts/render-icons.ts (macOS, uses sips).
import { $ } from 'bun'
import { MARK_BACKGROUND, markBird } from '../mobile/src/lib/art'

const assets = `${import.meta.dir}/../mobile/assets/`
const wrap = (content: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${content}</svg>`
const background = `<rect width="1024" height="1024" fill="${MARK_BACKGROUND}"/>`
// Android tints the monochrome icon and keeps only its transparency, so each colour family becomes one opacity.
const monochrome = (xml: string) => xml.replace(/fill="#(..)(..)(..)"/g, (_, r, g, b) => {
  const [red, green, blue] = [r, g, b].map(value => parseInt(value, 16)) as [number, number, number]
  return `fill="#FFFFFF" fill-opacity="${green < 90 ? 1 : green - blue > 40 ? 0.7 : red > 250 ? 0.2 : 0.45}"`
})
// The adaptive icon keeps the bird inside the circle every launcher shape leaves visible.
const icons: [string, string, number][] = [
  ['icon', background + markBird(1.2), 1024],
  ['android-icon-foreground', markBird(0.86), 1024],
  ['android-icon-monochrome', monochrome(markBird(0.86)), 1024],
  ['splash-icon', markBird(1.2), 1024],
  ['favicon', background + markBird(1.3), 48],
]
for (const [name, content, size] of icons) {
  const svg = `${process.env.TMPDIR ?? '/tmp/'}${name}.svg`
  await Bun.write(svg, wrap(content))
  await $`sips -s format png --resampleWidth ${size} ${svg} --out ${assets}${name}.png`.quiet()
  await $`rm ${svg}`
}
