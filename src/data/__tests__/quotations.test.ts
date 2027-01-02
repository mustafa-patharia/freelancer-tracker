// @ts-ignore Bun provides bun:test for repository tests.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { billingStages, calculateInvoice, calculateProject, calculateQuotation, canQuote, deliveryDate, invoiceItems, invoiceStages, quotationStages, quotationStanding, stepEnds, taxWithin, uninvoicedFee, type InvoiceItem } from '../../domain'
import { createRepositories, openDatabase, runMigrations, setDbDriver, type DbClient } from '..'
import { makeBackup, restoreBackup } from '../backup'
import { invoiceDocument, invoicePdf } from '../../pdf/invoice'
import { quotationDocument, quotationPdf } from '../../pdf/quotation'
import { withoutTaxColumns } from './oldBackup'
import { createBunSqliteDriver } from './bunSqliteDriver'

let db: DbClient, r: ReturnType<typeof createRepositories>
beforeEach(async () => { setDbDriver(createBunSqliteDriver()); db = openDatabase(':memory:'); await runMigrations(db); r = createRepositories(db) })
afterEach(() => { db.close(); setDbDriver(null) })

const start = (extra = {}) => {
  const customer = r.customers.create({ client_name: 'Northwind' })
  const bank = r.bankAccounts.create({ holder: 'Alex', bank_name: 'Sample Bank', currency: 'INR' })
  const project = r.projects.create({ name: 'Website', status: 'In Discussion', customer_id: customer.id, ...extra })
  return { customer, bank, project }
}
const item = (rate: number, description = 'Website', quantity = 1) => ({ id: '', description, quantity, unit: '', rate })
const quote = (project_id: string, rate: number, extra = {}) =>
  r.quotations.create({ project_id, kind: 'original', quote_date: '2026-12-01', currency: 'INR', items: [item(rate)], ...extra })
const project = (id: string) => r.projects.getById(id)!

test('totals, tax and stages always add up', () => {
  const quotation = { items: [item(333_33, 'Design', 3), item(150_00, 'Support', 2.5)], discount: 100_00, tax_pct: 18, stages: [{ id: 'a', label: 'Advance', pct: 33.33 }, { id: 'b', label: 'Midway', pct: 33.33 }, { id: 'c', label: 'Delivery', pct: 33.34 }] }
  const { subtotal, tax, total } = calculateQuotation(quotation)
  expect([subtotal, tax, total]).toEqual([1_374_99, 229_50, 1_504_49])
  expect(quotationStages(quotation).reduce((sum, stage) => sum + stage.amount, 0)).toBe(total)
  expect(quotationStages({ ...quotation, stages: [] })).toMatchObject([{ label: 'Full Payment', amount: total }])
  expect(quotationStages({ ...quotation, items: [item(0)], discount: 0 })).toEqual([])
  expect(taxWithin(118_00, 18)).toBe(18_00)
  expect(quotationStanding({ status: 'Sent', valid_until: '2026-12-10' }, '2026-12-11')).toBe('Expired')
  expect(quotationStanding({ status: 'Sent', valid_until: '2026-12-10' }, '2026-12-10')).toBe('Sent')
  expect(quotationStanding({ status: 'Approved', valid_until: '2026-12-10' }, '2026-12-11')).toBe('Approved')
  expect(canQuote('In Progress', [{ kind: 'original', status: 'Declined' }], false)).toBe(true)
  expect(canQuote('In Discussion', [], true)).toBe(false)
  expect(canQuote('In Progress', [{ kind: 'original', status: 'Approved' }], false)).toBe(false)
})

