// @ts-ignore Bun provides this module and the app scaffold omits Bun's type declarations.
import { expect, test } from 'bun:test'
import {
  amountDueIn, calculateDashboard, calculateInvoice, calculateMonthlyReport, calculatePaymentSnapshot, calculatePortfolio,
  calculateProject, calculateService, calculateServiceSubtotal, convertMoney, crossRate, formatMoney, payableCurrencies,
  settleIn, shortPayPrompt, toMinorUnits, validateInvoiceCurrency, validateInvoiceLinks, validateInvoicePayment,
  validatePayment, validateService, withPairRate,
} from '../index'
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
  expect(formatMoney(1234567800, 'INR')).toBe('₹1,23,45,678')
  expect(formatMoney(-12345650, 'INR')).toBe('-₹1,23,456.50')
  expect(formatMoney(114900, 'AED')).toBe('\u20C31,149.00')
  expect(formatMoney(114900, 'SAR')).toBe('\u20C11,149.00')
  expect(formatMoney(-500, 'USD')).toBe('-US$5.00')
  expect(formatMoney(123456789, 'CAD')).toBe('CA$1,234,567.89')
  expect(formatMoney(100, 'AUD')).toBe('A$1.00')
  expect(formatMoney(100, 'EUR')).toBe('€1.00')
  expect(formatMoney(100, 'GBP')).toBe('£1.00')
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
    .toBe('This invoice is paid in AED. Choose a bank in that currency.')
  expect(validatePayment({ ...basePayment, bank_currency: 'USD', invoice: dual }).invoice_check)
    .toBe('This invoice is paid in AED or INR. Choose a bank in that currency.')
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
    expect(calculation).toMatchObject({ status: 'PAID', paid_milestone_pct: 0.2, pdf_title: 'Payment receipt' })
    const contract = { ...project, agreed_hours: 1, rate_per_hour: 100_000 }
    expect(calculateProject(contract, [{ invoice: approved, calculation }], short))
      .toMatchObject({ currency: 'AED', balance: 0, paid_milestone_pct: 0.2 })

    expect(shortPayPrompt(target, [receive(target, currency, due - 100)])).toBeNull()
  })
}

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
  expect(validateInvoiceCurrency(invoice, null, [], 'INR')).toEqual(['Choose a pay-to bank in AED.'])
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
  expect(validateInvoiceLinks({ ...invoice, project_id: null }, null, [], [])).toEqual(['Choose at least one project or service.'])
  expect(validateInvoiceLinks(linked, project, [], [])).toEqual(['Check the selected services.'])
  expect(validateInvoiceLinks({ ...linked, id: 'INV-2' }, project, [service], [linked]))
    .toEqual(['A selected service is already on another invoice.'])
})

test('one payment per invoice; a reversal frees the slot', () => {
  const candidate = { ...basePayment, id: 'candidate' }
  expect(validateInvoicePayment(candidate, [basePayment])).toEqual(['This invoice already has a payment.'])
  const reversal = { ...basePayment, id: 'reversal', reverses_payment_id: basePayment.id }
  expect(validateInvoicePayment(candidate, [basePayment, reversal])).toEqual([])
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
