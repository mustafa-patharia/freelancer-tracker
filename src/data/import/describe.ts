import { formatMoney } from '../../domain/money'
import type { Currency } from '../../domain/types'
import { sheetByKey, type SheetKey } from './template'
import type { RawRow } from './workbook'

type Read = (column: string) => string
type Parse = (column: ReturnType<typeof sheetByKey>['columns'][number], value: unknown) => { value: unknown } | { error: string }

/** What a person would look for in each sheet: a name, then the few values that tell two rows apart. */
const LINES: Record<SheetKey, { title: (read: Read) => string; detail: (read: Read) => string[] }> = {
  customers: { title: read => read('client_name'), detail: read => [read('code'), read('billing_email')] },
  banks: { title: read => read('nickname') || read('bank_name'), detail: read => [read('code'), read('currency'), label('Opening', read('opening_balance'))] },
  projects: { title: read => read('name'), detail: read => [read('customer'), read('status'), read('fixed_fee')] },
  services: { title: read => read('description'), detail: read => [read('code'), read('customer'), read('service_month')] },
  timeLogs: { title: read => read('service'), detail: read => [read('work_date'), read('hours') && `${read('hours')} h`, read('description')] },
  invoices: { title: read => read('code'), detail: read => [read('customer'), read('invoice_date'), read('billed_amount')] },
  payments: { title: read => read('invoice'), detail: read => [read('amount'), read('bank'), read('date_received'), read('status')] },
  transfers: { title: read => `${read('from')} to ${read('to')}`, detail: read => [read('date'), read('sent'), label('Received', read('received')), read('notes')] },
  expenseItems: { title: read => read('description'), detail: read => [read('date'), read('amount'), read('bank'), read('type'), label('Beneficiary', read('for_person')), label('Third-party payer', read('paid_by'))] },
  moneyIn: { title: read => read('description'), detail: read => [read('date'), read('amount'), read('bank'), read('kind'), label('Payer', read('person'))] },
  expenses: { title: read => read('month'), detail: read => [read('currency'), read('bank'), label('Personal', read('personal')), label('Business', read('business'))] },
  settings: { title: read => read('setting'), detail: read => [read('value')] },
}

const label = (name: string, value: string) => value && `${name} ${value}`

/** A row as a list shows it. Cells the app cannot read appear as typed, so a problem row can still be recognised. */
export function describeRow(key: SheetKey, { row, cells }: RawRow, parse: Parse): { title: string; detail: string } {
  const columns = sheetByKey(key).columns
  const value = (name: string) => {
    const column = columns.find(item => item.key === name)
    const parsed = column && cells[name] !== undefined ? parse(column, cells[name]) : null
    return parsed && 'value' in parsed ? parsed.value : null
  }
  const read: Read = name => {
    if (cells[name] === undefined) return ''
    const found = value(name)
    if (found == null) return String(cells[name]).trim()
    if (columns.find(item => item.key === name)!.kind !== 'money') return String(found)
    const currency = value('currency') as Currency | null
    return currency ? formatMoney(found as number, currency) : String(cells[name]).trim()
  }
  return { title: LINES[key].title(read) || `Row ${row}`, detail: LINES[key].detail(read).filter(Boolean).join(', ') }
}
