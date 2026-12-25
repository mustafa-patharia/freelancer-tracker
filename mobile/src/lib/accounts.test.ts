// @ts-ignore Bun provides this module and the app scaffold omits Bun's type declarations.
import { expect, test } from 'bun:test';
import { CURRENCIES } from '../../../src/domain';
import { currencyOptions, startCurrency } from './accounts';

const held = [{ currency: 'AED' }, { currency: 'INR' }, { currency: 'INR' }] as const;
const values = (options: { value: string }[]) => options.map(option => option.value);

test('only currencies with an account are offered, plus any already on the record', () => {
  expect(values(currencyOptions(held))).toEqual(['INR', 'AED']);
  expect(values(currencyOptions(held, 'USD', null, ''))).toEqual(['INR', 'AED', 'USD']);
  expect(values(currencyOptions([]))).toEqual([...CURRENCIES]);
});

test('a new record starts in the default currency only when an account has it', () => {
  expect(startCurrency(held, 'INR')).toBe('INR');
  expect(startCurrency(held, 'USD')).toBe('AED');
  expect(startCurrency([], 'USD')).toBe('USD');
});
