import { CURRENCIES, type Currency } from '../../domain/types'
import { bankLedger } from '../../domain/bankLedger'
import { formatMoney, toMinorUnits } from '../../domain/money'
import { validateInvoicePayment } from '../../domain/validation'
import type { DbClient } from '../db'
import { listCashExpenses } from '../repositories/cashExpenses'
import { createRepositories } from '../repositories/index'
import { defaultAccountKey } from '../repositories/settings'
import { describeRow } from './describe'
import { LEGACY_SETTING_NAMES, MONEY_IN_TYPES, SETTING_NAMES, sheetByKey, TEMPLATE_SHEETS, type SheetKey, type TemplateColumn } from './template'
import type { RawRow, RawTables } from './workbook'

export interface ImportIssue {
  sheet: string
  row: number
  message: string
}

/** One row of the file as the review lists it. */
export interface ImportRecord {
  row: number
  title: string
  detail: string
  status: 'added' | 'existing' | 'skipped'
  /** Why the row was skipped. */
  message?: string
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
  /** Every counted row, in file order. */
  records: ImportRecord[]
}

export interface ImportReport {
  counts: SheetCount[]
  issues: ImportIssue[]
  /** What to know about account balances: an opening balance filled in, or an account that ends below zero. */
  notes: string[]
}

type Clean = Record<string, string | number | string[] | null>
interface Entry { row: RawRow; values: Clean }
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
      const lower = text.toLowerCase()
      const choice = column.choices!.find(option => option.toLowerCase() === lower || option === column.choiceAliases?.[lower])
      return choice ? { value: choice } : bad(`"${text}" is not one of ${column.choices!.join(', ')}.`)
    }
    case 'codes': return { value: text.split(/[,;\n]/).map(part => part.trim()).filter(Boolean) }
  }
}

function clean(key: SheetKey, rows: readonly RawRow[], problem: (sheet: SheetKey, row: RawRow, text: string) => void): Entry[] {
  const sheet = sheetByKey(key)
  const entries: Entry[] = []
  for (const row of rows) {
    const values: Clean = {}
    const errors: string[] = []
    for (const column of sheet.columns) {
      const raw = row.cells[column.key]
      if (raw === undefined) {
        if (column.required) errors.push(`${column.label} is empty.`)
        values[column.key] = null
        continue
      }
      const parsed = parseCell(column, raw)
      if ('error' in parsed) errors.push(parsed.error)
      else values[column.key] = parsed.value
    }
    if (errors.length) problem(key, row, errors.join(' '))
    else entries.push({ row, values })
  }
  return entries
}

// ---------- Import ----------

