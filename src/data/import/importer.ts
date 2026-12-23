import { CURRENCIES, type Currency } from '../../domain/types'
import { toMinorUnits } from '../../domain/money'
import type { DbClient } from '../db'
import { createRepositories } from '../repositories/index'
import { LEGACY_SETTING_NAMES, SETTING_NAMES, sheetByKey, TEMPLATE_SHEETS, type SheetKey, type TemplateColumn } from './template'
import type { RawRow, RawTables } from './workbook'

export interface ImportIssue {
  sheet: string
  row: number
  message: string
}

export interface SheetCount {
  key: SheetKey
  name: string
  /** Rows that will be (or were) added. */
  added: number
  /** Rows already in the app, left as they are. */
  existing: number
  /** Rows with a problem, listed in issues. */
  skipped: number
}

export interface ImportReport {
  counts: SheetCount[]
  issues: ImportIssue[]
}

type Clean = Record<string, string | number | string[] | null>
interface Entry { row: number; values: Clean }
type Entries = Partial<Record<SheetKey, Entry[]>>

// ---------- Cells ----------

const pad = (value: number) => String(value).padStart(2, '0')
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return `${year}-${pad(month)}-${pad(day)}`
}

/** Dates arrive as date cells, Excel serial numbers, or text in ISO or day-first order (as written in India and the Gulf). */
export function parseDate(value: unknown): string | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    // A date cell is local midnight; half a day of slack keeps time zones from moving it a day.
    const shifted = new Date(value.getTime() + 12 * 3600_000)
    return isoDate(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate())
  }
  if (typeof value === 'number' && value > 0) {
    const days = Math.floor(value)
    const date = new Date(Date.UTC(1899, 11, 30) + days * 86400_000)
    return isoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate())
  }
  const text = String(value ?? '').trim().toLowerCase()
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text)
  if (match) return isoDate(+match[1]!, +match[2]!, +match[3]!)
  match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text)
  if (match) return isoDate(+match[3]!, +match[2]!, +match[1]!)
  match = /^(\d{1,2})[\s-]([a-z]{3})[a-z]*[\s-,]*(\d{4})$/.exec(text)
  if (match && MONTHS.includes(match[2]!)) return isoDate(+match[3]!, MONTHS.indexOf(match[2]!) + 1, +match[1]!)
  return null
}

export function parseMonth(value: unknown): string | null {
  const text = String(value ?? '').trim().toLowerCase()
  let match = /^(\d{4})-(\d{1,2})$/.exec(text)
  if (match && +match[2]! >= 1 && +match[2]! <= 12) return `${match[1]}-${pad(+match[2]!)}`
  match = /^([a-z]{3})[a-z]*[\s-,']*(\d{2}|\d{4})$/.exec(text)
  if (match && MONTHS.includes(match[1]!)) {
    const year = match[2]!.length === 2 ? 2000 + +match[2]! : +match[2]!
    return `${year}-${pad(MONTHS.indexOf(match[1]!) + 1)}`
  }
  return parseDate(value)?.slice(0, 7) ?? null
}

/** Numbers as typed: commas, spaces and currency signs are ignored. */
export function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const text = String(value ?? '').replace(/[,\s]/g, '').replace(/^[^\d.-]+/, '').replace(/%$/, '')
  if (!/^-?\d*\.?\d+$/.test(text)) return null
  return Number(text)
}

const CURRENCY_ALIASES: Record<string, Currency> = { '₹': 'INR', RS: 'INR', DHS: 'AED', $: 'USD', '€': 'EUR', '£': 'GBP' }

