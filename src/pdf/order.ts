import { invoiceItemAmount, invoiceItemsTotal, lineDiscountLabel } from '../domain'
import { showDate } from '../domain/dates'
import type { TradeOrderRow } from '../data'
import { businessLines, esc, line, money, page, safeFile } from './page'

export function orderPdf(order: TradeOrderRow, party: string[], profile: Record<string, string | null>) {
  const title = order.kind === 'purchase' ? 'Purchase Order' : 'Sales Order'
  const amount = (value: number) => money({ value, currency: order.currency })
  return {
    fileName: `${safeFile(order.code)}.pdf`,
    html: page({ title, logo: profile.business_logo ?? null },
      `${esc(order.code)} &nbsp; | &nbsp; ${esc(showDate(order.order_date))} &nbsp; | &nbsp; ${esc(order.currency)} &nbsp; | &nbsp; ${esc(order.status)}`, `
      <table class="parties"><tr><td><h2>From</h2>${line(...businessLines(profile))}</td>
      <td><h2>${order.kind === 'sale' ? 'Customer' : 'Supplier'}</h2>${line(...party)}</td></tr></table>
      <table class="items"><thead><tr><th>Description</th><th class="right">Quantity</th><th class="right">Rate</th><th class="right">Amount</th></tr></thead><tbody>
      ${order.items.map(item => `<tr><td>${line(item.description, lineDiscountLabel(item.discount_pct))}</td><td class="right">${esc([item.quantity, item.unit].filter(Boolean).join(' '))}</td>
        <td class="right">${amount(item.rate)}</td><td class="right">${amount(invoiceItemAmount(item))}</td></tr>`).join('')}</tbody></table>
      <table class="totals"><tr><td><strong>Order Total</strong></td><td class="right"><strong>${amount(invoiceItemsTotal(order.items))}</strong></td></tr></table>
      ${order.notes ? `<div><h2>Notes</h2>${line(order.notes)}</div>` : ''}`),
  }
}