const str = (value: Clean[string]) => (typeof value === 'string' && value !== '' ? value : null)
const num = (value: Clean[string]) => (typeof value === 'number' ? value : null)
const flag = (value: Clean[string]) => (value === 'No' ? 0 : 1)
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
  const issues: ImportIssue[] = [], notes: string[] = []
  const counts = new Map<SheetKey, SheetCount>(TEMPLATE_SHEETS.map(sheet =>
    [sheet.key, { key: sheet.key, name: sheet.name, added: 0, existing: 0, skipped: 0, records: [] }]))
  // Keyed by the row itself: two sheets of the same kind can repeat a row number.
  const outcomes = new Map<RawRow, Pick<ImportRecord, 'status' | 'message'>>()
  const count = (sheet: SheetKey, status: ImportRecord['status'], row: RawRow, text?: string) => {
    counts.get(sheet)![status]++
    outcomes.set(row, { status, ...(text ? { message: text } : {}) })
  }
  const problem = (sheet: SheetKey, row: RawRow, text: string) => {
    issues.push({ sheet: sheetByKey(sheet).name, row: row.row, message: text })
    count(sheet, 'skipped', row, text)
  }
  const entries: Entries = {}
  for (const sheet of TEMPLATE_SHEETS) entries[sheet.key] = clean(sheet.key, tables[sheet.key] ?? [], problem)

  // Customers
  const customers = new Map(repos.customers.list().map(row => [key(row.code), row.id]))
  for (const { row, values } of entries.customers!) {
    const code = str(values.code)!
    if (customers.has(key(code))) { count('customers', 'existing', row); continue }
    try {
      const id = repos.customers.create({
        code, client_name: str(values.client_name)!, billing_name: str(values.billing_name), billing_address: str(values.billing_address),
        billing_email: str(values.billing_email), tax_id: str(values.tax_id), mobile: str(values.mobile), website: str(values.website),
        default_payer: str(values.default_payer),
      }).id
      customers.set(key(code), id)
      count('customers', 'added', row)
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
    if (banks.has(key(code))) {
      // An account added before its opening balance was known would end below zero once the file's transfers go out.
      const have = bankRows.find(item => key(item.code) === key(code)), opening = num(values.opening_balance)
      if (have && have.opening_balance === 0 && opening) {
        repos.bankAccounts.update(have.id, { opening_balance: opening })
        notes.push(`${have.nickname || have.bank_name} had no opening balance in the app, so ${formatMoney(opening, have.currency)} from this file is used.`)
      }
      count('banks', 'existing', row); continue
    }
    try {
      const currency = values.currency as Currency
      const id = repos.bankAccounts.create({
        code, currency, kind: values.kind === 'Cash' ? 'cash' : 'bank', holder: str(values.holder) ?? '', bank_name: str(values.bank_name)!, account_number: str(values.account_number),
        ifsc_swift: str(values.ifsc_swift), iban: str(values.iban), upi_id: str(values.upi_id), nickname: str(values.nickname),
        opening_balance: num(values.opening_balance) ?? 0, use_for_expenses: flag(values.use_for_expenses),
        receive_payments: flag(values.receive_payments), show_on_dashboard: flag(values.show_on_dashboard),
      }).id
      banks.set(key(code), { id, currency })
      count('banks', 'added', row)
    } catch (failure) { problem('banks', row, message(failure)) }
  }
  const bank = (missing: string[], code: Clean[string]) => {
    const found = banks.get(key(str(code)!))
    if (!found) missing.push(`Bank code ${code} is not in the Payment Methods sheet or the app.`)
    return found
  }
  const broken = (sheet: SheetKey, row: RawRow, missing: string[]) => {
    if (missing.length) problem(sheet, row, missing.join(' '))
    return missing.length > 0
  }

  /** Finds a category by name, or adds it. */
  const categoryIn = (repo: typeof repos.categories) => {
    const known = new Map(repo.list().map(row => [key(row.name), row.id]))
    return (cell: Clean[string]) => {
      const name = str(cell)
      if (!name) return null
      const id = known.get(key(name)) ?? repo.create(name).id
      known.set(key(name), id)
      return id
    }
  }

  // Projects (with their categories)
  const projectCategory = categoryIn(repos.categories)
  const projects = new Map(repos.projects.list().map(row => [key(row.name), { id: row.id, customer: row.customer_id }]))
  for (const { row, values } of entries.projects!) {
    const name = str(values.name)!
    if (projects.has(key(name))) { count('projects', 'existing', row); continue }
    const missing: string[] = []
    const customerId = customer(missing, values.customer)
    if (broken('projects', row, missing)) continue
    try {
      const id = repos.projects.create({
        name, customer_id: customerId!, status: values.status as never, start_date: str(values.start_date), category_id: projectCategory(values.category),
        contract_currency: (values.currency as Currency | null) ?? null, agreed_hours: num(values.agreed_hours), rate_per_hour: num(values.rate_per_hour), fixed_fee: num(values.fixed_fee),
      }).id
      projects.set(key(name), { id, customer: customerId! })
      count('projects', 'added', row)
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
    if (services.has(key(code))) { count('services', 'existing', row); continue }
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
      count('services', 'added', row)
    } catch (failure) { problem('services', row, message(failure)) }
  }

  // Time logs: only for services this file adds, so importing again does not double the hours.
  for (const { row, values } of entries.timeLogs!) {
    const serviceId = services.get(key(str(values.service)!))
    if (!serviceId) { problem('timeLogs', row, `Service code ${values.service} is not in the Services sheet or the app.`); continue }
    if (!newServices.has(serviceId)) { count('timeLogs', 'existing', row); continue }
    try {
      repos.serviceTimeLogs.create({ service_id: serviceId, work_date: values.work_date as string, hours: values.hours as number, description: str(values.description) })
      count('timeLogs', 'added', row)
    } catch (failure) { problem('timeLogs', row, message(failure)) }
  }

  // Invoices
  const invoices = new Map(repos.invoices.list().map(row => [key(row.code), row.id]))
  const acceptShort: { row: RawRow; id: string }[] = []
  for (const { row, values } of entries.invoices!) {
    const code = str(values.code)!
    if (invoices.has(key(code))) { count('invoices', 'existing', row); continue }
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
      count('invoices', 'added', row)
    } catch (failure) { problem('invoices', row, message(failure)) }
  }

  // Payments: an invoice can take several from the file, but one that already had a payment in the app is left alone.
  const paid = new Set(repos.payments.list().filter(row => !row.voided_at && !row.reverses_payment_id).map(row => row.invoice_id))
  const paymentCodes = new Set(repos.payments.list().map(row => key(row.code)))
  for (const { row, values } of entries.payments!) {
    const invoiceId = invoices.get(key(str(values.invoice)!))
    if (!invoiceId) { problem('payments', row, `Invoice ${values.invoice} is not in the Invoices sheet or the app.`); continue }
    const code = str(values.code)
    if ((code && paymentCodes.has(key(code))) || paid.has(invoiceId)) { count('payments', 'existing', row); continue }
    const missing: string[] = []
    const into = bank(missing, values.bank)
    if (broken('payments', row, missing)) continue
    try {
      // A row for an invoice that is already paid is more often a duplicate than an extra payment.
      const [settled] = validateInvoicePayment(repos.invoices.getById(invoiceId)!, repos.payments.listByInvoice(invoiceId))
      if (settled) throw new Error(settled)
      await repos.payments.create({
        ...(code ? { code } : {}), invoice_id: invoiceId, date_received: str(values.date_received), payer: str(values.payer),
        bank_account_id: into!.id, amount: values.amount as number, status: values.status as 'Received' | 'Pending',
      })
      count('payments', 'added', row)
    } catch (failure) { problem('payments', row, message(failure)) }
  }
  {
    for (const { row, id } of acceptShort) {
      try { await repos.invoices.approveShortPay(id) } catch (failure) {
        issues.push({ sheet: 'Invoices', row: row.row, message: `Imported, but the short payment was not accepted: ${message(failure)}` })
      }
    }
  }

  // Transfers and dated expenses have no code, so a row matches one already in the app by its contents.
  // Two equal rows in one file are two records: each match in the app is used up once.
  const matcher = (stored: string[]) => {
    const left = new Map<string, number>()
    for (const item of stored) left.set(item, (left.get(item) ?? 0) + 1)
    return (item: string) => {
      const have = left.get(item) ?? 0
      if (have) left.set(item, have - 1)
      return have > 0
    }
  }
  const knownTransfer = matcher(repos.bankTransfers.list().map(row => [row.transfer_date, row.from_bank_id, row.to_bank_id, row.sent_amount].join('|')))
  for (const { row, values } of entries.transfers!) {
    const missing: string[] = []
    const from = bank(missing, values.from), to = bank(missing, values.to)
    if (broken('transfers', row, missing)) continue
    const sent = values.sent as number, received = num(values.received), same = from!.currency === to!.currency
    if (knownTransfer([values.date, from!.id, to!.id, sent].join('|'))) { count('transfers', 'existing', row); continue }
    if (!same && !received) { problem('transfers', row, 'Amount received is needed when the accounts hold different currencies.'); continue }
    if (same && received != null && received !== sent) { problem('transfers', row, 'Amount received must equal the amount sent when both accounts hold the same currency.'); continue }
    try {
      repos.bankTransfers.create({
        transfer_date: values.date as string, from_bank_id: from!.id, to_bank_id: to!.id, sent_amount: sent,
        exchange_rate: same ? 1 : received! / sent, rate_source: 'manual', notes: str(values.notes),
      }, { unchecked: true })
      count('transfers', 'added', row)
    } catch (failure) { problem('transfers', row, message(failure)) }
  }

  const expenseCategory = categoryIn(repos.expenseCategories)
  // A person named in the file is added the first time.
  const person = (name: Clean[string]) => { const text = str(name); return text ? (repos.people.byName(text) ?? repos.people.create(text)).id : null }
  const knownExpense = matcher(repos.expenseItems.list().map(row => [row.expense_date, row.bank_account_id ?? '', row.amount, key(row.description), row.for_person_id ?? '', row.paid_by_person_id ?? ''].join('|')))
  for (const { row, values } of entries.expenseItems!) {
    const missing: string[] = []
    const from = str(values.bank) ? bank(missing, values.bank) : null
    if (broken('expenseItems', row, missing)) continue
    if (!from === !str(values.paid_by)) { problem('expenseItems', row, from ? 'Enter one payment source: Expense account code or Third-party payer.' : 'Expense account code is empty.'); continue }
    const description = str(values.description)!
    try {
      const forPerson = person(values.for_person), paidBy = person(values.paid_by)
      if (knownExpense([values.date, from?.id ?? '', values.amount, key(description), forPerson ?? '', paidBy ?? ''].join('|'))) { count('expenseItems', 'existing', row); continue }
      repos.expenseItems.create({
        for_person_id: forPerson, paid_by_person_id: paidBy, ...(values.currency ? { currency: values.currency as Currency } : {}),
        expense_date: values.date as string, description, bank_account_id: from?.id ?? null, amount: values.amount as number,
        kind: values.type === 'Personal' ? 'personal' : 'freelance', project_id: null, cost_treatment: null, project_amount: null,
        category_id: expenseCategory(values.category),
      })
      count('expenseItems', 'added', row)
    } catch (failure) { problem('expenseItems', row, message(failure)) }
  }

  const knownMoneyIn = matcher(repos.moneyIn.list().map(row => [row.received_date, row.bank_account_id, row.amount, row.kind, key(row.description)].join('|')))
  for (const { row, values } of entries.moneyIn!) {
    const missing: string[] = []
    const into = bank(missing, values.bank)
    if (broken('moneyIn', row, missing)) continue
    const kind = MONEY_IN_TYPES[values.kind as keyof typeof MONEY_IN_TYPES], description = str(values.description)!
    if (knownMoneyIn([values.date, into!.id, values.amount, kind, key(description)].join('|'))) { count('moneyIn', 'existing', row); continue }
    try {
      repos.moneyIn.create({ received_date: values.date as string, description, bank_account_id: into!.id, amount: values.amount as number, kind,
        refund_of: values.refund_of === 'Business' ? 'business' : 'personal', person_id: kind === 'repayment' || kind === 'held' ? person(values.person) : null })
      count('moneyIn', 'added', row)
    } catch (failure) { problem('moneyIn', row, message(failure)) }
  }

  // Expenses: a month already entered in the app is kept as it is.
  for (const { row, values } of entries.expenses!) {
    const month = values.month as string
    const currency = values.currency as Currency
    const missing: string[] = []
    const from = str(values.bank) ? bank(missing, values.bank) : null
    if (broken('expenses', row, missing)) continue
    if (repos.expenses.getByMonth(month, currency, from?.id ?? null)) { count('expenses', 'existing', row); continue }
    if (from && repos.expenses.getByMonth(month, currency)) { problem('expenses', row, 'This month already has a total without an account. Open it in the app and choose the account.'); continue }
    try {
      if (from && from.currency !== currency) throw new Error(`${values.bank} is not in ${currency}.`)
      repos.expenses.create({ month, currency, bank_account_id: from?.id ?? null, personal: num(values.personal) ?? 0, business: num(values.business) ?? 0, notes: str(values.notes) })
      count('expenses', 'added', row)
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
    if (stored[setting]) { count('settings', 'existing', row); continue }
    let value: string | null = text
    if (setting === 'first_month_tracked') value = parseMonth(text)
    else if (setting === 'home_currency') value = CURRENCIES.includes(text.toUpperCase() as Currency) ? text.toUpperCase() : null
    else if (setting.startsWith('default_account_')) {
      const account = banks.get(key(text))
      value = account && setting === defaultAccountKey(account.currency) ? account.id : null
    }
    else if (setting.startsWith('opening_savings_')) {
      const amount = parseNumber(text)
      value = amount == null ? null : String(toMinorUnits(amount))
    }
    if (value == null) { problem('settings', row, `"${text}" is not a valid value for ${values.setting}.`); continue }
    repos.settings.set(setting, value)
    count('settings', 'added', row)
  }

  const receipts = repos.payments.list(), spent = listCashExpenses(db), moved = repos.bankTransfers.list()
  for (const account of repos.bankAccounts.list()) {
    const { balance } = bankLedger(account, receipts, spent, moved)
    if (balance < 0) notes.push(`${account.nickname || account.bank_name} ends below zero, at ${formatMoney(balance, account.currency)}. Check its opening balance and transfers.`)
  }

  for (const sheet of counts.values()) {
    for (const row of tables[sheet.key] ?? []) {
      const outcome = outcomes.get(row)
      if (outcome) sheet.records.push({ row: row.row, ...describeRow(sheet.key, row, parseCell), ...outcome })
    }
  }
  return { counts: [...counts.values()].filter(sheet => sheet.added + sheet.existing + sheet.skipped > 0), issues, notes }
}