function parseCell(column: TemplateColumn, value: unknown): { value: Clean[string] } | { error: string } {
  const text = typeof value === 'number' && Number.isInteger(value) ? String(value) : String(value).trim()
  const bad = (what: string) => ({ error: `${column.label}: ${what}` })
  switch (column.kind) {
    case 'text': return { value: text }
    case 'money': {
      const number = parseNumber(value)
      return number == null || number < 0 ? bad(`"${text}" is not an amount.`) : { value: toMinorUnits(number) }
    }
    case 'number': {
      const number = parseNumber(value)
      return number == null || number < 0 ? bad(`"${text}" is not a number.`) : { value: number }
    }
    case 'percent': {
      const number = parseNumber(value)
      if (number == null || number < 0) return bad(`"${text}" is not a percentage.`)
      // 20, "20%" and a 20% cell (0.2) all mean a fifth.
      return { value: typeof value === 'string' && value.includes('%') ? number / 100 : number > 1 ? number / 100 : number }
    }
    case 'date': {
      const date = parseDate(value)
      return date ? { value: date } : bad(`"${text}" is not a date. Use a date cell or YYYY-MM-DD.`)
    }
    case 'month': {
      const month = parseMonth(value)
      return month ? { value: month } : bad(`"${text}" is not a month. Use YYYY-MM.`)
    }
    case 'currency': {
      const code = (CURRENCY_ALIASES[text.toUpperCase()] ?? text.toUpperCase()) as Currency
      return CURRENCIES.includes(code) ? { value: code } : bad(`"${text}" is not one of ${CURRENCIES.join(', ')}.`)
    }
    case 'choice': {
      const choice = column.choices!.find(option => option.toLowerCase() === text.toLowerCase())
      return choice ? { value: choice } : bad(`"${text}" is not one of ${column.choices!.join(', ')}.`)
    }
    case 'codes': return { value: text.split(/[,;\n]/).map(part => part.trim()).filter(Boolean) }
  }
}

function clean(key: SheetKey, rows: readonly RawRow[], issues: ImportIssue[]): Entry[] {
  const sheet = sheetByKey(key)
  const entries: Entry[] = []
  for (const { row, cells } of rows) {
    const values: Clean = {}
    const errors: string[] = []
    for (const column of sheet.columns) {
      const raw = cells[column.key]
      if (raw === undefined) {
        if (column.required) errors.push(`${column.label} is empty.`)
        values[column.key] = null
        continue
      }
      const parsed = parseCell(column, raw)
      if ('error' in parsed) errors.push(parsed.error)
      else values[column.key] = parsed.value
    }
    if (errors.length) issues.push({ sheet: sheet.name, row, message: errors.join(' ') })
    else entries.push({ row, values })
  }
  return entries
}

// ---------- Import ----------

const str = (value: Clean[string]) => (typeof value === 'string' && value !== '' ? value : null)
const num = (value: Clean[string]) => (typeof value === 'number' ? value : null)
const key = (text: string) => text.trim().toLowerCase()
const message = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure))

/** Preview runs the exact repository validations and SQL, then rolls them back.
 * Apply commits valid rows together. Nested repository transactions use savepoints. */
export async function importTables(db: DbClient, tables: RawTables, apply: boolean): Promise<ImportReport> {
  const rollback = new Error('Import preview rollback')
  let preview: ImportReport | undefined
  try {
    return await db.transaction(async tx => {
      let next = 0
      const scoped: DbClient = {
        execute: (sql, params) => tx.execute(sql, params),
        executeAsync: (sql, params) => tx.executeAsync(sql, params),
        close: () => { throw new Error('Cannot close an import transaction.') },
        transaction: async callback => {
          const name = 'import_' + ++next
          tx.execute('SAVEPOINT ' + name)
          try {
            const result = await callback(tx)
            tx.execute('RELEASE SAVEPOINT ' + name)
            return result
          } catch (error) {
            tx.execute('ROLLBACK TO SAVEPOINT ' + name)
            tx.execute('RELEASE SAVEPOINT ' + name)
            throw error
          }
        },
      }
      const report = await runImport(scoped, tables)
      if (apply) return report
      preview = report
      throw rollback
    })
  } catch (error) {
    if (error === rollback && preview) return preview
    throw error
  }
}

