import { CURRENCIES, type Currency } from '../domain'
import { showDate } from '../domain/dates'
import type { Repositories } from '../data/repositories'
import { accountStatement, cashFlow, customerStatement, invoiceRegister, payablesAgeing, paymentsReceived, profitAndLoss, receivablesAgeing, salesByCustomer, transfersAndExchange } from './money'
import { periodDates, type Period } from './period'
import { gstSales, gstSummary, incomeTaxSummary, tdsReport } from './tax'
import type { Report, ReportInput, ReportSpec } from './types'
import { expensesByCategory, peopleBalances, projectBilling, projectProfitability, purchaseOrders, quotationResults, retainerUsage, salesByItem, salesOrders, spendingByVendor, stockMovement, stockSummary, timeReport, unbilledExpenses } from './work'

export * from './types'
export * from './period'
export { reportPdf } from './pdf'
export { reportWorkbook } from './excel'
export { cellText } from './format'

export const REPORTS: readonly ReportSpec[] = [
  { key: 'profit-and-loss', title: 'Profit and Loss', detail: 'Income minus business expenses', group: 'Money', range: 'period', pick: 'currency', build: profitAndLoss },
  { key: 'cash-flow', title: 'Cash Flow', detail: 'Money in and out by month', group: 'Money', range: 'period', pick: 'account', build: cashFlow },
  { key: 'account-statement', title: 'Account Statement', detail: 'Every transaction with its balance', group: 'Money', range: 'period', pick: 'account', build: accountStatement },
  { key: 'payments-received', title: 'Payments Received', detail: 'Customer payments by date', group: 'Money', range: 'period', pick: 'currency', build: paymentsReceived },
  { key: 'transfers-and-exchange', title: 'Transfers and Exchange', detail: 'Between your accounts, with rates', group: 'Money', range: 'period', pick: 'none', build: transfersAndExchange },
  { key: 'invoice-register', title: 'Invoice Register', detail: 'All invoices with their status', group: 'Customers', range: 'period', pick: 'currency', build: invoiceRegister },
  { key: 'receivables-ageing', title: 'Receivables Ageing', detail: 'Who owes you, and for how long', group: 'Customers', range: 'day', pick: 'currency', build: receivablesAgeing },
  { key: 'customer-statement', title: 'Customer Statement', detail: 'One customer’s invoices and payments', group: 'Customers', range: 'period', pick: 'customer', build: customerStatement },
  { key: 'sales-by-customer', title: 'Sales by Customer', detail: 'Who you earn the most from', group: 'Customers', range: 'period', pick: 'currency', build: salesByCustomer },
  { key: 'project-profitability', title: 'Project Profitability', detail: 'Received minus costs, per project', group: 'Work', module: 'projects', range: 'all', pick: 'currency', build: projectProfitability },
  { key: 'project-billing-status', title: 'Project Billing Status', detail: 'Left to invoice and to collect', group: 'Work', module: 'projects', range: 'all', pick: 'currency', build: projectBilling },
  { key: 'quotations-won-and-lost', title: 'Quotations Won and Lost', detail: 'Results and win rate', group: 'Work', module: 'quotations', range: 'period', pick: 'currency', build: quotationResults },
  { key: 'time-report', title: 'Time Report', detail: 'Hours by service', group: 'Work', module: 'services', range: 'period', pick: 'none', build: timeReport },
  { key: 'retainer-usage', title: 'Retainer Usage', detail: 'Reserved hours against used', group: 'Work', module: 'services', range: 'period', pick: 'currency', build: retainerUsage },
  { key: 'expenses-by-category', title: 'Expenses by Category', detail: 'Business and personal spending', group: 'Spending', module: 'expenses', range: 'period', pick: 'currency', build: expensesByCategory },
  { key: 'unbilled-expenses', title: 'Unbilled Expenses', detail: 'Costs to invoice to customers', group: 'Spending', module: 'expenses', range: 'all', pick: 'currency', build: unbilledExpenses },
  { key: 'payables-ageing', title: 'Payables Ageing', detail: 'Bills you owe, and for how long', group: 'Spending', module: 'bills', range: 'day', pick: 'currency', build: payablesAgeing },
  { key: 'spending-by-vendor', title: 'Spending by Vendor', detail: 'Bills from each vendor', group: 'Spending', module: 'bills', range: 'period', pick: 'currency', build: spendingByVendor },
  { key: 'people-balances', title: 'People Balances', detail: 'Who owes whom', group: 'Spending', module: 'people', range: 'day', pick: 'currency', build: peopleBalances },
  { key: 'sales-by-item', title: 'Sales by Item', detail: 'What sells the most', group: 'Orders and Stock', module: 'catalog', range: 'period', pick: 'currency', build: salesByItem },
  { key: 'sales-order-report', title: 'Sales Order Report', detail: 'Customer orders and invoicing', group: 'Orders and Stock', module: 'sales_orders', range: 'period', pick: 'currency', build: salesOrders },
  { key: 'purchase-order-report', title: 'Purchase Order Report', detail: 'Supplier orders and bills', group: 'Orders and Stock', module: 'purchase_orders', range: 'period', pick: 'currency', build: purchaseOrders },
  { key: 'stock-summary', title: 'Stock Summary', detail: 'On hand, low stock and value', group: 'Orders and Stock', module: 'inventory', range: 'day', pick: 'currency', build: stockSummary },
  { key: 'stock-movement', title: 'Stock Movement', detail: 'Stock in and out', group: 'Orders and Stock', module: 'inventory', range: 'period', pick: 'none', build: stockMovement },
  { key: 'gst-sales-register', title: 'GST Sales Register', detail: 'Invoice details for GSTR-1', group: 'Tax', range: 'period', pick: 'none', currency: 'INR', build: gstSales },
  { key: 'gst-summary', title: 'GST Summary', detail: 'Net GST payable for GSTR-3B', group: 'Tax', range: 'period', pick: 'none', currency: 'INR', build: gstSummary },
  { key: 'tds-report', title: 'TDS Report', detail: 'Tax your customers deducted', group: 'Tax', range: 'period', pick: 'none', currency: 'INR', build: tdsReport },
  { key: 'income-tax-summary', title: 'Income Tax Summary', detail: 'Receipts and expenses for the year', group: 'Tax', range: 'year', pick: 'currency', build: incomeTaxSummary },
]

/** Currencies with an account or an invoice, in the app's order. */
export function reportCurrencies(repos: Repositories): Currency[] {
  const used = new Set<Currency>([...repos.bankAccounts.list(), ...repos.invoices.list()].map(row => row.currency))
  return CURRENCIES.filter(currency => used.has(currency))
}

/** Builds a report for a period, or as it stood on `day`. */
export function buildReport(spec: ReportSpec, input: Omit<ReportInput, 'from' | 'to'> & { period: Period; day: string; scope: string }): Report {
  const { period, day, scope, ...rest } = input, ranged = spec.range === 'period' || spec.range === 'year', currency = spec.currency ?? rest.currency
  const body = spec.build({ ...rest, currency, from: ranged ? period.from : '0000-01-01', to: ranged ? period.to : day })
  return { ...body, title: spec.title, scope, currency, period: ranged ? `${period.label}, ${periodDates(period)}` : `As of ${showDate(day)}` }
}
