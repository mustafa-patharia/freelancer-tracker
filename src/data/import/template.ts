import { CURRENCIES, PROJECT_STATUSES } from '../../domain/types'

/**
 * The import template: one sheet per kind of record, in the order they depend on each other.
 * Records link by the codes people already use (customer code, bank code, invoice number),
 * never by database ids, so a sheet written by hand or exported from another tool works.
 */
export type CellKind = 'text' | 'money' | 'number' | 'percent' | 'date' | 'month' | 'currency' | 'choice' | 'codes'

export interface TemplateColumn {
  key: string
  label: string
  kind: CellKind
  required?: boolean
  choices?: readonly string[]
  hint: string
}

export type SheetKey =
  | 'customers' | 'banks' | 'projects' | 'services' | 'timeLogs' | 'invoices' | 'payments' | 'transfers' | 'expenseItems' | 'expenses' | 'settings'

export interface TemplateSheet {
  key: SheetKey
  name: string
  about: string
  columns: readonly TemplateColumn[]
}

const currency = (key: string, label: string, required = true, hint = `One of ${CURRENCIES.join(', ')}.`): TemplateColumn =>
  ({ key, label, kind: 'currency', required, choices: CURRENCIES, hint })

const yesNo = (key: string, label: string, hint: string): TemplateColumn => ({ key, label, kind: 'choice', choices: ['Yes', 'No'], hint })