async function runImport(db: DbClient, tables: RawTables): Promise<ImportReport> {
  const repos = createRepositories(db)
  const issues: ImportIssue[] = []
  const entries: Entries = {}
  for (const sheet of TEMPLATE_SHEETS) entries[sheet.key] = clean(sheet.key, tables[sheet.key] ?? [], issues)
  const counts = new Map<SheetKey, SheetCount>(TEMPLATE_SHEETS.map(sheet =>
    [sheet.key, { key: sheet.key, name: sheet.name, added: 0, existing: 0, skipped: (tables[sheet.key]?.length ?? 0) - entries[sheet.key]!.length }]))
  const count = (sheet: SheetKey, field: 'added' | 'existing' | 'skipped') => { counts.get(sheet)![field]++ }
  const problem = (sheet: SheetKey, row: number, text: string) => {
    issues.push({ sheet: sheetByKey(sheet).name, row, message: text })
    count(sheet, 'skipped')
  }

  // Customers
  const customers = new Map(repos.customers.list().map(row => [key(row.code), row.id]))
  for (const { row, values } of entries.customers!) {
    const code = str(values.code)!
    if (customers.has(key(code))) { count('customers', 'existing'); continue }
    try {
      const id = repos.customers.create({
        code, client_name: str(values.client_name)!, billing_name: str(values.billing_name), billing_address: str(values.billing_address),
        billing_email: str(values.billing_email), tax_id: str(values.tax_id), mobile: str(values.mobile), website: str(values.website),
        default_payer: str(values.default_payer),
      }).id
      customers.set(key(code), id)
      count('customers', 'added')
    } catch (failure) { problem('customers', row, message(failure)) }
  }
  // Link lookups collect what is missing, so a row with two broken links is reported once.
  const customer = (missing: string[], code: Clean[string]) => {
    const id = customers.get(key(str(code)!))
    if (!id) missing.push(`Customer code ${code} is not in the Customers sheet or the app.`)
    return id
  }

  // Banks
  const bankRows = repos.bankAccounts.list()
  const banks = new Map(bankRows.map(row => [key(row.code), { id: row.id, currency: row.currency }]))
  for (const { row, values } of entries.banks!) {
    const code = str(values.code)!
    if (banks.has(key(code))) { count('banks', 'existing'); continue }
    try {
      const currency = values.currency as Currency
      const id = repos.bankAccounts.create({
        code, currency, holder: str(values.holder)!, bank_name: str(values.bank_name)!, account_number: str(values.account_number),
        ifsc_swift: str(values.ifsc_swift), iban: str(values.iban), upi_id: str(values.upi_id), nickname: str(values.nickname),
        opening_balance: num(values.opening_balance) ?? 0,
      }).id
      banks.set(key(code), { id, currency })
      count('banks', 'added')
    } catch (failure) { problem('banks', row, message(failure)) }
  }
  const bank = (missing: string[], code: Clean[string]) => {
    const found = banks.get(key(str(code)!))
    if (!found) missing.push(`Bank code ${code} is not in the Banks sheet or the app.`)
    return found
  }
  const broken = (sheet: SheetKey, row: number, missing: string[]) => {
    if (missing.length) problem(sheet, row, missing.join(' '))
    return missing.length > 0
  }

  // Projects (with their categories)
  const categories = new Map(repos.categories.list().map(row => [key(row.name), row.id]))
  const projects = new Map(repos.projects.list().map(row => [key(row.name), { id: row.id, customer: row.customer_id }]))
  for (const { row, values } of entries.projects!) {
    const name = str(values.name)!
    if (projects.has(key(name))) { count('projects', 'existing'); continue }
    const missing: string[] = []
    const customerId = customer(missing, values.customer)
    if (broken('projects', row, missing)) continue
    try {
      const categoryName = str(values.category)
      let categoryId: string | null = null
      if (categoryName) {
        categoryId = categories.get(key(categoryName)) ?? null
        if (!categoryId) {
          categoryId = repos.categories.create(categoryName).id
          categories.set(key(categoryName), categoryId)
        }
      }
      const id = repos.projects.create({
        name, customer_id: customerId!, status: values.status as never, start_date: str(values.start_date), category_id: categoryId,
        contract_currency: (values.currency as Currency | null) ?? null, agreed_hours: num(values.agreed_hours), rate_per_hour: num(values.rate_per_hour), fixed_fee: num(values.fixed_fee),
      }).id
      projects.set(key(name), { id, customer: customerId! })
      count('projects', 'added')
    } catch (failure) { problem('projects', row, message(failure)) }
  }
  const project = (missing: string[], name: Clean[string]) => {
    if (!str(name)) return null
    const found = projects.get(key(str(name)!))
    if (!found) missing.push(`Project ${name} is not in the Projects sheet or the app.`)
    return found?.id ?? null
  }

  // Services
  const services = new Map(repos.services.list().map(row => [key(row.code), row.id]))
  const newServices = new Set<string>()
  for (const { row, values } of entries.services!) {
    const code = str(values.code)!
    if (services.has(key(code))) { count('services', 'existing'); continue }
    const missing: string[] = []
    const customerId = customer(missing, values.customer)
    const projectId = project(missing, values.project)
    if (broken('services', row, missing)) continue
    try {
      const id = repos.services.create({
        code, customer_id: customerId!, description: str(values.description)!, currency: values.currency as Currency,
        service_month: values.service_month as string, billing_period: values.billing_period as never,
        hours_reserved: num(values.hours_reserved), manual_billable_hours: num(values.manual_billable_hours), hourly_rate: num(values.hourly_rate),
        excess_hourly_rate: num(values.excess_hourly_rate), fixed_fee: num(values.fixed_fee), linked_project_id: projectId, notes: str(values.notes),
      }).id
      services.set(key(code), id)
      newServices.add(id)
      count('services', 'added')
    } catch (failure) { problem('services', row, message(failure)) }
  }

  // Time logs: only for services this file adds, so importing again does not double the hours.
  for (const { row, values } of entries.timeLogs!) {
    const serviceId = services.get(key(str(values.service)!))
    if (!serviceId) { problem('timeLogs', row, `Service code ${values.service} is not in the Services sheet or the app.`); continue }
    if (!newServices.has(serviceId)) { count('timeLogs', 'existing'); continue }
    try {
      repos.serviceTimeLogs.create({ service_id: serviceId, work_date: values.work_date as string, hours: values.hours as number, description: str(values.description) })
      count('timeLogs', 'added')
    } catch (failure) { problem('timeLogs', row, message(failure)) }
  }

  // Invoices
  const invoices = new Map(repos.invoices.list().map(row => [key(row.code), row.id]))
  const acceptShort: { row: number; id: string }[] = []
  for (const { row, values } of entries.invoices!) {
    const code = str(values.code)!
    if (invoices.has(key(code))) { count('invoices', 'existing'); continue }
    const missing: string[] = []
    const customerId = customer(missing, values.customer)
    const projectId = project(missing, values.project)
    const payTo = bank(missing, values.bank)
    const serviceCodes = (values.services as string[] | null) ?? []
    const unknown = serviceCodes.filter(service => !services.has(key(service)))
    if (unknown.length) missing.push(`Service codes not found: ${unknown.join(', ')}.`)
    if (broken('invoices', row, missing)) continue
    if ((values.alt_currency == null) !== (values.alt_amount == null)) {
      problem('invoices', row, 'Fill in both the second currency and its amount, or neither.'); continue
    }
    try {
      const id = (await repos.invoices.create({
        code, invoice_date: values.invoice_date as string, customer_id: customerId!, project_id: projectId,
        service_ids: serviceCodes.map(service => services.get(key(service))!), currency: values.currency as Currency,
        billed_amount: values.billed_amount as number, pay_to_bank_id: payTo!.id, invoice_pct: num(values.invoice_pct),
        bonus_received: num(values.bonus_received), alt_currency: (values.alt_currency as Currency | null) ?? null, alt_amount: num(values.alt_amount),
      })).id
      invoices.set(key(code), id)
      if (values.short_accepted === 'Yes') acceptShort.push({ row, id })
      count('invoices', 'added')
    } catch (failure) { problem('invoices', row, message(failure)) }
  }

  // Payments: one per invoice, so an invoice that already has one is left alone.
  const paid = new Set(repos.payments.list().filter(row => !row.voided_at && !row.reverses_payment_id).map(row => row.invoice_id))
  const paymentCodes = new Set(repos.payments.list().map(row => key(row.code)))
  for (const { row, values } of entries.payments!) {
    const invoiceId = invoices.get(key(str(values.invoice)!))
    if (!invoiceId) { problem('payments', row, `Invoice ${values.invoice} is not in the Invoices sheet or the app.`); continue }
    const code = str(values.code)
    if ((code && paymentCodes.has(key(code))) || paid.has(invoiceId)) { count('payments', 'existing'); continue }
    const missing: string[] = []
    const into = bank(missing, values.bank)
    if (broken('payments', row, missing)) continue
    try {
      {
        await repos.payments.create({
          ...(code ? { code } : {}), invoice_id: invoiceId, date_received: str(values.date_received), payer: str(values.payer),
          bank_account_id: into!.id, amount: values.amount as number, status: values.status as 'Received' | 'Pending',
        })
      }
      paid.add(invoiceId)
      count('payments', 'added')
    } catch (failure) { problem('payments', row, message(failure)) }
  }
  {
    for (const { row, id } of acceptShort) {
      try { await repos.invoices.approveShortPay(id) } catch (failure) {
        issues.push({ sheet: 'Invoices', row, message: `Imported, but the short payment was not accepted: ${message(failure)}` })
      }
    }
  }

  // Expenses: a month already entered in the app is kept as it is.
  for (const { row, values } of entries.expenses!) {
    const month = values.month as string
    const currency = values.currency as Currency
    if (repos.expenses.getByMonth(month, currency)) { count('expenses', 'existing'); continue }
    try {
      repos.expenses.create({ month, currency, personal: num(values.personal) ?? 0, business: num(values.business) ?? 0, notes: str(values.notes) })
      count('expenses', 'added')
    } catch (failure) { problem('expenses', row, message(failure)) }
  }

  // Settings: fill in what is empty; never overwrite what was set in the app.
  const stored = repos.settings.getAll()
  const byName = new Map(Object.entries({ ...LEGACY_SETTING_NAMES, ...SETTING_NAMES }).map(([name, setting]) => [key(name), setting]))
  for (const { row, values } of entries.settings!) {
    const setting = byName.get(key(str(values.setting)!))
    if (!setting) { problem('settings', row, `"${values.setting}" is not a setting the app knows.`); continue }
    const text = str(values.value)
    if (!text) continue
    if (stored[setting]) { count('settings', 'existing'); continue }
    let value: string | null = text
    if (setting === 'first_month_tracked') value = parseMonth(text)
    else if (setting === 'home_currency') value = CURRENCIES.includes(text.toUpperCase() as Currency) ? text.toUpperCase() : null
    else if (setting.startsWith('opening_savings_')) {
      const amount = parseNumber(text)
      value = amount == null ? null : String(toMinorUnits(amount))
    }
    if (value == null) { problem('settings', row, `"${text}" is not a valid value for ${values.setting}.`); continue }
    repos.settings.set(setting, value)
    count('settings', 'added')
  }

  return { counts: [...counts.values()].filter(sheet => sheet.added + sheet.existing + sheet.skipped > 0), issues }
}
