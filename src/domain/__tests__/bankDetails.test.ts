// @ts-ignore Bun provides bun:test for unit tests.
import { expect, test } from 'bun:test'
import { formatBankDetails } from '../bankDetails'

test('share text contains payment instructions but excludes private financial data', () => {
  const bank = {
    holder: 'Example Holder', bank_name: 'Example Bank', currency: 'INR' as const,
    account_number: '00012345', ifsc_swift: 'ABCD0000001', iban: null,
    upi_id: 'example@upi', opening_balance: 725000, show_on_dashboard: 0,
    code: 'BNK-01', nickname: 'Private savings', balance: 653000,
  }
  expect(formatBankDetails(bank)).toBe([
    'Bank details', 'Account holder: Example Holder', 'Bank: Example Bank', 'Currency: INR',
    'Account number: 00012345', 'IFSC / SWIFT: ABCD0000001', 'UPI ID: example@upi',
  ].join('\n'))
})

test('share text supports international banks and skips blank optional fields', () => {
  expect(formatBankDetails({
    holder: '  Example Holder  ', bank_name: 'Example Bank', currency: 'AED',
    account_number: ' ', iban: 'AE 00 1234 5678', ifsc_swift: 'ABCD AE XX', upi_id: null,
  })).toBe([
    'Bank details', 'Account holder: Example Holder', 'Bank: Example Bank', 'Currency: AED',
    'IFSC / SWIFT: ABCD AE XX', 'IBAN: AE 00 1234 5678',
  ].join('\n'))
})
