// @ts-ignore Bun provides this module and the app scaffold omits Bun's type declarations.
import { expect, test } from 'bun:test'
import {
  accountReport, amountDueIn, bankLedger, calculateDashboard, calculateInvoice, calculateMonthlyReport, calculatePaymentSnapshot, calculatePortfolio, spendingByCategory,
  calculateProject, calculateService, calculateServiceSubtotal, convertMoney, crossRate, formatMoney, isFullyInvoiced, payableCurrencies,
  remainingIn, settleIn, shortPayPrompt, toMinorUnits, validateInvoiceCurrency, validateInvoiceLinks, validateInvoicePayment,
  validatePayment, validateService, withPairRate,
} from '../index'
import { receivedSoFar, uninvoicedFee } from '../project'
import { hideMoney } from '../money'
import type { CalculatedPayment, Currency, Expense, Invoice, Payment, Project, Service } from '../index'

// Anonymised sample records. Amounts are minor units (paise, fils).
const project: Project = {
  id: 'PRJ-1', name: 'Sample project', start_date: '2026-10-01', status: 'In Progress', customer_id: 'CUS-1',
  category_id: 'Web', agreed_hours: 100, rate_per_hour: 5_000, contract_currency: 'AED',
}
const invoice: Invoice = {
  id: 'INV-1', code: 'INV-0001', invoice_date: '2026-11-01', customer_id: 'CUS-1', currency: 'AED',
  billed_amount: 100_000, pay_to_bank_id: 'BNK-AED', invoice_pct: 0.2, bonus_received: null,
  alt_currency: null, alt_amount: null, project_id: project.id, service_ids: [],
}
/** The same invoice, also payable as ₹25,700. */
const dual: Invoice = { ...invoice, alt_currency: 'INR', alt_amount: 2_570_000 }
const basePayment: Payment = {
  id: 'PAY-1', code: 'PAY-0001', invoice_id: invoice.id, date_received: '2026-11-10', payer: 'Payer',
  bank_account_id: 'BNK-INR', amount: 2_570_000, status: 'Received',
}
const service: Service = {
  id: 'SVC-1', customer_id: 'CUS-1', description: 'Sample service', currency: 'AED', service_month: '2026-11',
  billing_period: 'Monthly', hours_reserved: 20, manual_billable_hours: 20, hourly_rate: 80_000,
  excess_hourly_rate: null, fixed_fee: null, linked_project_id: null,
}

function receive(target: Invoice, currency: Currency, amount: number, extra: Partial<Payment> = {}): CalculatedPayment {
  const payment = { ...basePayment, invoice_id: target.id, amount, ...extra }
  return { ...payment, ...calculatePaymentSnapshot(payment, { invoice: target, bank_currency: currency, project }) }
}

test('amounts round half away from zero and format per currency', () => {
  expect(toMinorUnits(1.005)).toBe(101)
  expect(formatMoney(1234567800, 'INR')).toBe('₹\u00A01,23,45,678')
  expect(formatMoney(-12345650, 'INR')).toBe('-₹\u00A01,23,456.50')
  expect(formatMoney(114900, 'AED')).toBe('\u20C3\u00A01,149.00')
  expect(formatMoney(114900, 'SAR')).toBe('\u20C1\u00A01,149.00')
  expect(formatMoney(-500, 'USD')).toBe('-US$\u00A05.00')
  expect(formatMoney(123456789, 'CAD')).toBe('CA$\u00A01,234,567.89')
  expect(formatMoney(100, 'AUD')).toBe('A$\u00A01.00')
  expect(formatMoney(100, 'EUR')).toBe('€\u00A01.00')
  expect(formatMoney(100, 'GBP')).toBe('£\u00A01.00')
})

test('day rates only suggest a second-currency amount', () => {
  const usd = { USD: 1, INR: 85, AED: 3.6725, EUR: 0.85 }
  expect(crossRate(usd, 'EUR', 'INR')).toBeCloseTo(100, 10)
  expect(crossRate(usd, 'GBP', 'INR')).toBeNull()
  expect(convertMoney(10000, 'USD', 'INR', usd)).toBe(850000)
  expect(crossRate(withPairRate(usd, 'AED', 'INR', 23), 'AED', 'INR')).toBeCloseTo(23, 10)
})