export const TEMPLATE_SHEETS: readonly TemplateSheet[] = [
  {
    key: 'customers', name: 'Customers', about: 'The people and companies you bill.',
    columns: [
      { key: 'code', label: 'Customer code', kind: 'text', required: true, hint: 'Your short code for the customer, such as C-001. Other sheets use it to link.' },
      { key: 'client_name', label: 'Client name', kind: 'text', required: true, hint: 'The name you know them by.' },
      { key: 'billing_name', label: 'Billing name', kind: 'text', hint: 'Legal name printed on invoices, if different.' },
      { key: 'billing_address', label: 'Billing address', kind: 'text', hint: '' },
      { key: 'billing_email', label: 'Billing email', kind: 'text', hint: '' },
      { key: 'tax_id', label: 'Tax ID', kind: 'text', hint: '' },
      { key: 'mobile', label: 'Mobile', kind: 'text', hint: 'With country code, used for WhatsApp.' },
      { key: 'website', label: 'Website', kind: 'text', hint: '' },
      { key: 'default_payer', label: 'Default payer', kind: 'text', hint: 'Who usually sends the money, if not the customer.' },
    ],
  },
  {
    key: 'banks', name: 'Payment Methods', about: 'Bank accounts and cash you keep money in. A payment takes the currency of its account.',
    columns: [
      { key: 'code', label: 'Bank code', kind: 'text', required: true, hint: 'Your short code, such as BNK-INR or CSH-AED. Other sheets use it to link.' },
      { key: 'kind', label: 'Account type', kind: 'choice', choices: ['Bank', 'Cash'], hint: 'Bank or Cash. Empty means Bank.' },
      currency('currency', 'Currency', true, 'The currency this account holds.'),
      { key: 'opening_balance', label: 'Opening balance', kind: 'money', hint: 'Balance before tracking starts, in this account’s currency.' },
      { key: 'holder', label: 'Account holder', kind: 'text', hint: 'Required for a bank account, not used for cash.' },
      { key: 'bank_name', label: 'Bank name', kind: 'text', required: true, hint: 'For cash, what you call it, such as Cash in Hand.' },
      { key: 'account_number', label: 'Account number', kind: 'text', hint: '' },
      { key: 'ifsc_swift', label: 'IFSC / SWIFT', kind: 'text', hint: '' },
      { key: 'iban', label: 'IBAN', kind: 'text', hint: '' },
      { key: 'upi_id', label: 'UPI ID', kind: 'text', hint: '' },
      { key: 'nickname', label: 'Nickname', kind: 'text', hint: 'How the app shows the account.' },
      yesNo('use_for_expenses', 'Use for expenses', 'Empty means Yes.'),
      yesNo('receive_payments', 'Receive invoice payments', 'Empty means Yes.'),
      yesNo('show_on_dashboard', 'Show on dashboard', 'Empty means Yes.'),
    ],
  },
  {
    key: 'projects', name: 'Projects', about: 'Fixed-price or hourly work, billed in milestones.',
    columns: [
      { key: 'name', label: 'Project', kind: 'text', required: true, hint: 'Project name. Invoices and services link to it by this name.' },
      { key: 'customer', label: 'Customer code', kind: 'text', required: true, hint: 'From the Customers sheet.' },
      { key: 'status', label: 'Status', kind: 'choice', required: true, choices: PROJECT_STATUSES, hint: PROJECT_STATUSES.join(', ') + '.' },
      { key: 'start_date', label: 'Start date', kind: 'date', hint: 'A date cell, or YYYY-MM-DD.' },
      { key: 'category', label: 'Category', kind: 'text', hint: 'Created if it does not exist yet.' },
      currency('currency', 'Currency', false, 'The currency the project is priced in.'),
      { key: 'fixed_fee', label: 'Fixed fee', kind: 'money', hint: 'Optional fixed project quote; overrides hours × rate.' },
      { key: 'agreed_hours', label: 'Agreed hours', kind: 'number', hint: '' },
      { key: 'rate_per_hour', label: 'Rate per hour', kind: 'money', hint: 'In the project currency. Hours × rate is the project value.' },
    ],
  },
  {
    key: 'services', name: 'Services', about: 'Retainers and one-off work billed by the month or by the job.',
    columns: [
      { key: 'code', label: 'Service code', kind: 'text', required: true, hint: 'Your short code, such as SVC-0001.' },
      { key: 'customer', label: 'Customer code', kind: 'text', required: true, hint: 'From the Customers sheet.' },
      { key: 'description', label: 'Description', kind: 'text', required: true, hint: '' },
      currency('currency', 'Currency'),
      { key: 'service_month', label: 'Service month', kind: 'month', required: true, hint: 'YYYY-MM, or any date in that month.' },
      { key: 'billing_period', label: 'Billing period', kind: 'choice', required: true, choices: ['Weekly', 'Monthly', 'One-off'], hint: 'Weekly, Monthly or One-off.' },
      { key: 'hours_reserved', label: 'Hours reserved', kind: 'number', hint: '' },
      { key: 'manual_billable_hours', label: 'Billable hours', kind: 'number', hint: 'Leave empty to use the time logs.' },
      { key: 'hourly_rate', label: 'Hourly rate', kind: 'money', hint: '' },
      { key: 'excess_hourly_rate', label: 'Excess hourly rate', kind: 'money', hint: 'For hours past the reserved hours.' },
      { key: 'fixed_fee', label: 'Fixed fee', kind: 'money', hint: '' },
      { key: 'project', label: 'Linked project', kind: 'text', hint: 'Project name, if the service belongs to one.' },
      { key: 'notes', label: 'Notes', kind: 'text', hint: '' },
    ],
  },
  {
    key: 'timeLogs', name: 'Time Logs', about: 'Hours worked on a service.',
    columns: [
      { key: 'service', label: 'Service code', kind: 'text', required: true, hint: 'From the Services sheet.' },
      { key: 'work_date', label: 'Work date', kind: 'date', required: true, hint: '' },
      { key: 'hours', label: 'Hours', kind: 'number', required: true, hint: '' },
      { key: 'description', label: 'Description', kind: 'text', hint: '' },
    ],
  },
  {
    key: 'invoices', name: 'Invoices', about: 'One project milestone, or services for one customer, per invoice.',
    columns: [
      { key: 'code', label: 'Invoice no.', kind: 'text', required: true, hint: 'Such as INV-0001. Payments link to it.' },
      { key: 'invoice_date', label: 'Invoice date', kind: 'date', required: true, hint: '' },
      { key: 'customer', label: 'Customer code', kind: 'text', required: true, hint: '' },
      { key: 'project', label: 'Project', kind: 'text', hint: 'Project name, for a milestone invoice.' },
      { key: 'services', label: 'Service codes', kind: 'codes', hint: 'Comma separated, such as SVC-0001, SVC-0002.' },
      currency('currency', 'Currency', true, 'Must match the project currency when there is a project.'),
      { key: 'billed_amount', label: 'Billed amount', kind: 'money', required: true, hint: '' },
      { key: 'bank', label: 'Pay-to bank code', kind: 'text', required: true, hint: 'From the Payment Methods sheet, in the invoice currency or the second currency.' },
      { key: 'invoice_pct', label: 'Milestone %', kind: 'percent', hint: 'Share of the project this invoice bills, such as 20%.' },
      { key: 'bonus_received', label: 'Bonus', kind: 'money', hint: '' },
      currency('alt_currency', 'Second currency', false, 'Another currency the customer may pay in.'),
      { key: 'alt_amount', label: 'Amount in second currency', kind: 'money', hint: 'The agreed amount in the second currency.' },
      { key: 'short_accepted', label: 'Accept short payment', kind: 'choice', choices: ['Yes', 'No'], hint: 'Yes marks an invoice paid a little short as Paid.' },
    ],
  },
  {
    key: 'payments', name: 'Payments', about: 'Money received for an invoice, one row per payment. Received payments are locked after import.',
    columns: [
      { key: 'code', label: 'Payment ID', kind: 'text', hint: 'Optional. Filled in for you when empty.' },
      { key: 'invoice', label: 'Invoice no.', kind: 'text', required: true, hint: 'From the Invoices sheet.' },
      { key: 'date_received', label: 'Date received', kind: 'date', hint: 'Required for a received payment; optional expected date for a pending payment.' },
      { key: 'payer', label: 'Payer', kind: 'text', hint: '' },
      { key: 'bank', label: 'Received into bank code', kind: 'text', required: true, hint: 'Sets the payment currency.' },
      { key: 'amount', label: 'Amount', kind: 'money', required: true, hint: 'In the bank currency.' },
      { key: 'status', label: 'Status', kind: 'choice', required: true, choices: ['Received', 'Pending'], hint: 'Received or Pending.' },
    ],
  },
  {
    key: 'transfers', name: 'Transfers', about: 'Money moved between two of your accounts, bank or cash.',
    columns: [
      { key: 'date', label: 'Transfer date', kind: 'date', required: true, hint: '' },
      { key: 'from', label: 'From bank code', kind: 'text', required: true, hint: 'From the Payment Methods sheet.' },
      { key: 'to', label: 'To bank code', kind: 'text', required: true, hint: 'From the Payment Methods sheet.' },
      { key: 'sent', label: 'Amount sent', kind: 'money', required: true, hint: 'In the currency of the account it left.' },
      { key: 'received', label: 'Amount received', kind: 'money', hint: 'Only when the two accounts hold different currencies.' },
      { key: 'notes', label: 'Notes', kind: 'text', hint: '' },
    ],
  },
  {
    key: 'expenseItems', name: 'Expenses by Date', about: 'Single expenses, each paid from one of your accounts.',
    columns: [
      { key: 'date', label: 'Expense date', kind: 'date', required: true, hint: '' },
      { key: 'description', label: 'Description', kind: 'text', required: true, hint: 'What you paid for.' },
      { key: 'bank', label: 'Paid from bank code', kind: 'text', required: true, hint: 'From the Payment Methods sheet. Sets the currency.' },
      { key: 'amount', label: 'Amount', kind: 'money', required: true, hint: '' },
      { key: 'type', label: 'Expense type', kind: 'choice', required: true, choices: ['Personal', 'Freelance'], hint: 'Personal or Freelance.' },
      { key: 'category', label: 'Category', kind: 'text', hint: 'Created if it does not exist yet.' },
    ],
  },
  {
    key: 'expenses', name: 'Expenses', about: 'Monthly totals from before you tracked single expenses, per currency.',
    columns: [
      { key: 'month', label: 'Month', kind: 'month', required: true, hint: 'YYYY-MM, or any date in that month.' },
      currency('currency', 'Currency'),
      { key: 'personal', label: 'Personal', kind: 'money', hint: '' },
      { key: 'business', label: 'Business', kind: 'money', hint: '' },
      { key: 'notes', label: 'Notes', kind: 'text', hint: '' },
    ],
  },
  {
    key: 'settings', name: 'Settings', about: 'Your business profile and tracking start. One setting per row.',
    columns: [
      { key: 'setting', label: 'Setting', kind: 'text', required: true, hint: 'One of the names listed below.' },
      { key: 'value', label: 'Value', kind: 'text', hint: '' },
    ],
  },
]

/** Setting rows people can fill in, mapped to the keys the app stores. */
export const SETTING_NAMES: Readonly<Record<string, string>> = {
  'Business name': 'name',
  'Professional title': 'professional_title',
  'Billing address': 'billing_address',
  'Billing email': 'billing_email',
  'Phone': 'phone',
  'Tax ID label': 'tax_id_label',
  'Tax ID': 'tax_id',
  'UPI ID': 'upi_id',
  'Website': 'website',
  'First month tracked': 'first_month_tracked',
  'Default currency': 'home_currency',
}

/** Recognize earlier workbooks without advertising currency-level opening balances in new templates. */
export const LEGACY_SETTING_NAMES: Readonly<Record<string, string>> = {
  'Your currency': 'home_currency',
  ...Object.fromEntries(CURRENCIES.map(code => [`Opening savings ${code}`, `opening_savings_${code}`])),
}

export function sheetByKey(key: SheetKey): TemplateSheet {
  return TEMPLATE_SHEETS.find(sheet => sheet.key === key)!
}
