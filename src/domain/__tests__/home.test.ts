// @ts-ignore Bun provides this module and the app scaffold omits Bun's type declarations.
import { expect, test } from 'bun:test'
import { calculateMonthlyReport } from '../dashboard'
import { attentionItems, bankMonthInsights, buildChartSeries, monthComparison, onTrackStreak } from '../home'
import type { CalculatedPayment, Invoice, Project, Service } from '../types'

const invoice: Invoice = {
  id: 'inv-fox', code: 'INV-FOX', invoice_date: '2026-11-20', customer_id: 'fictional-client',
  currency: 'USD', billed_amount: 10_000, pay_to_bank_id: 'fictional-bank', invoice_pct: null,
  bonus_received: null, alt_currency: null, alt_amount: null, project_id: null, service_ids: [],
}
const payment: CalculatedPayment = {
  id: 'pay-fox', code: 'PAY-FOX', invoice_id: invoice.id, date_received: null,
  payer: 'Fox Studio', bank_account_id: 'fictional-bank', amount: 10_000, currency: 'USD',
  status: 'Pending', settled_invoice_ccy: null, project_credit: null,
}
const project: Project = {
  id: 'project-owl', name: 'Owl illustrations', start_date: null, status: 'In Progress',
  customer_id: 'fictional-client', category_id: null, agreed_hours: null,
  rate_per_hour: 5_000, contract_currency: 'USD',
}
const service: Service = {
  id: 'service-wren', description: 'Wren editing', customer_id: 'fictional-client', currency: 'USD',
  service_month: '2026-12', billing_period: 'One-off', hours_reserved: null, manual_billable_hours: null,
  hourly_rate: 7_500, excess_hourly_rate: null, fixed_fee: null, linked_project_id: null,
}

test('attention ignores voided payments, paid and recent invoices, and computable work', () => {
  const items = attentionItems({
    today: '2026-12-20',
    payments: [
      payment,
      { ...payment, id: 'voided', voided_at: '2026-12-01' },
      { ...payment, id: 'paid', invoice_id: 'fully-paid', status: 'Received', settled_invoice_ccy: 10_000 },
    ],
    invoices: [
      invoice,
      { ...invoice, id: 'oldest', invoice_date: '2026-10-01' },
      { ...invoice, id: 'too-recent', invoice_date: '2026-11-21' },
      { ...invoice, id: 'fully-paid' },
    ],
    projects: [
      project,
      { ...project, id: 'completed', status: 'Completed', agreed_hours: 5, rate_per_hour: null },
      { ...project, id: 'quoted', status: 'Quotation Sent' },
      { ...project, id: 'computable', agreed_hours: 0 },
    ],
    services: [
      service,
      { ...service, id: 'fixed', fixed_fee: 0 },
      { ...service, id: 'logged' },
    ],
    logs: [{ service_id: 'logged', work_date: '2026-12-02', hours: 1 }],
  })

  expect(items.map(({ kind, id }) => [kind, id])).toEqual([
    ['payment', payment.id], ['invoice', 'oldest'], ['invoice', invoice.id],
    ['project', 'completed'], ['project', project.id], ['service', service.id],
  ])
  expect(items[2]).toMatchObject({ ageDays: 30, currency: 'USD', amount: 10_000 })
})

function reports() {
  return calculateMonthlyReport('2025-11', '2026-04', 'USD', 0, [
    { ...payment, date_received: '2025-11-01', status: 'Received', amount: 1_000 },
    { ...payment, date_received: '2026-01-01', status: 'Received', amount: 2_000 },
    { ...payment, date_received: '2026-02-01', status: 'Received', amount: 3_000 },
    { ...payment, date_received: '2026-02-01', status: 'Received', currency: 'EUR', amount: 9_000 },
  ], [
    { month: '2025-12', currency: 'USD', business: 900, personal: 100 },
    { month: '2026-01', currency: 'USD', business: 600, personal: 400 },
    { month: '2026-02', currency: 'USD', business: 400, personal: 100 },
  ])
}

test('month comparison uses adjacent calendar months in the given currency', () => {
  expect(monthComparison(reports(), '2026-02')).toEqual({
    income: 3_000, expenses: 500, previousIncome: 2_000, previousExpenses: 1_000,
    incomeChangePct: 50, expensesChangePct: -50,
  })
  expect(monthComparison(reports(), '2026-01')).toMatchObject({
    previousExpenses: 1_000, incomeChangePct: null, expensesChangePct: 0,
  })
  expect(monthComparison(reports(), '2026-03')).toMatchObject({
    income: 0, expenses: 0, incomeChangePct: -100, expensesChangePct: -100,
  })
})

