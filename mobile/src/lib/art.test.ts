// @ts-ignore Bun provides bun:test for tests.
import { expect, test } from 'bun:test'
import { emptyArt, importedArt, mark, onboardingArt } from './art'
import { bankPatterns, cashPattern } from './patterns'

test('every card pattern is valid SVG', () => {
  for (const xml of [...bankPatterns, cashPattern]) {
    expect(xml).not.toMatch(/undefined|NaN/)
    expect((xml.match(/<g /g) ?? []).length).toBe(11)
  }
})

test('every illustration is valid SVG in the app palette', () => {
  const palette = ['7E8C8A', '526462', '38504F', '243837', '1D2D2C', 'C9FA9B', 'B1FA63', '92D352', '73AC43', '558331', 'E2E2E2', 'D1D1D1', 'B0B0B0', 'FFFFFF', 'E7FCD5', '385A21']
  for (const { xml } of [...Object.values(emptyArt), ...Object.values(onboardingArt), importedArt, mark]) {
    expect(xml).not.toMatch(/undefined|NaN/)
    expect((xml.match(/<g[ >]/g) ?? []).length).toBe((xml.match(/<\/g>/g) ?? []).length)
    for (const [, colour] of xml.matchAll(/#([0-9A-Fa-f]{6})/g)) expect(palette).toContain(colour!.toUpperCase())
  }
})
