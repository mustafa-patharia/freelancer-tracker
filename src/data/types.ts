import type {
  BillingPeriod,
  CalculatedPayment,
  Currency,
  Expense,
  Invoice,
  InvoiceItem,
  MinorUnits,
  Project,
  ProjectStatus,
  Quotation,
  Service,
} from '../domain/index'

export type SyncColumns = {
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export type SettingRow = SyncColumns & {
  key: string
  value: string | null
}

export type CategoryRow = SyncColumns & {
  id: string
  name: string
  sort: number
}

export type CustomerRow = SyncColumns & {
  id: string
  code: string
  client_name: string
  billing_name: string | null
  billing_address: string | null
  billing_email: string | null
  tax_id: string | null
  mobile: string | null
  website: string | null
  default_payer: string | null
  logo_uri: string | null
}

/** Cash is an account like a bank: it holds a balance, but has no bank details. */
export type AccountKind = 'bank' | 'cash'

export type BankAccountRow = SyncColumns & {
  id: string
  code: string
  currency: Currency
  holder: string
  bank_name: string
  account_number: string | null
  ifsc_swift: string | null
  iban: string | null
  upi_id: string | null
  nickname: string | null
  opening_balance: MinorUnits
  show_on_dashboard: 0 | 1
  kind: AccountKind
  /** Offered when recording an expense or paying a bill. */
  use_for_expenses: 0 | 1
  /** Offered when invoicing and when recording a client payment. */
  receive_payments: 0 | 1
}

export type ProjectRow = Project & SyncColumns

export type QuotationRow = Quotation & SyncColumns & {
  /** The project as it was, to undo an approval. */
  fee_before: MinorUnits | null
  status_before: ProjectStatus | null
}

export type ServiceRow = Service &
  SyncColumns & {
    code: string
    notes: string | null
  }

export type ServiceTimeLogRow = SyncColumns & {
  id: string
  service_id: string
  work_date: string
  hours: number
  description: string | null
}

export type InvoiceRow = Invoice & SyncColumns & Required<Pick<Invoice,
  'short_pay_approved_at' | 'short_pay_amount' | 'due_date' | 'gst_rate' | 'hsn_sac' | 'place_of_supply'
>>

export type CatalogInput = Pick<InvoiceItem, 'pricing' | 'unit' | 'rate'> & {
  name: string
  kind: 'goods' | 'service'
  currency: Currency
  /** Goods only: stock below this is low. */
  minimum_stock?: number | null
}
export type CatalogRow = CatalogInput & SyncColumns & { id: string; code: string; stock: number | null }
export type TradeOrderItem = InvoiceItem & { catalog_id: string | null; stock_milli: number | null }
export type TradeOrderInput = {
  kind: 'purchase' | 'sale'
  order_date: string
  customer_id?: string | null
  supplier?: string | null
  project_id?: string | null
  currency: Currency
  items: readonly (InvoiceItem & { catalog_id?: string | null; track_stock?: boolean })[]
  notes?: string | null
}
export type TradeOrderRow = SyncColumns & {
  id: string
  code: string
  kind: TradeOrderInput['kind']
  status: 'Draft' | 'Confirmed' | 'Completed' | 'Cancelled'
  order_date: string
  completed_on: string | null
  customer_id: string | null
  supplier: string | null
  project_id: string | null
  currency: Currency
  items: TradeOrderItem[]
  notes: string | null
}
export type StockEntry = { id: string; day: string; quantity: number; label: string; order_id: string | null }

export type PaymentRow = CalculatedPayment &
  SyncColumns & {
    tds_amount: MinorUnits | null
    extra_payment_note: string | null
    voided_at: string | null
    void_reason: string | null
  }

export type ExpenseRow = Expense &
  SyncColumns & {
    id: string
    bank_account_id: string | null
    notes: string | null
  }

export type FxRateRow = SyncColumns & {
  date: string
  base: Currency
  quote: Currency
  rate: number
  fetched_at: string
}

export type CreateCustomerInput = {
  client_name: string
  billing_name?: string | null
  billing_address?: string | null
  billing_email?: string | null
  tax_id?: string | null
  mobile?: string | null
  website?: string | null
  default_payer?: string | null
  logo_uri?: string | null
  code?: string
}

export type CreateBankAccountInput = {
  kind?: AccountKind
  currency: Currency
  /** Required for a bank account only. */
  holder?: string
  bank_name: string
  account_number?: string | null
  ifsc_swift?: string | null
  iban?: string | null
  upi_id?: string | null
  nickname?: string | null
  opening_balance?: MinorUnits
  show_on_dashboard?: 0 | 1
  use_for_expenses?: 0 | 1
  receive_payments?: 0 | 1
  code?: string
}

export type CreateProjectInput = {
  name: string
  start_date?: string | null
  status: ProjectStatus
  customer_id: string
  category_id?: string | null
  agreed_hours?: number | null
  rate_per_hour?: MinorUnits | null
  fixed_fee?: MinorUnits | null
  contract_currency?: Currency | null
}

export type QuotationInput = Pick<Quotation, 'kind' | 'quote_date' | 'currency' | 'items'> &
  Partial<Pick<Quotation, 'valid_until' | 'discount' | 'tax_label' | 'tax_pct' | 'scope' | 'exclusions' | 'terms' | 'delivery_days' | 'timeline' | 'stages'>>
/** `replaces` is the earlier offer the customer did not take. */
export type CreateQuotationInput = QuotationInput & { project_id: string; replaces?: string }

export type CreateServiceInput = {
  customer_id: string
  description: string
  currency: Currency
  service_month: string
  billing_period: BillingPeriod
  hours_reserved?: number | null
  manual_billable_hours?: number | null
  hourly_rate?: MinorUnits | null
  excess_hourly_rate?: MinorUnits | null
  fixed_fee?: MinorUnits | null
  linked_project_id?: string | null
  notes?: string | null
  code?: string
}

export type CreateServiceTimeLogInput = {
  service_id: string
  work_date: string
  hours: number
  description?: string | null
}

export type CreateInvoiceInput = {
  invoice_date: string
  currency: Currency
  billed_amount: MinorUnits
  pay_to_bank_id: string
  invoice_pct?: number | null
  bonus_received?: MinorUnits | null
  alt_currency?: Currency | null
  alt_amount?: MinorUnits | null
  customer_id: string
  project_id?: string | null
  service_ids?: readonly string[]
  expense_ids?: readonly string[]
  expense_markup?: number
  /** Payment stages of approved quotations, as `stageKey`. */
  quote_stages?: readonly string[]
  items?: readonly InvoiceItem[]
  sales_order_id?: string | null
  code?: string
} & InvoiceTaxInput
export type InvoiceTaxInput = Partial<Pick<Invoice, 'due_date' | 'gst_rate' | 'hsn_sac' | 'place_of_supply'>>
/** GST paid, inside the amount, and who it was paid to. */
export type PurchaseGst = { gst_amount?: MinorUnits | null; vendor_gstin?: string | null }

export type PaymentReceiptRow = SyncColumns & {
  id: string
  payment_id: string
  file_name: string
  mime_type: string
  size: number
}

export type ExpenseReceiptRow = Omit<PaymentReceiptRow, 'payment_id'> & { expense_id: string }

/** `data` is the file as base64. */
export type PaymentReceiptInput = Pick<PaymentReceiptRow, 'file_name' | 'mime_type' | 'size'> & { data: string }

export type CreatePaymentInput = {
  invoice_id: string
  date_received?: string | null
  payer?: string | null
  bank_account_id: string
  amount: MinorUnits
  status: 'Received' | 'Pending'
  /** Kept back by the customer. Added to `amount`, it is what the payment settles. */
  tds_amount?: MinorUnits | null
  /** Optional description of the amount received above the invoice balance. */
  extra_payment_note?: string | null
  code?: string
  /** Optional PDF or image. On update: undefined keeps the current one, null removes it. */
  receipt?: PaymentReceiptInput | null
}

export type UpsertExpenseInput = {
  month: string
  currency: Currency
  bank_account_id?: string | null
  personal: MinorUnits
  business: MinorUnits
  notes?: string | null
}

export type TransferRateSource = 'same_currency' | 'manual' | 'api'

export type BankTransferRow = SyncColumns & {
  id: string
  transfer_date: string
  from_bank_id: string
  to_bank_id: string
  from_currency: Currency
  to_currency: Currency
  sent_amount: MinorUnits
  received_amount: MinorUnits
  exchange_rate: number
  rate_source: TransferRateSource
  rate_date: string | null
  notes: string | null
}

export type CreateBankTransferInput = {
  transfer_date: string
  from_bank_id: string
  to_bank_id: string
  sent_amount: MinorUnits
  exchange_rate: number
  rate_source: TransferRateSource
  rate_date?: string | null
  notes?: string | null
}

export type VendorBillRow = SyncColumns & {
  id: string
  vendor: string
  description: string
  bill_date: string
  due_date: string | null
  currency: Currency
  amount: MinorUnits
  kind: 'business' | 'personal'
  purchase_order_id?: string | null
} & PurchaseGst
export type BillPaymentRow = SyncColumns & {
  id: string
  bill_id: string
  bank_account_id: string
  payment_date: string
  amount: MinorUnits
  currency: Currency
}
export type CreateVendorBillInput = Omit<VendorBillRow, keyof SyncColumns | 'id'>
export type CreateBillPaymentInput = Omit<BillPaymentRow, keyof SyncColumns | 'id' | 'currency'>

export type ExpenseItemRow = SyncColumns & {
  id: string
  expense_date: string
  description: string
  /** Empty when a person paid. */
  bank_account_id: string | null
  currency: Currency
  amount: MinorUnits
  kind: 'freelance' | 'project' | 'personal'
  project_id: string | null
  cost_treatment: 'included' | 'excluded' | null
  project_amount: MinorUnits | null
  project_currency: Currency | null
  invoice_id: string | null
  billed_amount: MinorUnits | null
  /** From the expense categories, not the project ones. */
  category_id: string | null
  /** Paid from your account for someone else: they owe it to you, and it is not your spending. */
  for_person_id: string | null
  /** Your own spending that someone else paid: no account changes, and you owe them. */
  paid_by_person_id: string | null
} & PurchaseGst
export type CreateExpenseItemInput = Omit<ExpenseItemRow, keyof SyncColumns | 'id' | 'currency' | 'project_currency' | 'invoice_id' | 'billed_amount' | 'category_id' | 'for_person_id' | 'paid_by_person_id'> & {
  category_id?: string | null
  for_person_id?: string | null
  paid_by_person_id?: string | null
  /** Only used when a person paid. Otherwise the account decides. */
  currency?: Currency
}

export type PersonRow = SyncColumns & { id: string; name: string }

/** refund: spending that came back. repayment: a person pays you back. held: money someone gives you to spend on them. */
export type MoneyInKind = 'refund' | 'repayment' | 'held' | 'interest' | 'other'
export type MoneyInRow = SyncColumns & {
  id: string
  received_date: string
  description: string
  bank_account_id: string
  currency: Currency
  amount: MinorUnits
  kind: MoneyInKind
  /** Which spending a refund lowers. */
  refund_of: 'personal' | 'business' | null
  person_id: string | null
  expense_id: string | null
}
export type CreateMoneyInput = Omit<MoneyInRow, keyof SyncColumns | 'id' | 'currency' | 'refund_of' | 'person_id' | 'expense_id'> & { refund_of?: MoneyInRow['refund_of']; person_id?: string | null; expense_id?: string | null }

export type AccountCheckRow = SyncColumns & {
  id: string
  bank_account_id: string
  check_date: string
  /** Before any spending this check recorded. */
  tracker_balance: MinorUnits
  actual_balance: MinorUnits
  expense_id: string | null
}