test('an invoice is payable in its own currency and, if set, one second currency', () => {
  expect(payableCurrencies(invoice)).toEqual(['AED'])
  expect(payableCurrencies(dual)).toEqual(['AED', 'INR'])
  expect(amountDueIn(dual, 'INR')).toBe(2_570_000)
  expect(amountDueIn(dual, 'USD')).toBeNull()
  // Paying the second-currency amount covers the billed amount exactly; half covers half.
  expect(settleIn(dual, 'INR', 2_570_000)).toBe(100_000)
  expect(settleIn(dual, 'INR', 1_285_000)).toBe(50_000)
  expect(settleIn(invoice, 'INR', 2_570_000)).toBeNull()
})

test('a payment is in its bank currency and only a payable currency is accepted', () => {
  const inr = receive(dual, 'INR', 2_570_000)
  expect(inr).toMatchObject({ currency: 'INR', amount: 2_570_000, settled_invoice_ccy: 100_000, project_credit: 100_000 })
  expect(calculateInvoice(dual, [inr])).toMatchObject({ status: 'PAID', receivable: 0, paid_currency: 'INR', applied: 100_000 })

  const aed = receive(dual, 'AED', 100_000)
  expect(calculateInvoice(dual, [aed])).toMatchObject({ status: 'PAID', paid_currency: 'AED' })

  expect(validatePayment({ ...basePayment, bank_currency: 'INR', invoice: dual }).invoice_check).toBe('')
  expect(validatePayment({ ...basePayment, bank_currency: 'INR', invoice }).invoice_check)
    .toBe('This invoice is paid in AED. Choose an account in that currency.')
  expect(validatePayment({ ...basePayment, bank_currency: 'USD', invoice: dual }).invoice_check)
    .toBe('This invoice is paid in AED or INR. Choose an account in that currency.')
})

test('a partial second-currency payment leaves the rest in that currency', () => {
  const part = receive(dual, 'INR', 1_000_000)
  expect(calculateInvoice(dual, [part])).toMatchObject({
    status: 'PARTIALLY PAID', receivable: 1_570_000, paid_currency: 'INR',
  })
})

for (const [currency, target] of [['AED', invoice], ['INR', dual]] as const) {
  test(`a ${currency} shortfall under 1.00 can be accepted and closes the project share`, () => {
    const due = amountDueIn(target, currency)!
    const short = [receive(target, currency, due - 50)]
    expect(shortPayPrompt(target, short)).toEqual({ shortfall: 50, currency })
    expect(calculateInvoice(target, short).status).toBe('PARTIALLY PAID')

    const approved = { ...target, short_pay_approved_at: '2026-12-19T12:00:00Z', short_pay_amount: 50 }
    const calculation = calculateInvoice(approved, short)
    expect(calculation).toMatchObject({ status: 'PAID', paid_milestone_pct: 0.2, pdf_title: 'Payment Receipt' })
    const contract = { ...project, agreed_hours: 1, rate_per_hour: 100_000 }
    expect(calculateProject(contract, [{ invoice: approved, calculation }], short))
      .toMatchObject({ currency: 'AED', balance: 0, paid_milestone_pct: 0.2 })

    expect(shortPayPrompt(target, [receive(target, currency, due - 100)])).toBeNull()
  })
}

test('the uninvoiced fee leaves out services, reimbursed costs and other projects', () => {
  const part: Invoice = { ...invoice, project_id: project.id, currency: project.contract_currency!, service_ids: [], billed_amount: 60_000, reimbursement_amount: 10_000 }
  const withService: Invoice = { ...part, id: 'INV-8', service_ids: ['SRV-1'], billed_amount: 30_000, reimbursement_amount: 0 }
  const other: Invoice = { ...part, id: 'INV-9', project_id: 'PRJ-9' }
  const rows = [{ invoice: part, calculation: { service_subtotal: null } }, { invoice: withService, calculation: { service_subtotal: 20_000 } }, { invoice: other, calculation: { service_subtotal: null } }]
  expect(uninvoicedFee(project, 200_000, rows)).toBe(140_000)
  expect(uninvoicedFee(project, 50_000, rows)).toBe(0)
  expect(uninvoicedFee(project, null, rows)).toBeNull()
})

