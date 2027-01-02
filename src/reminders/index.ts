import { expenseStandings } from '../data/expenseOverview'
import type { Repositories } from '../data/repositories'
import { calculateInvoice, quotationStanding } from '../domain'
import { showDate } from '../domain/dates'
import { addDays, monthEnd } from '../reports/period'
import type { ReportModule } from '../reports/types'

/** Kept on this phone only: each phone decides what it reminds about. */
export const REMINDERS_KEY = 'reminders'
/** What can be chosen about when one comes. `before` and `after` are days from a due date. */
export interface Timing { time: string; weekday?: number; day?: number; before?: number; after?: readonly number[]; gstDay?: number; advanceDay?: number }
type Key = 'month-expenses' | 'daily-expense' | 'unpaid-invoice' | 'bill-due' | 'service-invoice' | 'log-hours' | 'quotation-expiring' | 'unbilled-expenses' | 'open-orders' | 'low-stock' | 'people-owe' | 'check-balance' | 'monthly-report' | 'tax-dates' | 'backup'
export interface ReminderSpec { key: Key; title: string; detail: string; group: 'Daily and Monthly' | 'Money' | 'Work' | 'Orders and Stock' | 'Tax and Backup'; modules?: readonly ReportModule[]; on: boolean; timing: Timing }

export const REMINDERS: readonly ReminderSpec[] = [
  { key: 'daily-expense', title: 'Daily Expense Entry', detail: 'Every day, unless one is recorded', group: 'Daily and Monthly', modules: ['expenses'], on: false, timing: { time: '21:00' } },
  { key: 'month-expenses', title: 'Month-End Expenses', detail: 'Last day of the month', group: 'Daily and Monthly', modules: ['expenses'], on: true, timing: { time: '20:00' } },
  { key: 'check-balance', title: 'Check Account Balance', detail: 'Compare with your bank each month', group: 'Daily and Monthly', on: true, timing: { time: '10:00', day: 1 } },
  { key: 'monthly-report', title: 'Monthly Report Ready', detail: 'Last month’s Profit and Loss', group: 'Daily and Monthly', on: true, timing: { time: '09:00', day: 1 } },
  { key: 'unpaid-invoice', title: 'Unpaid Invoice', detail: 'After the due date, or the invoice date', group: 'Money', on: true, timing: { time: '10:00', after: [7, 15, 30] } },
  { key: 'bill-due', title: 'Vendor Bill Due', detail: 'Before the due date and on the day', group: 'Money', modules: ['bills'], on: true, timing: { time: '09:00', before: 3 } },
  { key: 'unbilled-expenses', title: 'Unbilled Expenses', detail: 'Costs not yet on an invoice', group: 'Money', modules: ['expenses'], on: true, timing: { time: '11:00', day: 25 } },
  { key: 'people-owe', title: 'People Who Owe You', detail: 'When someone has a balance', group: 'Money', modules: ['people'], on: true, timing: { time: '11:00', day: 1 } },
  { key: 'service-invoice', title: 'Recurring Service Invoice', detail: 'Last day, for services not invoiced', group: 'Work', modules: ['services'], on: true, timing: { time: '11:00' } },
  { key: 'log-hours', title: 'Log Hours', detail: 'Weekdays, while a service is running', group: 'Work', modules: ['services'], on: false, timing: { time: '19:00' } },
  { key: 'quotation-expiring', title: 'Quotation Expiring', detail: 'Sent quotations without an answer', group: 'Work', modules: ['quotations'], on: true, timing: { time: '10:00', before: 2 } },
  { key: 'open-orders', title: 'Open Orders', detail: 'Orders not completed', group: 'Orders and Stock', modules: ['sales_orders', 'purchase_orders'], on: true, timing: { time: '09:00', weekday: 1 } },
  { key: 'low-stock', title: 'Low Stock', detail: 'Items below their minimum stock', group: 'Orders and Stock', modules: ['inventory'], on: true, timing: { time: '09:00', weekday: 1 } },
  { key: 'tax-dates', title: 'GST and Advance Tax Dates', detail: 'Before each date your CA gives you', group: 'Tax and Backup', on: false, timing: { time: '10:00', before: 3, gstDay: 20, advanceDay: 15 } },
  { key: 'backup', title: 'Backup', detail: 'When none was made for a week', group: 'Tax and Backup', on: true, timing: { time: '18:00', weekday: 0 } },
]

