import { canTakePayment, payableCurrencies } from './invoice'
import { calculateService } from './service'
import type {
  CalculatedPayment, Currency, Invoice, InvoiceItem, MinorUnits, PaymentStatus, Project, Service, ServiceTimeLog,
} from './types'

export function validateInvoiceLinks(
  invoice: Pick<Invoice, 'id' | 'customer_id' | 'project_id' | 'service_ids'> & { items?: readonly InvoiceItem[] },
  project: Pick<Project, 'id' | 'customer_id'> | null,
  services: readonly Pick<Service, 'id' | 'customer_id'>[],
  existingInvoices: readonly Pick<Invoice, 'id' | 'service_ids'>[],
): string[] {
  if (invoice.project_id == null && !invoice.service_ids.length && !invoice.items?.length) {
    return ['Add an item or select a project or service.']
  }
  if (invoice.project_id != null && project?.id !== invoice.project_id) return ['Check the selected project.']
  const serviceIds = new Set(invoice.service_ids)
  const linkedServices = services.filter(service => serviceIds.has(service.id))
  if (new Set(linkedServices.map(service => service.id)).size !== serviceIds.size) {
    return ['Check the selected services.']
  }
  if ((invoice.project_id != null && project?.customer_id !== invoice.customer_id) ||
      linkedServices.some(service => service.customer_id !== invoice.customer_id)) {
    return ['These belong to different customers.']
  }
  if (existingInvoices.some(other => other.id !== invoice.id && other.service_ids.some(id => serviceIds.has(id)))) {
    return ['A selected service is already on another invoice.']
  }
  return []
}

/**
 * Currency rules for an invoice. Nothing is converted, so the project and every service must be in
 * the invoice currency, and the pay-to bank in a currency the invoice can be paid in.
 */
export function validateInvoiceCurrency(
  invoice: Pick<Invoice, 'currency' | 'alt_currency' | 'alt_amount'>,
  projectCurrency: Currency | null, serviceCurrencies: readonly Currency[], bankCurrency: Currency | null,
): string[] {
  if ((invoice.alt_currency == null) !== (invoice.alt_amount == null)) return ['Enter the amount in the second currency.']
  if (invoice.alt_currency != null && invoice.alt_currency === invoice.currency) {
    return ['Choose a second currency different from the invoice currency.']
  }
  if (invoice.alt_amount != null && (!Number.isSafeInteger(invoice.alt_amount) || invoice.alt_amount <= 0)) {
    return ['Enter a positive amount in the second currency.']
  }
  if (projectCurrency != null && projectCurrency !== invoice.currency) {
    return [`This project is in ${projectCurrency}. Bill it in ${projectCurrency}.`]
  }
  if (serviceCurrencies.some(currency => currency !== invoice.currency)) {
    return [`Every service on this invoice must be in ${invoice.currency}.`]
  }
  if (bankCurrency != null && !payableCurrencies(invoice).includes(bankCurrency)) {
    return [`Choose a pay-to account in ${payableCurrencies(invoice).join(' or ')}.`]
  }
  return []
}

/** Checks a payment draft against the other payments recorded on its invoice. */
export function validateInvoicePayment(invoice: Invoice, otherPayments: readonly CalculatedPayment[]): string[] {
  return canTakePayment(invoice, otherPayments) ? [] : ['This invoice is already paid in full.']
}

export function validateService(
  service: Service, logs: readonly ServiceTimeLog[], linkedProjectCustomerId?: string | null,
): string[] {
  const messages: string[] = []
  if (!service.customer_id) messages.push('Select a customer.')
  if (!service.description.trim()) messages.push('Enter a service description.')
  if (!service.currency) messages.push('Select a currency.')
  if (!service.service_month) messages.push('Select the service month.')
  const calculation = calculateService(service, logs)
  if (calculation.amount == null) {
    messages.push(calculation.requires_excess_rate
      ? 'Enter the excess hourly rate.' : 'Enter hours and an hourly rate, or a fixed fee.')
  }
  if (service.linked_project_id && service.customer_id && linkedProjectCustomerId !== service.customer_id) {
    messages.push('The linked project belongs to a different customer.')
  }
  return messages
}

export function validatePayment(input: {
  date_received?: string | null
  invoice_id?: string | null
  bank_currency?: Currency | null
  invoice?: Pick<Invoice, 'currency' | 'alt_currency' | 'alt_amount'> | null
  amount?: MinorUnits | null
  status?: PaymentStatus | null
}): { data_check: string; invoice_check: string } {
  const data: string[] = []
  const invoice: string[] = []
  if (input.invoice_id || input.date_received || input.amount != null || input.status) {
    if (!input.date_received && input.status !== 'Pending') data.push('Add date.')
    if (input.date_received) {
      const date = new Date(input.date_received + 'T00:00:00Z')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date_received) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== input.date_received) data.push('Enter a valid receipt date.')
    }
    if (!input.invoice_id) data.push('Choose an invoice.')
    if (!input.bank_currency) data.push('Choose the receiving account or check its currency.')
    if (input.amount == null || !Number.isSafeInteger(input.amount)) data.push('Add receipt amount.')
    else if (input.amount <= 0) data.push('Enter a positive receipt amount.')
    if (!input.status) data.push('Add status.')
  }
  if (input.invoice_id && !input.invoice) invoice.push('Check invoice number or currency.')
  if (input.invoice && input.bank_currency && !payableCurrencies(input.invoice).includes(input.bank_currency)) {
    // The bank sets the currency, so only a bank in a currency the invoice asks for can receive it.
    invoice.push(`This invoice is paid in ${payableCurrencies(input.invoice).join(' or ')}. Choose an account in that currency.`)
  }
  return { data_check: data.join(' '), invoice_check: invoice.join(' ') }
}