test('a void reversal returns the invoice to unpaid', () => {
  const original = receive(dual, 'INR', 2_570_000, { voided_at: '2026-11-11T00:00:00Z' })
  const reversal: CalculatedPayment = {
    ...original, id: 'PAY-2', amount: -original.amount, voided_at: null, reverses_payment_id: original.id,
    settled_invoice_ccy: -original.settled_invoice_ccy!, project_credit: -original.project_credit!,
  }
  expect(calculateInvoice(dual, [original, reversal])).toMatchObject({ status: 'UNPAID', receivable: 100_000, applied: 0 })
  expect(calculateProject(project, [], [original, reversal]).received).toBe(0)
})

test('invoice currency rules: project and services in the invoice currency, bank in a payable one', () => {
  expect(validateInvoiceCurrency(dual, 'AED', ['AED'], 'INR')).toEqual([])
  expect(validateInvoiceCurrency(invoice, 'INR', [], 'AED')).toEqual(['This project is in INR. Bill it in INR.'])
  expect(validateInvoiceCurrency(invoice, null, ['INR'], 'AED')).toEqual(['Every service on this invoice must be in AED.'])
  expect(validateInvoiceCurrency(invoice, null, [], 'INR')).toEqual(['Choose a pay-to account in AED.'])
  expect(validateInvoiceCurrency({ ...invoice, alt_currency: 'INR' }, null, [], 'AED'))
    .toEqual(['Enter the amount in the second currency.'])
  expect(validateInvoiceCurrency({ ...invoice, alt_currency: 'AED', alt_amount: 1 }, null, [], 'AED'))
    .toEqual(['Choose a second currency different from the invoice currency.'])
})

test('services in another currency leave the subtotal unknown instead of converting', () => {
  const combined = { ...invoice, service_ids: [service.id, service.id] }
  expect(calculateServiceSubtotal(combined, [{ id: service.id, currency: 'AED', amount: 30_000 }])).toBe(30_000)
  expect(calculateServiceSubtotal(combined, [{ id: service.id, currency: 'INR', amount: 30_000 }])).toBeNull()
})

test('a combined payment credits the project its share, bonus included', () => {
  const combined = { ...invoice, billed_amount: 100_000, bonus_received: 20_000, service_ids: [service.id] }
  const services = [{ id: service.id, currency: 'AED' as const, amount: 30_000 }]
  const payment = { ...basePayment, amount: 120_000 }
  const snapshot = calculatePaymentSnapshot(payment, { invoice: combined, bank_currency: 'AED', project, services })
  expect(snapshot).toEqual({ currency: 'AED', settled_invoice_ccy: 120_000, project_credit: 90_000 })
  expect(calculateInvoice(combined, [{ ...payment, ...snapshot }], services))
    .toMatchObject({ status: 'PAID', paid_bonus: 20_000, project_share: 0.75 })
})

test('service logs override manual hours and excess requires an excess rate', () => {
  const logs = [
    { service_id: service.id, work_date: '2025-12-08', hours: 22.25 },
    { service_id: 'other', work_date: '2025-12-09', hours: 3 },
  ]
  expect(calculateService(service, logs)).toMatchObject({ hours_utilized: 22.25, excess_hours: 2.25, amount: null })
  expect(validateService(service, logs)).toEqual(['Enter the excess hourly rate.'])
  expect(calculateService({ ...service, excess_hourly_rate: 10_000 }, logs).amount).toBe(1_622_500)
})