test('a quotation goes from draft to an approved project, then additional work adds to it', async () => {
  const { bank, project: site, customer } = start()
  const main = await quote(site.id, 5_000_000, { valid_until: '2026-12-20', timeline: [{ id: '', label: 'Design', days: 10 }, { id: '', label: 'Build', days: 20 }], stages: [{ id: 'adv', label: 'Advance', pct: 50 }, { id: 'end', label: 'Delivery', pct: 50 }] })
  expect(main).toMatchObject({ code: 'QUO-0001', status: 'Draft', delivery_days: 30 })
  expect(project(site.id)).toMatchObject({ status: 'In Discussion', fixed_fee: null })
  await r.quotations.markSent(main.id, '2026-12-02')
  expect(project(site.id)).toMatchObject({ status: 'Quotation Sent', fixed_fee: 5_000_000 })
  expect(() => r.projects.update(site.id, { customer_id: r.customers.create({ client_name: 'Other' }).id })).toThrow('quotations')
  await r.quotations.approve(main.id, '2026-12-05')
  expect(project(site.id)).toMatchObject({ status: 'In Progress', fixed_fee: 5_000_000, contract_currency: 'INR' })
  expect(stepEnds(r.quotations.getById(main.id)!).map(step => step.by)).toEqual(['2026-12-15', '2027-01-04'])

  const booking = await quote(site.id, 1_200_000, { kind: 'additional', items: [item(1_200_000, 'Booking page')], delivery_days: 5 })
  await r.quotations.markSent(booking.id, '2026-12-10')
  expect(project(site.id)).toMatchObject({ status: 'In Progress', fixed_fee: 5_000_000 })
  await r.quotations.approve(booking.id, '2026-12-11')
  expect(project(site.id)).toMatchObject({ status: 'In Progress', fixed_fee: 6_200_000 })
  expect(deliveryDate(r.quotations.listByProject(site.id))).toBe('2027-01-09')

  // A declined one stays on record and changes nothing.
  const chat = await quote(site.id, 900_000, { kind: 'additional' })
  await r.quotations.markSent(chat.id, '2026-12-12'); await r.quotations.decline(chat.id)
  expect(project(site.id)).toMatchObject({ status: 'In Progress', fixed_fee: 6_200_000 })

  // The approved original is locked, and so is the fee it set.
  await expect(r.quotations.update(main.id, { ...main, items: [item(1)] })).rejects.toThrow('cannot be changed')
  expect(() => r.quotations.softDelete(main.id)).toThrow('approved')
  expect(() => r.projects.update(site.id, { fixed_fee: 1 })).toThrow('Additional Work')
  r.projects.update(site.id, { name: 'New Website', fixed_fee: 6_200_000 })
  await expect(quote(site.id, 100)).rejects.toThrow('already has an approved quotation')

  // The advance and the additional work go on one invoice.
  const stages = billingStages(r.quotations.listByProject(site.id), [])
  expect(stages.map(stage => [stage.label, stage.amount]).sort()).toEqual([['Advance', 2_500_000], ['Delivery', 2_500_000], ['Full Payment', 1_200_000]])
  const keys = stages.filter(stage => stage.label !== 'Delivery').map(stage => stage.key)
  const bill = { invoice_date: '2026-12-12', currency: 'INR' as const, pay_to_bank_id: bank.id, customer_id: customer.id, project_id: site.id }
  await expect(r.invoices.create({ ...bill, billed_amount: 100, quote_stages: keys })).rejects.toThrow('must cover')
  const invoice = await r.invoices.create({ ...bill, billed_amount: 3_700_000, quote_stages: keys })
  expect(invoiceStages(invoice)).toEqual(keys)
  await expect(r.invoices.create({ ...bill, billed_amount: 3_700_000, quote_stages: [keys[0]!] })).rejects.toThrow('already on an invoice')
  expect(uninvoicedFee(project(site.id), 6_200_000, [{ invoice, calculation: calculateInvoice(invoice, []) }])).toBe(2_500_000)
  await r.invoices.update(invoice.id, { invoice_date: '2026-12-13' })
  expect(invoiceStages(r.invoices.getById(invoice.id)!)).toEqual(keys)
  await expect(r.quotations.undoApproval(booking.id)).rejects.toThrow('has invoices')

  // Deleting the invoice frees its stages, and then an approval can be undone.
  await r.invoices.softDelete(invoice.id)
  expect(billingStages(r.quotations.listByProject(site.id), r.invoices.list()).every(stage => !stage.invoice_id)).toBe(true)
  await expect(r.quotations.undoApproval(main.id)).rejects.toThrow('additional work first')
  await r.quotations.undoApproval(booking.id)
  expect(project(site.id)).toMatchObject({ status: 'In Progress', fixed_fee: 5_000_000 })
  await r.quotations.undoApproval(main.id)
  expect(project(site.id)).toMatchObject({ status: 'Quotation Sent', fixed_fee: 5_000_000 })
})

