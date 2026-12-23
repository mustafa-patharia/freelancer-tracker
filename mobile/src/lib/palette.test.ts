// @ts-ignore Bun provides its test module when running repository tests.
import { expect, test } from 'bun:test';
// @ts-ignore This filesystem API is only used by the Bun test runner.
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../global.css', import.meta.url), 'utf8');
const anchors = {
  lime: '#B1FA63', ink: '#243837', orange: '#FE7733',
  violet: '#B2A1FF', silver: '#D1D1D1',
};
const shades = [100, 200, 300, 400, 500, 600, 700, 800, 900];
function color(family: string, shade: number) {
  const match = css.match(new RegExp(`--color-${family}-${shade}: (#[0-9A-Fa-f]{6});`));
  if (!match) throw new Error(`Missing palette shade: ${family}-${shade}`);
  return match[1].toUpperCase();
}
function luminance(hex: string) {
  return [0, 1, 2].map(i => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('all brand ramps use the supplied 500 anchors and descend from light to dark', () => {
  for (const [family, anchor] of Object.entries(anchors)) {
    expect(color(family, 500)).toBe(anchor);
    const values = shades.map(shade => luminance(color(family, shade)));
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeLessThan(values[i - 1]);
    expect(css).toContain(`--color-${family}: var(--color-${family}-500);`);
  }
  expect(color('snow', 500)).toBe('#FFFFFF');
});

test('theme anchor and surface combinations preserve readable contrast', () => {
  const ink = color('ink', 500), white = color('snow', 500);
  for (const family of ['lime', 'orange', 'violet', 'silver']) {
    expect(contrast(ink, color(family, 500))).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(ink, white)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(color('ink', 300), color('silver', 100))).toBeGreaterThanOrEqual(4.5);
  expect(contrast(color('ink', 200), white)).toBeGreaterThanOrEqual(3);
  expect(contrast(color('ink', 200), color('silver', 100))).toBeGreaterThanOrEqual(3);
});

test('tinted surfaces, semantic feedback and dark navigation use accessible shade pairs', () => {
  const pairs: [string, number, string, number][] = [
    ['ink', 500, 'lime', 600], ['ink', 500, 'orange', 400],
    ['ink', 500, 'lime', 200], ['ink', 500, 'orange', 200],
    ['ink', 500, 'violet', 100], ['ink', 500, 'violet', 200],
    ['ink', 500, 'violet', 300], ['violet', 900, 'violet', 300],
    ['ink', 300, 'silver', 200], ['silver', 300, 'ink', 500],
    ['snow', 500, 'ink', 400], ['orange', 300, 'ink', 500],
    ['lime', 900, 'lime', 100], ['lime', 900, 'lime', 200],
    ['lime', 900, 'silver', 100], ['lime', 900, 'snow', 500],
    ['orange', 900, 'orange', 100], ['orange', 900, 'orange', 200],
    ['orange', 800, 'snow', 500],
  ];
  for (const [fg, fs, bg, bs] of pairs) {
    expect(contrast(color(fg, fs), color(bg, bs))).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(color('ink', 500), color('lime', 500))).toBeGreaterThanOrEqual(4.5);
});

test('HeroUI states use the actual brand ramps', () => {
  const states = {
    accent: 'lime-500',
    'color-accent-hover': 'lime-600',
    'color-accent-soft': 'lime-100',
    'color-success-soft': 'lime-100',
    'color-success-soft-foreground': 'lime-900',
    'color-warning-soft': 'orange-100',
    'color-warning-soft-foreground': 'orange-900',
    segment: 'ink-500',
    'segment-foreground': 'snow-500',
    fill: 'silver-200',
    'fill-hover': 'silver-300',
    'field-border': 'ink-200',
    'color-field-border-focus': 'ink-500',
  };
  for (const [token, shade] of Object.entries(states)) {
    expect(css).toContain(`--${token}: var(--color-${shade});`);
  }
});