test('month comparison has no percentage for missing or zero previous values', () => {
  expect(monthComparison(reports(), '2025-11')).toEqual({
    income: 1_000, expenses: 0, previousIncome: 0, previousExpenses: 0,
    incomeChangePct: null, expensesChangePct: null,
  })
  expect(monthComparison([], '2026-12')).toMatchObject({ incomeChangePct: null, expensesChangePct: null })
})

test('streak stops on Overspent, a missing month, or a second inactive month', () => {
  const months = reports()
  expect(onTrackStreak(months, '2026-02')).toBe(2)
  expect(onTrackStreak(months, '2026-03')).toBe(2)
  expect(onTrackStreak(months, '2026-04')).toBe(0)
  expect(onTrackStreak(months, '2025-12')).toBe(0)
  expect(onTrackStreak(months.filter(report => report.month !== '2026-03'), '2026-03')).toBe(2)
  expect(onTrackStreak(months.filter(report => report.month !== '2026-01'), '2026-02')).toBe(1)
  expect(onTrackStreak([], '2026-03')).toBe(0)
})

test('6M chart rolls across years, fills gaps, and ends at the requested month', () => {
  const input = reports().filter(report => report.month !== '2025-12').reverse()
  expect(buildChartSeries(input, '6M', '2026-02')).toEqual([
    { month: '2025-09', label: 'Sep', income: 0, expenses: 0 },
    { month: '2025-10', label: 'Oct', income: 0, expenses: 0 },
    { month: '2025-11', label: 'Nov', income: 1_000, expenses: 0 },
    { month: '2025-12', label: 'Dec', income: 0, expenses: 0 },
    { month: '2026-01', label: 'Jan', income: 2_000, expenses: 1_000 },
    { month: '2026-02', label: 'Feb', income: 3_000, expenses: 500 },
  ])
})

test('12M rolls back eleven months and Year starts in January', () => {
  const rolling = buildChartSeries(reports(), '12M', '2026-02')
  expect(rolling).toHaveLength(12)
  expect(rolling[0]?.month).toBe('2025-03')
  expect(rolling[11]?.month).toBe('2026-02')
  const year = buildChartSeries(reports(), 'Year', '2026-02')
  expect(year.map(point => point.month)).toEqual(['2026-01', '2026-02'])
  expect(buildChartSeries([], 'Year', '2026-01')).toEqual([
    { month: '2026-01', label: 'Jan', income: 0, expenses: 0 },
  ])
})

test('monthly bank insights separate project spending and transfers without mixing accounts or currencies', () => {
  const base={bank_account_id:'fictional-bank',currency:'USD' as const}
  const data=bankMonthInsights({
    bankId:base.bank_account_id, month:'2026-12',currency:'USD',
    payments:[
      {...payment,...base,status:'Received',date_received:'2026-12-02',amount:10_000},
      {...payment,...base,status:'Received',date_received:'2026-12-03',amount:-1_000,reverses_payment_id:'pay-fox'},
      {...payment,...base,status:'Pending',date_received:'2026-12-04',amount:5_000},
      {...payment,...base,status:'Received',date_received:'2026-11-02',amount:9_000},
      {...payment,...base,bank_account_id:'other-bank',status:'Received',date_received:'2026-12-02',amount:20_000},
    ],
    expenses:[
      {...base,month:'2026-12',business:3_000,personal:1_500},
      {...base,month:'2026-11',business:400,personal:600},
      {...base,currency:'EUR',month:'2026-12',business:9_000,personal:9_000},
    ],
    projectExpenses:[
      {...base,expense_date:'2026-12-01',kind:'project',amount:2_000},
      {...base,expense_date:'2026-12-01',kind:'freelance',amount:1_000},
      {...base,expense_date:'2026-11-01',kind:'project',amount:300},
    ],
    transfers:[
      {from_bank_id:'other',to_bank_id:base.bank_account_id,transfer_date:'2026-12-01',sent_amount:400,received_amount:800},
      {from_bank_id:base.bank_account_id,to_bank_id:'other',transfer_date:'2026-12-02',sent_amount:1_200,received_amount:2_500},
      {from_bank_id:base.bank_account_id,to_bank_id:'other',transfer_date:'2026-11-02',sent_amount:5_000,received_amount:5_000},
    ],
  })
  expect(data).toEqual({business:1000, project:2000, personal:1500, total:4500, receipts:9000, income:0, others:0, incoming:800, outgoing:1200, cashChange:4100})
})