test('a project can start without a quotation, and extra work can go straight in', async () => {
  const { project: site } = start({ status: 'In Progress', fixed_fee: 5_000_000, contract_currency: 'INR' })
  const extra = await r.quotations.add({ project_id: site.id, kind: 'additional', quote_date: '2026-12-10', currency: 'INR', items: [item(1_200_000)] }, '2026-12-10')
  expect(r.quotations.getById(extra.id)).toMatchObject({ status: 'Approved', sent_on: null })
  expect(project(site.id)).toMatchObject({ status: 'In Progress', fixed_fee: 6_200_000 })
  // Free work is on record and changes no amount.
  const free = await quote(site.id, 0, { kind: 'additional' })
  await r.quotations.approve(free.id, '2026-12-10')
  expect(project(site.id).fixed_fee).toBe(6_200_000)
  await r.quotations.undoApproval(extra.id)
  expect(r.quotations.getById(extra.id)!.status).toBe('Draft')
  expect(project(site.id).fixed_fee).toBe(5_000_000)
  await expect(quote(site.id, 100, { kind: 'additional', currency: 'USD' })).rejects.toThrow('in INR')
})

test('hourly projects keep their hours when additional work is added and taken back', async () => {
  const { project: site } = start({ status: 'In Progress', agreed_hours: 10, rate_per_hour: 100_000, contract_currency: 'INR' })
  const first = await quote(site.id, 50_000, { kind: 'additional' }), second = await quote(site.id, 70_000, { kind: 'additional' })
  await r.quotations.approve(first.id, '2026-12-10'); await r.quotations.approve(second.id, '2026-12-10')
  expect(calculateProject(project(site.id), [], []).expected).toBe(1_120_000)
  await r.quotations.undoApproval(second.id)
  expect(project(site.id).fixed_fee).toBe(1_050_000)
  await r.quotations.undoApproval(first.id)
  expect(project(site.id)).toMatchObject({ fixed_fee: null, agreed_hours: 10 })
})

test('another price replaces the last offer, the approved one starts the project, and invoices end quoting', async () => {
  const { project: site, bank, customer } = start({ fixed_fee: 200_000, contract_currency: 'INR' }), first = await quote(site.id, 200_000)
  await r.quotations.markSent(first.id, '2026-12-02')
  await expect(r.quotations.update(first.id, { ...first, items: [item(150_000)] })).rejects.toThrow('already sent')
  const second = await quote(site.id, 150_000, { replaces: first.id })
  expect(r.quotations.getById(first.id)).toMatchObject({ status: 'Declined', sent_on: '2026-12-02' })
  // The project shows the last price the customer was given.
  expect(project(site.id)).toMatchObject({ status: 'Quotation Sent', fixed_fee: 200_000 })
  await r.quotations.markSent(second.id, '2026-12-03')
  expect(project(site.id)).toMatchObject({ status: 'Quotation Sent', fixed_fee: 150_000 })
  await expect(r.quotations.reopen(first.id)).rejects.toThrow('newer')
  await r.quotations.approve(second.id, '2026-12-04')
  expect(project(site.id)).toMatchObject({ status: 'In Progress', fixed_fee: 150_000 })
  // The invoice is for the project, so the approval stands even though no stage is on it.
  await r.invoices.create({ invoice_date: '2026-12-05', currency: 'INR', pay_to_bank_id: bank.id, customer_id: customer.id, project_id: site.id, billed_amount: 50_000 })
  await expect(r.quotations.undoApproval(second.id)).rejects.toThrow('has invoices')

  // Started and invoiced with no quotation: only additional work can be quoted, and a new price for it replaces only its own offer.
  const direct = r.projects.create({ name: 'Shop', status: 'In Progress', customer_id: customer.id, fixed_fee: 100_000, contract_currency: 'INR' })
  await r.invoices.create({ invoice_date: '2026-12-05', currency: 'INR', pay_to_bank_id: bank.id, customer_id: customer.id, project_id: direct.id, billed_amount: 50_000 })
  await expect(quote(direct.id, 100_000)).rejects.toThrow('being invoiced')
  const page = await quote(direct.id, 30_000, { kind: 'additional' }), chat = await quote(direct.id, 40_000, { kind: 'additional' })
  await r.quotations.markSent(page.id, '2026-12-06'); await r.quotations.markSent(chat.id, '2026-12-06')
  expect(project(direct.id).fixed_fee).toBe(100_000)
  await quote(direct.id, 20_000, { kind: 'additional', replaces: page.id })
  expect([page, chat].map(old => r.quotations.getById(old.id)!.status)).toEqual(['Declined', 'Sent'])
})

