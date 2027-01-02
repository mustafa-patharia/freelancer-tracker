export const CURRENCIES = ['INR', 'AED', 'SAR', 'USD', 'CAD', 'AUD', 'EUR', 'GBP'] as const
export type Currency = typeof CURRENCIES[number]
/**
 * Exchange rates as relative values: units of each currency per one shared unit.
 * Any two entries give a cross rate, so { AED: 1, INR: 22.7 } means 1 AED = ₹22.70.
 */
export type RateMap = Partial<Record<Currency, number>>
/** Integer paise or fils. The currency is carried by the containing record. */
export type MinorUnits = number

export const PROJECT_STATUSES = [
  'Completed', 'In Progress', 'Quotation Sent', 'In Discussion', 'Rejected',
] as const
export type ProjectStatus = typeof PROJECT_STATUSES[number]
export type ProjectClassification = 'Committed' | 'Pipeline' | 'Excluded'
export type PaymentStatus = 'Received' | 'Pending'
export type InvoiceStatus = 'UNPAID' | 'PARTIALLY PAID' | 'PAID' | 'RECEIVED'
export type BillingPeriod = 'Weekly' | 'Monthly' | 'One-off'

export interface Project {
  id: string
  name: string
  start_date: string | null
  status: ProjectStatus
  customer_id: string
  category_id: string | null
  agreed_hours: number | null
  rate_per_hour: MinorUnits | null
  /** Fixed project quote, in contract currency; takes precedence over hours × rate. */
  fixed_fee?: MinorUnits | null
  contract_currency: Currency | null
}

export interface Service {
  id: string
  customer_id: string
  description: string
  currency: Currency
  service_month: string
  billing_period: BillingPeriod
  hours_reserved: number | null
  manual_billable_hours: number | null
  hourly_rate: MinorUnits | null
  excess_hourly_rate: MinorUnits | null
  fixed_fee: MinorUnits | null
  linked_project_id: string | null
}

export interface ServiceTimeLog {
  service_id: string
  work_date: string
  hours: number
}

export interface InvoiceItem {
  description: string
  pricing: 'fixed' | 'hourly'
  quantity: number
  unit: string
  rate: MinorUnits
  discount_pct?: number
  project_id?: string
  service_id?: string
  /** Explicit quotation stages covered by this project line. */
  stage_keys?: readonly string[]
  /** What of the project this line bills: its own fee, or the quotation of an additional work. */
  part_id?: string
  /** The share of that part's price, kept when it is not all of it. */
  pct?: number
}

export interface Invoice {
  id: string
  code: string
  invoice_date: string
  customer_id: string
  currency: Currency
  billed_amount: MinorUnits
  reimbursement_amount?: MinorUnits
  /** Total service fee locked when the invoice is saved (legacy rows may have no snapshot). */
  billed_service_amount?: MinorUnits | null
  pay_to_bank_id: string
  invoice_pct: number | null
  bonus_received: MinorUnits | null
  /** A second currency the customer may pay in, with the agreed amount in it. Both or neither. */
  alt_currency: Currency | null
  alt_amount: MinorUnits | null
  project_id: string | null
  short_pay_approved_at?: string | null
  short_pay_amount?: MinorUnits | null
  service_ids: readonly string[]
  /** JSON list of the quotation payment stages it bills, read with `invoiceStages`. */
  quote_stages?: string | null
  /** JSON snapshot of the quantities and rates billed on this invoice. */
  line_items?: string | null
  sales_order_id?: string | null
  due_date?: string | null
  /** The GST inside the total. Null: never entered. 0: no GST is charged. */
  gst_rate?: number | null
  hsn_sac?: string | null
  /** A GST state code. */
  place_of_supply?: string | null
}

export interface Payment {
  id: string
  code: string
  invoice_id: string
  date_received: string | null
  payer: string | null
  bank_account_id: string
  amount: MinorUnits
  status: PaymentStatus
  /** Voluntary amount actually received, in the payment account's currency. */
  bonus_amount?: MinorUnits | null
  /** Tax the customer kept back and pays to the government. It settles the invoice but never reaches the account. */
  tds_amount?: MinorUnits | null
  reverses_payment_id?: string | null
  voided_at?: string | null
}

export interface PaymentSnapshot {
  /** The currency the money arrived in: the receiving bank's. Totals are kept per currency. */
  currency: Currency
  /** The share of the invoice this payment covers, in the invoice currency. */
  settled_invoice_ccy: MinorUnits | null
  /** The project's part of the payment, in the project currency. */
  project_credit: MinorUnits | null
}

export type CalculatedPayment = Payment & PaymentSnapshot

export interface Expense {
  month: string
  currency: Currency
  personal: MinorUnits
  business: MinorUnits
  /** Money that came in without an invoice and counts as income, such as interest. */
  income?: MinorUnits
  /** Paid for, or received from, someone else. It moves the account, but is neither spending nor income. */
  for_others?: MinorUnits
  from_others?: MinorUnits
}

/** An amount per currency. Currencies are never added together. */
export type CurrencyTotals = Partial<Record<Currency, MinorUnits>>

export interface DailyRates {
  date: string
  rates: RateMap
}