export interface ReminderSettings { on: boolean; items: Partial<Record<Key, Partial<Timing> & { on?: boolean }>>; lastBackup?: string }
/** Anything unreadable counts as never set, so a reminder cannot stop the app. */
export function readReminders(saved: string | null | undefined): ReminderSettings {
  try {
    const value = JSON.parse(saved ?? '') as Partial<ReminderSettings> | null
    return { on: value?.on === true, items: value?.items && typeof value.items === 'object' ? value.items : {}, lastBackup: value?.lastBackup }
  } catch { return { on: false, items: {} } }
}
export const reminderChoice = (spec: ReminderSpec, settings: ReminderSettings) => ({ ...spec.timing, on: spec.on, ...settings.items[spec.key] })
export const reminderShown = (spec: ReminderSpec, modules: Record<ReportModule, boolean>) => !spec.modules || spec.modules.some(key => modules[key])

/** `at` is the phone's own time, 2027-01-31T20:00. */
export interface Reminder { key: Key; at: string; title: string; body: string; url: string }

const AHEAD = 35
/** iPhones keep at most 64 waiting, so the nearest ones go first. They are planned again each time the app is used. */
const MOST = 50
const many = (count: number, one: string, more = one + 's') => `${count} ${count === 1 ? one : more}`

/** Everything to remind about from now on, read from the records as they are. Text never includes an amount, because a locked phone shows it. */
export function planReminders({ repos, now, modules, settings }: { repos: Repositories; now: string; modules: Record<ReportModule, boolean>; settings: ReminderSettings }): Reminder[] {
  if (!settings.on) return []
  const today = now.slice(0, 10), days = Array.from({ length: AHEAD + 1 }, (_, index) => addDays(today, index)), plan: Reminder[] = []
  const weekday = (day: string) => new Date(day + 'T00:00:00Z').getUTCDay(), monthly = (day: number) => days.filter(item => Number(item.slice(8)) === day), lastDays = days.filter(day => day === monthEnd(day.slice(0, 7)))
  const payments = repos.payments.list(), invoices = repos.invoices.list()
  for (const spec of REMINDERS) {
    const choice = reminderChoice(spec, settings)
    if (!choice.on || !reminderShown(spec, modules)) continue
    const add = (on: readonly string[], body: string, url: string) => { for (const day of on) plan.push({ key: spec.key, at: `${day}T${choice.time}`, title: spec.title, body, url }) }
    /** Several due on the same day become one reminder that opens the list. */
    const grouped = (due: { day: string; body: string; url: string }[], together: (count: number) => string, list: string) => {
      for (const day of new Set(due.map(item => item.day))) { const same = due.filter(item => item.day === day); add([day], same.length === 1 ? same[0]!.body : together(same.length), same.length === 1 ? same[0]!.url : list) }
    }
    switch (spec.key) {
      case 'month-expenses': add(lastDays, 'Add this month’s remaining expenses before it closes.', '/expense'); break
      case 'daily-expense': { const done = repos.expenseItems.list().some(row => row.expense_date === today); add(days.slice(done ? 1 : 0, 8), 'Anything spent today? Add it now.', '/expense'); break }
      case 'check-balance': if (repos.bankAccounts.list().length) add(monthly(choice.day!), 'Check that each balance matches your bank.', '/banks'); break
      case 'monthly-report': add(monthly(choice.day!), 'Last month’s Profit and Loss is ready to read.', '/report?name=profit-and-loss&last=1'); break
      case 'unpaid-invoice': grouped(invoices.filter(row => calculateInvoice(row, payments).status !== 'PAID').flatMap(row => choice.after!.map(after => ({ day: addDays(row.due_date ?? row.invoice_date, after), url: `/invoice-detail?id=${row.id}`,
        body: `${row.code} is still unpaid, ${many(after, 'day')} after its ${row.due_date ? 'due' : 'invoice'} date.` }))), count => `${count} invoices are still unpaid.`, '/money?section=Invoices'); break
      case 'bill-due': grouped(repos.payables.list().filter(row => row.due_date && repos.payables.outstanding(row.id) > 0).flatMap(row => [...new Set([choice.before!, 0])].map(before => ({ day: addDays(row.due_date!, -before), url: `/bill-detail?id=${row.id}`,
        body: `${row.vendor}’s bill is due ${before ? `on ${showDate(row.due_date!)}` : 'today'}.` }))), count => `${count} vendor bills are due soon.`, '/money?section=Vendor%20Bills'); break
      case 'unbilled-expenses': { const count = [...expenseStandings(repos).values()].filter(item => item.status === 'Unbilled' && item.due > 0).length; if (count) add(monthly(choice.day!), `${many(count, 'expense')} not yet on an invoice.`, '/unbilled-expenses'); break }
      case 'people-owe': { const count = [...repos.people.balances().values()].filter(row => Object.values(row).some(amount => amount > 0)).length; if (count) add(monthly(choice.day!), `${many(count, 'person owes', 'people owe')} you money.`, '/people'); break }
      case 'service-invoice': {
        const billed = new Set(invoices.flatMap(row => [...row.service_ids]))
        for (const day of lastDays) { const open = repos.services.list().filter(row => row.service_month === day.slice(0, 7) && !billed.has(row.id)); if (open.length) add([day], open.length === 1 ? `${open[0]!.description} has no invoice yet.` : `${open.length} services have no invoice yet.`, open.length === 1 ? `/service-detail?id=${open[0]!.id}` : '/work?section=Services') }
        break
      }
      case 'log-hours': {
        const months = new Set(repos.services.list().map(row => row.service_month)), done = repos.serviceTimeLogs.list().some(row => row.work_date === today)
        add(days.slice(done ? 1 : 0, 10).filter(day => weekday(day) % 6 !== 0 && months.has(day.slice(0, 7))), 'Log today’s hours while you remember them.', '/work?section=Services'); break
      }
      case 'quotation-expiring': grouped(repos.projects.list().flatMap(project => repos.quotations.listByProject(project.id).filter(row => quotationStanding(row, today) === 'Sent' && row.valid_until).map(row => ({ day: addDays(row.valid_until!, -choice.before!), url: `/quotation-detail?id=${row.id}`,
        body: `${row.code} for ${project.name} expires ${choice.before ? `on ${showDate(row.valid_until!)}` : 'today'}.` }))), count => `${count} quotations expire soon.`, '/work?section=Projects'); break
      case 'open-orders': {
        const open = repos.orders.list().filter(row => (row.status === 'Draft' || row.status === 'Confirmed') && modules[row.kind === 'sale' ? 'sales_orders' : 'purchase_orders'])
        if (open.length) add(days.filter(day => weekday(day) === choice.weekday), `${many(open.length, 'order')} still open.`, open.length === 1 ? `/order?id=${open[0]!.id}` : `/work?section=${open[0]!.kind === 'sale' ? 'Sales' : 'Purchase'}%20Orders`)
        break
      }
      case 'low-stock': {
        const low = repos.catalog.list().filter(row => row.kind === 'goods' && row.minimum_stock != null && (row.stock ?? 0) < row.minimum_stock)
        if (low.length) add(days.filter(day => weekday(day) === choice.weekday), low.length === 1 ? `${low[0]!.name} is below its minimum stock.` : `${low.length} items are below their minimum stock.`, low.length === 1 ? `/catalog-item?id=${low[0]!.id}` : '/report?name=stock-summary')
        break
      }
      case 'tax-dates': {
        const early = (day: number) => days.map(item => addDays(item, choice.before!)).filter(item => Number(item.slice(8)) === day)
        for (const due of early(choice.gstDay!)) add([addDays(due, -choice.before!)], `GST is due on ${showDate(due)}.`, '/report?name=gst-summary&last=1')
        for (const due of early(choice.advanceDay!)) if (['03', '06', '09', '12'].includes(due.slice(5, 7))) add([addDays(due, -choice.before!)], `Advance tax is due on ${showDate(due)}.`, '/report?name=income-tax-summary')
        break
      }
      case 'backup': add(days.filter(day => weekday(day) === choice.weekday && (!settings.lastBackup || addDays(settings.lastBackup, 7) <= day)), 'Save a copy of your records.', '/backup'); break
    }
  }
  return plan.filter(item => item.at > now).sort((a, b) => a.at.localeCompare(b.at)).slice(0, MOST)
}