test('declining closes the project, and taking it back opens it again', async () => {
  const { project: site } = start(), offer = await quote(site.id, 200_000)
  await r.quotations.markSent(offer.id, '2026-12-02')
  await r.quotations.decline(offer.id)
  expect(project(site.id).status).toBe('Rejected')
  await expect(r.quotations.approve(offer.id, '2026-12-04')).rejects.toThrow('Draft')
  await r.quotations.reopen(offer.id)
  expect(project(site.id).status).toBe('In Discussion')
  expect(() => r.projects.softDelete(site.id)).toThrow('quotations')
  r.quotations.softDelete(offer.id)
  expect(r.projects.softDelete(site.id)).toBe(true)
})

test('a quotation that would print wrongly is refused, and one survives a backup', async () => {
  const { project: site } = start()
  await expect(quote(site.id, 0)).rejects.toThrow('price')
  await expect(quote(site.id, 100, { discount: 200 })).rejects.toThrow('discount')
  await expect(quote(site.id, 100, { stages: [{ id: '', label: 'Advance', pct: 40 }] })).rejects.toThrow('100%')
  await expect(quote(site.id, 100, { valid_until: '2026-11-01' })).rejects.toThrow('validity')
  await expect(r.quotations.create({ project_id: site.id, kind: 'original', quote_date: '2026-12-01', currency: 'INR', items: [item(0, '')] })).rejects.toThrow('at least one item')
  const saved = await quote(site.id, 118_00, { tax_pct: 18, tax_label: 'GST' })
  await restoreBackup(db, await makeBackup(db))
  expect(r.quotations.getById(saved.id)).toEqual(saved)
})

test('the PDFs carry the logo, the schedule and the tax, and print user text safely', async () => {
  const { project: site, customer, bank } = start(), logo = 'data:image/png;base64,iVBORw0KGgo='
  const saved = await quote(site.id, 100_000, { items: [item(100_000, '<b>Pages</b>', 2)], discount: 50_000, tax_pct: 18, tax_label: 'GST', scope: 'Five pages', valid_until: '2026-12-31', delivery_days: 1, stages: [{ id: 'adv', label: 'Advance', pct: 50 }, { id: 'end', label: 'Delivery', pct: 50 }] })
  const content = () => ({ quotation: r.quotations.getById(saved.id)!, project: project(site.id), customer, profile: { name: 'Alex', business_logo: logo } })
  expect(quotationDocument(content(), '2026-12-02')).toMatchObject({ title: 'Quotation', standing: 'Valid until 31 Dec 2026', delivery: '1 day from approval', total: { value: 177_000 }, from: ['Alex'] })
  const { html } = quotationPdf(content(), '2026-12-02')
  for (const part of ['&lt;b&gt;Pages&lt;/b&gt;', `src="${logo}"`, 'Payment Schedule', 'GST 18%', 'Five pages']) expect(html).toContain(part)
  expect(quotationPdf({ ...content(), profile: { name: 'Alex', business_logo: 'https://example.com/x.png' } }, '2026-12-02').html).not.toContain('<img')
  await r.quotations.markSent(saved.id, '2026-12-03')
  await r.quotations.approve(saved.id, '2026-12-05')
  expect(quotationDocument(content(), '2027-02-02')).toMatchObject({ title: 'Confirmed Quotation', standing: 'Approved on 5 Dec 2026' })
  const invoice = await r.invoices.create({ invoice_date: '2026-12-06', currency: 'INR', pay_to_bank_id: bank.id, customer_id: customer.id, project_id: site.id, billed_amount: 88_500, quote_stages: [`${saved.id}:adv`] })
  const withLogo = { ...customer, logo_uri: 'data:image/png;base64,AAAA' }
  expect(quotationPdf({ ...content(), customer: withLogo }, '2026-12-02').html).toContain('class="party-logo" src="data:image/png;base64,AAAA"')
  const bill = { invoice, customer, accounts: [bank], payments: [], project: project(site.id), services: [], profile: { name: 'Alex', business_logo: logo }, quotations: r.quotations.list() }
  expect(invoiceDocument(bill)).toMatchObject({ items: [{ description: 'Website: Advance (QUO-0001)', milestone: '50%', amount: { value: 88_500 } }], totals: [{ label: 'Invoice Total' }, { label: 'Includes GST 18%', amount: { value: 13_500 } }] })
  expect(invoicePdf(bill).html).toContain('<img')
})

