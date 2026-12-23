// @ts-ignore Bun test runner provides this module outside Expo.
import { expect, test } from 'bun:test';
import { countries, defaultCountry, joinPhone, joinWebsite, splitPhone, websiteParts } from './contact';

test('phone country defaults, international paste, and clear',()=>{
  expect(defaultCountry.iso).toBe('IN');
  const uae=splitPhone('+971 50 123 4567');
  expect(uae.country.iso).toBe('AE');
  expect(uae.number).toBe('501234567');
  expect(joinPhone(uae.country,uae.number)).toBe('+971501234567');
  expect(joinPhone(defaultCountry,'')).toBe('');
  expect(splitPhone('9876543210').number).toBe('9876543210');
});
test('country prefixes preserve shared plan and unknown numbers',()=>{
  const canada=countries.find(c=>c.iso==='CA')!;
  expect(splitPhone('+14161234567',canada).country.iso).toBe('CA');
  const jamaica=splitPhone('+18761234567');
  expect(jamaica.country.iso).toBe('JM');
  expect(joinPhone(jamaica.country,jamaica.number)).toBe('+18761234567');
  expect(joinPhone(defaultCountry,'+9991234')).toBe('+9991234');
});
test('website prefix defaults to HTTPS, preserves explicit HTTP, handles pasted URL and clear',()=>{
  expect(websiteParts('')).toEqual({scheme:'https://',address:''});
  expect(joinWebsite('https://','example.com')).toBe('https://example.com');
  expect(joinWebsite('https://','https://example.com/path')).toBe('https://example.com/path');
  expect(joinWebsite('https://','http://example.com')).toBe('http://example.com');
  expect(joinWebsite('https://','')).toBe('');
});
