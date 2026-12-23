import { phoneCountries } from './phone-countries';

export const countries = phoneCountries.map(([iso, name, dial, prefixes]) => ({ iso, name, dial, prefixes,
  flag: String.fromCodePoint(...[...iso].map(char => 0x1f1e6 + char.charCodeAt(0) - 65)),
}));
export type PhoneCountry = typeof countries[number];
export const defaultCountry = countries.find(country => country.iso === 'IN')!;
const preferred = ['IN', 'US', 'GB', 'RU', 'AU'];

export function splitPhone(value: string, fallback = defaultCountry) {
  const raw = value.trim();
  if (!raw.startsWith('+')) return { country: fallback, number: value };
  const digits = raw.slice(1).replace(/[\s().-]/g, '');
  const matches = countries.flatMap(country => country.prefixes.filter(prefix => digits.startsWith(prefix)).map(prefix => ({country, prefix})));
  matches.sort((a, b) => b.prefix.length - a.prefix.length ||
    Number(b.country.iso === fallback.iso) - Number(a.country.iso === fallback.iso) ||
    Number(preferred.includes(b.country.iso)) - Number(preferred.includes(a.country.iso)));
  const country = matches[0]?.country;
  return country ? { country, number: digits.slice(country.dial.length) } : { country: fallback, number: raw };
}

export function joinPhone(country: PhoneCountry, number: string) {
  const clean = number.trim().replace(/[\s().-]/g, '');
  if (!clean) return '';
  return clean.startsWith('+') ? clean : '+' + country.dial + clean;
}

export function websiteParts(value: string) {
  const match = value.match(/^https?:\/\//i);
  return { scheme: match?.[0].toLowerCase() ?? 'https://', address: value.slice(match?.[0].length ?? 0) };
}
export function joinWebsite(scheme: string, address: string) {
  const value = address.trim();
  if (!value) return '';
  const pasted = websiteParts(value);
  return pasted.address ? (/^https?:\/\//i.test(value) ? pasted.scheme : scheme) + pasted.address : '';
}