test('one invoice bills products and fractional hours and preserves the lines through edits and backups', async () => {
  const { customer, bank, project: site } = start()
  const quoteRow = await quote(site.id, 1_000)
  const items: InvoiceItem[] = [
    { description: 'Mounting <kit>', pricing: 'fixed', quantity: 3, unit: 'kits', rate: 1_250 },
    { description: 'Installation', pricing: 'hourly', quantity: 2.5, unit: '', rate: 2_001 },
  ]
  const input = { invoice_date: '2026-12-06', currency: 'INR' as const, pay_to_bank_id: bank.id, customer_id: customer.id, items, billed_amount: 8_753 }
  await expect(r.invoices.create({ ...input, billed_amount: 8_752 })).rejects.toThrow('must cover')
  await expect(r.invoices.create({ ...input, items: [{ ...items[0]!, quantity: 0 }] })).rejects.toThrow('positive quantity')
  const invoice = await r.invoices.create(input)
  const content = { invoice, customer, accounts: [bank], payments: [], services: [], profile: { name: 'Sample Supply' } }
  const doc = invoiceDocument(content)
  expect(doc.items).toMatchObject([
    { description: 'Mounting <kit>', quantity: '3 kits', rate: { value: 1_250 }, amount: { value: 3_750 } },
    { description: 'Installation', quantity: '2.5 hours', rate: { value: 2_001 }, amount: { value: 5_003 } },
  ])
  expect(doc.balance.value).toBe(input.billed_amount)
  const { html } = invoicePdf(content)
  for (const part of ['Quantity', 'Rate', 'Mounting &lt;kit&gt;', '2.5 hours']) expect(html).toContain(part)

  const updated = await r.invoices.update(invoice.id, { items: [{ ...items[0]!, quantity: 2 }, items[1]!] })
  expect(updated.billed_amount).toBe(7_503)
  const backup = await makeBackup(db)
  await restoreBackup(db, backup)
  expect(invoiceItems(r.invoices.getById(invoice.id)!)).toMatchObject([{ quantity: 2, unit: 'kits' }, { quantity: 2.5, unit: 'hours' }])

  withoutTaxColumns(backup.tables)
  const invoices = backup.tables.invoices!.map(({ line_items: _items, sales_order_id: _order, ...row }) => row)
  const vendor_bills = backup.tables.vendor_bills!.map(({ purchase_order_id: _purchase, ...row }) => row)
  const payments = backup.tables.payments!.map(({ bonus_amount: _bonus, extra_payment_note: _note, ...row }) => row)
  await restoreBackup(db, { ...backup, version: 18, tables: { ...backup.tables, invoices, vendor_bills, payments } })
  const legacy = r.invoices.getById(invoice.id)!
  expect(legacy.billed_amount).toBe(updated.billed_amount)
  expect(invoiceItems(legacy)).toEqual([])
  expect(r.quotations.getById(quoteRow.id)).toEqual(quoteRow)
})
