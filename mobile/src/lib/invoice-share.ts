import * as Print from 'expo-print';
import type { Repositories } from '../../../src/data';
import { invoicePdf, type InvoiceContent } from '../../../src/pdf/invoice';
import { quotationPdf, type QuotationContent } from '../../../src/pdf/quotation';
import { today } from './form';
import { shareFile } from './share-file';
import { invoiceProjectIds } from '../../../src/domain';

/** What an invoice prints, read once for both the PDF and the preview. */
export function readInvoice(repos: Repositories, id: string): InvoiceContent | null {
  const invoice = repos.invoices.getById(id), customer = invoice && repos.customers.getById(invoice.customer_id);
  if (!invoice || !customer) return null;
  return {
    invoice, customer, accounts: repos.bankAccounts.list(), payments: repos.payments.listByInvoice(id),
    project: invoice.project_id ? repos.projects.getById(invoice.project_id) : null,
    services: repos.services.list().filter(service => invoice.service_ids.includes(service.id)),
    reimbursements: repos.expenseItems.list().filter(expense => expense.invoice_id === id), profile: repos.settings.getAll(),
    quotations: invoiceProjectIds(invoice).flatMap(id => repos.quotations.listByProject(id)),
    orderCode: invoice.sales_order_id ? repos.orders.getById(invoice.sales_order_id)?.code : undefined,
  };
}

export async function shareInvoice(content: InvoiceContent | null) {
  if (!content) throw new Error('Customer details not found.');
  if (!content.profile.name) throw new Error('Set your business name in Settings before generating an invoice.');
  await sharePdf(invoicePdf(content));
}

export async function sharePdf(document: { fileName: string; html: string; wide?: boolean }) {
  const result = await Print.printToFileAsync({ html: document.html, base64: true, ...(document.wide ? { width: 842, height: 595 } : {}) });
  await shareFile(document.fileName, 'application/pdf', file => { file.create(); file.write(result.base64!, { encoding: 'base64' }); });
}

export function readQuotation(repos: Repositories, id: string): QuotationContent | null {
  const quotation = repos.quotations.getById(id), project = quotation && repos.projects.getById(quotation.project_id), customer = project && repos.customers.getById(project.customer_id);
  return quotation && project && customer ? { quotation, project, customer, profile: repos.settings.getAll() } : null;
}

/** Opens the share sheet (WhatsApp, email and the rest). A draft counts as sent from then on, and its project moves with it. */
export async function shareQuotation(repos: Repositories, content: QuotationContent) {
  if (!content.profile.name) throw new Error('Set your business name in Settings before sharing a quotation.');
  await sharePdf(quotationPdf(content, today()));
  await repos.quotations.markSent(content.quotation.id, today());
}