test('invoice links check customers, existence and services already billed', () => {
  const linked = { ...invoice, service_ids: [service.id] }
  const otherCustomer = { ...service, id: 'SVC-2', customer_id: 'CUS-2' }
  expect(validateInvoiceLinks(linked, project, [service], [])).toEqual([])
  expect(validateInvoiceLinks({ ...linked, service_ids: [service.id, 'SVC-2'] }, project, [service, otherCustomer], []))
    .toEqual(['These belong to different customers.'])
  expect(validateInvoiceLinks({ ...invoice, project_id: null }, null, [], [])).toEqual(['Add an item or select a project or service.'])
  expect(validateInvoiceLinks(linked, project, [], [])).toEqual(['Check the selected services.'])
  expect(validateInvoiceLinks({ ...linked, id: 'INV-2' }, project, [service], [linked]))
    .toEqual(['A selected service is already on another invoice.'])
})

test('an invoice takes payments until it is paid; a reversal opens it again', () => {
  const pay = (id: string, amount: number, currency: Currency, earlier: CalculatedPayment[], target: Invoice): CalculatedPayment => {
    const payment = { ...basePayment, id, code: id, invoice_id: target.id, amount, status: 'Received' as const, voided_at: null, reverses_payment_id: null }
    return { ...payment, ...calculatePaymentSnapshot(payment, { invoice: target, bank_currency: currency, project, payments: earlier }) }
  }
  const target: Invoice = { ...invoice, currency: 'INR', billed_amount: 1_000_001, bonus_received: null, alt_currency: 'AED', alt_amount: 43_333 }
  const first = pay('P1', 400_000, 'INR', [], target)
  expect(calculateInvoice(target, [first])).toMatchObject({ status: 'PARTIALLY PAID', receivable: 600_001 })
  expect(validateInvoicePayment(target, [first])).toEqual([])
  // The rest arrives in the second currency: the exact remainder closes the invoice with nothing left over.
  const rest = remainingIn(target, [first], 'AED')!
  const second = pay('P2', rest, 'AED', [first], target)
  expect(first.settled_invoice_ccy! + second.settled_invoice_ccy!).toBe(target.billed_amount)
  for (const order of [[first, second], [second, first]]) {
    expect(calculateInvoice(target, order)).toMatchObject({ status: 'PAID', receivable: 0, paid_currency: 'INR' })
  }
  expect(validateInvoicePayment(target, [first, second])).toEqual(['This invoice is already paid in full.'])
  const voided = [{ ...first, voided_at: '2026-12-20' }, second,
    { ...first, id: 'P3', amount: -first.amount, settled_invoice_ccy: -first.settled_invoice_ccy!, reverses_payment_id: 'P1' }]
  expect(validateInvoicePayment(target, voided)).toEqual([])
  expect(calculateInvoice(target, voided).status).toBe('PARTIALLY PAID')
})

test('splitting a payment credits the project exactly what one payment would', () => {
  const target: Invoice = { ...invoice, currency: 'INR', billed_amount: 100_001, bonus_received: 5_000, alt_currency: null, alt_amount: null, reimbursement_amount: 33_333 }
  const inr = { ...project, contract_currency: 'INR' as const }
  const run = (amounts: number[]) => amounts.reduce<CalculatedPayment[]>((done, amount, index) => {
    const payment = { ...basePayment, id: 'S' + index, code: 'S' + index, invoice_id: target.id, amount, status: 'Received' as const, voided_at: null, reverses_payment_id: null }
    return [...done, { ...payment, ...calculatePaymentSnapshot(payment, { invoice: target, bank_currency: 'INR', project: inr, payments: done }) }]
  }, [])
  const credit = (payments: CalculatedPayment[]) => payments.reduce((sum, payment) => sum + payment.project_credit!, 0)
  const whole = credit(run([105_001]))
  expect(whole).toBe(71_668)
  expect(credit(run([33_334, 33_333, 38_334]))).toBe(whole)
  expect(credit(run([100_001, 5_000]))).toBe(whole)
})

const expenses: Expense[] = [
  { month: '2026-11', currency: 'INR', personal: 1_000_000, business: 200_000 },
  { month: '2026-11', currency: 'AED', personal: 0, business: 50_000 },
]

