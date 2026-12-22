import type { Currency } from './types'

/** Explicit allowlist: only payment instructions may leave the app. */
export function formatBankDetails(bank: {
  holder: string
  bank_name: string
  currency: Currency
  account_number?: string | null
  ifsc_swift?: string | null
  iban?: string | null
  upi_id?: string | null
}): string {
  const fields = [
    ['Account holder', bank.holder],
    ['Bank', bank.bank_name],
    ['Currency', bank.currency],
    ['Account number', bank.account_number],
    ['IFSC / SWIFT', bank.ifsc_swift],
    ['IBAN', bank.iban],
    ['UPI ID', bank.upi_id],
  ] as const
  return ['Bank details', ...fields.flatMap(([label, value]) =>
    value?.trim() ? [`${label}: ${value.trim().replace(/\s*\r?\n\s*/g, ' ')}`] : [],
  )].join('\n')
}
