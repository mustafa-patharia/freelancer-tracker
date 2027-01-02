import type { DbExecutor } from './db'

let lastTimestamp = 0
let sequence = 0

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length)
  const cryptoObj = (
    globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array } }
  ).crypto
  if (typeof cryptoObj?.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes)
    return bytes
  }
  for (let i = 0; i < length; i++) {
    bytes[i] = Math.floor(Math.random() * 256)
  }
  return bytes
}

export function uuidV7(): string {
  const now = Date.now()
  if (now === lastTimestamp) {
    sequence = (sequence + 1) & 0x0fff
  } else {
    lastTimestamp = now
    const rand = randomBytes(2)
    sequence = ((rand[0] << 8) | rand[1]) & 0x0fff
  }

  const bytes = randomBytes(16)
  // 48-bit big-endian Unix ms timestamp
  const ts = BigInt(now)
  bytes[0] = Number((ts >> 40n) & 0xffn)
  bytes[1] = Number((ts >> 32n) & 0xffn)
  bytes[2] = Number((ts >> 24n) & 0xffn)
  bytes[3] = Number((ts >> 16n) & 0xffn)
  bytes[4] = Number((ts >> 8n) & 0xffn)
  bytes[5] = Number(ts & 0xffn)

  // Version 7 (0111) + 12-bit monotonic sequence in rand_a
  bytes[6] = 0x70 | ((sequence >> 8) & 0x0f)
  bytes[7] = sequence & 0xff

  // Variant 10xx
  bytes[8] = (bytes[8] & 0x3f) | 0x80

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function nowIsoUtc(): string {
  return new Date().toISOString()
}

export type CodeTable = 'customers' | 'bank_accounts' | 'services' | 'invoices' | 'payments' | 'quotations' | 'catalog_items' | 'trade_orders'

export function nextCode(
  executor: DbExecutor,
  table: CodeTable,
  prefix: string,
  padWidth: number,
): string {
  const result = executor.execute<{ code: string }>(`SELECT code FROM ${table}`)
  let maxNumber = 0
  for (const row of result.rows._array) {
    if (!row.code.startsWith(prefix)) continue
    const parsed = Number.parseInt(row.code.slice(prefix.length), 10)
    if (Number.isFinite(parsed) && parsed > maxNumber) {
      maxNumber = parsed
    }
  }
  const next = String(maxNumber + 1)
  return `${prefix}${padWidth > 0 ? next.padStart(padWidth, '0') : next}`
}