test('monthly reports keep each currency apart', () => {
  const payments = [receive(dual, 'INR', 2_570_000), receive({ ...invoice, id: 'INV-2' }, 'AED', 100_000)]
  const inr = calculateMonthlyReport('2026-11', '2026-12', 'INR', 500_000, payments, expenses)
  expect(inr[0]).toMatchObject({ currency: 'INR', income: 2_570_000, expenses: 1_200_000, left_over: 1_370_000, savings_balance: 1_870_000 })
  expect(inr[1]).toMatchObject({ income: 0, expenses: 0, savings_balance: 1_870_000, status: '–' })
  const aed = calculateMonthlyReport('2026-11', '2026-11', 'AED', 0, payments, expenses)
  expect(aed[0]).toMatchObject({ income: 100_000, expenses: 50_000, savings_balance: 50_000, status: 'On track' })
})

test('an account report carries each month into the next and ends at the account balance', () => {
  const bank = { id: 'BNK-INR', currency: 'INR' as const, opening_balance: 10_000 }
  const paid = (id: string, amount: number, date_received: string | null, extra: Partial<CalculatedPayment> = {}): CalculatedPayment =>
    ({ ...receive(dual, 'INR', 2_570_000), id, amount, date_received, bank_account_id: bank.id, status: 'Received', ...extra })
  const payments = [
    paid('A', 50_000, '2026-10-05'), paid('B', 20_000, '2026-12-01'),
    // A reversal takes the money out again; pending money and other accounts do not count.
    paid('C', 5_000, '2026-12-02'), paid('D', -5_000, '2026-12-03'),
    paid('E', 9_000, null, { status: 'Pending' }), paid('F', 7_000, '2026-12-04', { bank_account_id: 'BNK-2' }),
  ]
  const spent = [{ month: '2026-12', currency: 'INR' as const, business: 3_000, personal: 1_000, bank_account_id: bank.id }]
  const report = accountReport([bank], payments, spent, [])
  expect(report.months.map(row => [row.month, row.change, row.closing])).toEqual([['2026-10', 50_000, 60_000], ['2026-12', 16_000, 76_000]])
  expect(report).toMatchObject({ opening: 10_000, received: 70_000, business: 3_000, personal: 1_000, balance: 76_000 })
  expect(report.balance).toBe(bankLedger(bank, payments, spent, []).balance)
  expect(accountReport([bank], [], [], [])).toMatchObject({ balance: 10_000, months: [] })
  // A receipt without a date still counts in the balance, though in no month.
  const undated = [...payments, paid('G', 4_000, null)], withUndated = accountReport([bank], undated, spent, [])
  expect(withUndated).toMatchObject({ received: 74_000, balance: 80_000 })
  expect(withUndated.months.at(-1)!.closing).toBe(80_000)
  expect(withUndated.balance).toBe(bankLedger(bank, undated, spent, []).balance)
})

test('spending by category stays in one currency and adds up to all spending', () => {
  const row = (month: string, personal: number, business: number, category_id?: string | null, currency: 'INR' | 'AED' = 'INR') => ({ month, currency, personal, business, category_id })
  const names = [{ id: 'food', name: 'Food' }, { id: 'apps', name: 'Apps' }]
  const spent = [row('2026-11', 100, 0, 'food'), row('2026-12', 0, 500, 'apps'), row('2026-12', 50, 0, 'food'), row('2026-12', 700, 0), row('2026-12', 0, 20, 'deleted'),
    row('2026-12', 0, 900, 'apps', 'AED'), row('2026-10', 0, 40, 'apps')]
  expect(spendingByCategory(spent, names, 'INR', '2026-11', '2026-12')).toEqual([{ name: 'Apps', amount: 500 }, { name: 'Food', amount: 150 }, { name: null, amount: 720 }])
})

