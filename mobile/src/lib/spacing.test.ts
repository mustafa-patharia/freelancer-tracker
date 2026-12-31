// @ts-ignore Bun provides its test module when running repository tests.
import { expect, test } from 'bun:test';
// @ts-ignore This filesystem API is only used by the Bun test runner.
import { readdirSync, readFileSync } from 'node:fs';

const src = new URL('../', import.meta.url);
/** Tailwind steps of 4 points: 0, 4, 8, 12, 16, 24, 32, 40, and 72 for text beside an icon. */
const GRID = ['0', '1', '2', '3', '4', '6', '8', '10', '14', '16', '18'];

const files = (readdirSync(src, { recursive: true }) as string[]).filter(file => file.endsWith('.tsx') && !file.startsWith('widgets/'))
  .map(file => ({ file, code: readFileSync(new URL(file.split('/').map(encodeURIComponent).join('/'), src), 'utf8') as string }));

test('padding, margin and gap stay on the 8-point grid', () => {
  const off: string[] = [];
  for (const { file, code } of files) {
    for (const [match, step] of code.matchAll(/(?<![\w-])-?(?:p|m)[xytblr]?-([\d.]+)(?![\w.\]-])|(?<![\w-])gap(?:-[xy])?-([\d.]+)(?![\w.\]-])/g).map(found => [found[0], found[1] ?? found[2]!] as const)) {
      if (!GRID.includes(step)) off.push(`${file}: ${match}`);
    }
  }
  expect(off).toEqual([]);
});

test('heights typed by hand are whole steps of 4', () => {
  expect(files.flatMap(({ file, code }) => [...code.matchAll(/(?<![\w-])(?:min-|max-)?(?:h|size)-\[([\d.]+)px\]/g)].filter(found => Number(found[1]) % 4).map(found => `${file}: ${found[0]}`))).toEqual([]);
});

test('every text comes from components/Text, so its line height is on the grid', () => {
  expect(files.filter(({ file, code }) => file !== 'components/Text.tsx' && /import \{[^}]*\bText\b[^}]*\} from 'react-native'/.test(code)).map(({ file }) => file)).toEqual([]);
});

test('the amount of a record in a list is a RowAmount', () => {
  expect(files.filter(({ file, code }) => file !== 'components/RowEnd.tsx' && /<ListGroup\.ItemSuffix>\s*(?:<View className="items-end[^>]*>)?\s*<Text/.test(code)).map(({ file }) => file)).toEqual([]);
});
