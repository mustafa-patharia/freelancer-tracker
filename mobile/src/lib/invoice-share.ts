import * as Print from 'expo-print';
import type { Repositories } from '../../../src/data';
import { invoicePdf, type InvoiceContent } from '../../../src/pdf/invoice';
import { shareFile } from './share-file';

/** What an invoice prints, read once for both the PDF and the preview. */
export function readInvoice(repos: Repositories, id: string): InvoiceContent | null {
  const invoice = repos.invoices.getById(id), customer = invoice && repos.customers.getById(invoice.customer_id);
  if (!invoice || !customer) return null;
  return {
    invoice, customer, accounts: repos.bankAccounts.list(), payments: repos.payments.listByInvoice(id),
    project: invoice.project_id ? repos.projects.getById(invoice.project_id) : null,
    services: repos.services.list().filter(service => invoice.service_ids.includes(service.id)),
    reimbursements: repos.expenseItems.list().filter(expense => expense.invoice_id === id), profile: repos.settings.getAll(),
  };
}

export async function shareInvoice(content: InvoiceContent | null) {
  if (!content) throw new Error('Customer details not found.');
  if (!content.profile.name) throw new Error('Set your business name in Settings before generating an invoice.');
  const document = invoicePdf(content);
  const result = await Print.printToFileAsync({ html: document.html, base64: true });
  await shareFile(document.fileName, 'application/pdf', file => { file.create(); file.write(result.base64!, { encoding: 'base64' }); });
}