test('the dashboard has one card per currency and never adds currencies together', () => {
  const pending = { ...basePayment, id: 'PAY-3', invoice_id: 'INV-3', status: 'Pending' as const, amount: 30_000, bank_account_id: 'BNK-AED' }
  const payments = [
    receive(dual, 'INR', 2_570_000),
    { ...pending, ...calculatePaymentSnapshot(pending, { invoice: { ...invoice, id: 'INV-3' }, bank_currency: 'AED' }) },
  ]
  const calculation = calculateProject(project, [{ invoice: dual, calculation: calculateInvoice(dual, payments) }], payments)
  const portfolio = calculatePortfolio(['Web'], [{ project, calculation }])
  expect(portfolio.totals).toMatchObject({ committed_count: 1, committed: { AED: 500_000 }, received: { AED: 100_000 } })
  const months = { INR: calculateMonthlyReport('2026-11', '2026-11', 'INR', 500_000, payments, expenses) }
  const dashboard = calculateDashboard({
    payments, expenses, months, portfolio, opening_savings: { INR: 500_000 }, payment_data_checks: ['', 'Add date.'],
  })
  expect(dashboard.cards.map(card => card.currency)).toEqual(['INR', 'AED'])
  expect(dashboard.cards[0]).toMatchObject({ income_received: 2_570_000, expenses: 1_200_000, savings_balance: 1_870_000 })
  expect(dashboard.cards[1]).toMatchObject({ income_received: 0, pending_income: 30_000, left_to_collect: 400_000 })
  expect(dashboard.rows_to_review).toBe(1)
})

test('a project is fully invoiced only when its own fee is billed', () => {
  const billed = (amount: number, extra: Partial<Invoice> = {}, service_subtotal: number | null = null) =>
    ({ invoice: { ...invoice, billed_amount: amount, ...extra }, calculation: { service_subtotal } })
  expect(isFullyInvoiced(project, 500_000, [billed(500_000)])).toBe(true)
  expect(isFullyInvoiced(project, 500_000, [billed(200_000), billed(300_000)])).toBe(true)
  expect(isFullyInvoiced(project, 500_000, [billed(499_999)])).toBe(true)
  expect(isFullyInvoiced(project, 500_000, [billed(499_900)])).toBe(false)
  // Reimbursed costs and services on the invoice do not use up the fee.
  expect(isFullyInvoiced(project, 500_000, [billed(500_000, { reimbursement_amount: 50_000 })])).toBe(false)
  expect(isFullyInvoiced(project, 500_000, [billed(500_000, { service_ids: ['SVC-1'] }, 80_000)])).toBe(false)
  expect(isFullyInvoiced(project, 500_000, [billed(500_000, { project_id: 'PRJ-2' })])).toBe(false)
  expect(isFullyInvoiced(project, null, [billed(500_000)])).toBe(false)
})

test('a hidden amount keeps its currency and gives away neither its size nor its sign', () => {
  for (const amount of [0, 5, 99_999, 1_234_567_890, -250_000]) {
    expect(hideMoney(amount, 'INR')).toBe('\u20B9\u00A0\u2022\u2022\u2022\u2022')
    expect(hideMoney(amount, 'AED')).toBe('\u20C3\u00A0\u2022\u2022\u2022\u2022')
    expect(hideMoney(amount, 'USD')).toBe('US$\u00A0\u2022\u2022\u2022\u2022')
  }
  for (const [received, balance] of [[0, 300_000], [180_000, 120_000], [300_000, 0]] as const) {
    const { amount, rest } = receivedSoFar({ currency: 'AED', expected: 300_000, received, balance }, true)
    expect(amount + rest).not.toMatch(/\d/)
  }
})

test('a project states what it has been paid in one line', () => {
  const say = (received: number, expected: number | null, balance: number | null, currency: 'INR' | 'AED' | null = 'INR') => {
    const { amount, rest } = receivedSoFar({ currency, expected, received, balance })
    return `${amount} ${rest}`.trim()
  }
  expect(say(20_000_000, 30_000_000, 10_000_000)).toBe('\u20B9\u00A02,00,000 of 3,00,000 received')
  expect(say(180_000, 300_000, 120_000, 'AED')).toBe('\u20C3\u00A01,800.00 of 3,000.00 received')
  expect(say(0, 30_000_000, 30_000_000)).toBe('\u20B9\u00A03,00,000 quoted')
  expect(say(30_000_000, 30_000_000, 0)).toBe('\u20B9\u00A03,00,000 received in full')
  expect(say(500_000, null, null)).toBe('\u20B9\u00A05,000 received')
  expect(say(0, null, null)).toBe('No Quote')
  expect(say(0, null, null, null)).toBe('No Quote')
})
