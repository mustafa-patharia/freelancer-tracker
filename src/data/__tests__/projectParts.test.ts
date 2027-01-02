// @ts-ignore Bun provides bun:test for repository tests.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { calculateInvoice, invoiceItems, partAmount, partPct, PROJECT_FEE, projectParts, isBillable, splitAcrossParts, stagesFor, type InvoiceItem } from '../../domain'
import { invoiceDocument, invoicePdf } from '../../pdf/invoice'
import { createRepositories, openDatabase, runMigrations, setDbDriver, type DbClient } from '..'
import { createBunSqliteDriver } from './bunSqliteDriver'

let db: DbClient, r: ReturnType<typeof createRepositories>
const day = '2026-12-05'
beforeEach(async () => { setDbDriver(createBunSqliteDriver()); db = openDatabase(':memory:'); await runMigrations(db); r = createRepositories(db) })
afterEach(() => { db.close(); setDbDriver(null) })

async function start() {
  const customer = r.customers.create({ client_name: 'Sample Client' }), bank = r.bankAccounts.create({ holder: 'Sample Studio', bank_name: 'Sample Bank', currency: 'INR' })
  const site = r.projects.create({ name: 'Website', status: 'In Progress', customer_id: customer.id, fixed_fee: 3_000_000, contract_currency: 'INR' })
  const access = await r.quotations.add({ project_id: site.id, kind: 'additional', quote_date: day, currency: 'INR', items: [{ id: '', description: 'Access controls', quantity: 1, unit: '', rate: 300_000 }] }, day)
  const bill = (items: InvoiceItem[], billed_amount: number, extra = {}) => r.invoices.create({ customer_id: customer.id, pay_to_bank_id: bank.id, currency: 'INR', invoice_date: day, billed_amount, items, ...extra })
  const line = (part_id: string | undefined, rate: number, pct?: number, description = 'Website'): InvoiceItem => ({ description, pricing: 'fixed', quantity: 1, unit: '', rate, project_id: site.id, part_id, pct })
  const parts = () => projectParts(r.projects.getById(site.id)!, r.projects.getById(site.id)!.fixed_fee ?? null, r.quotations.listByProject(site.id), r.invoices.list().map(invoice => ({ invoice, calculation: calculateInvoice(invoice, []) })))
  return { customer, bank, site, access, bill, line, parts }
}

test('the project at 50% and its additional work at 100% are separate lines, and the rest stays open', async () => {
  const { customer, bank, site, access, bill, line, parts } = await start()
  expect(parts()).toEqual([{ id: PROJECT_FEE, name: 'Website', price: 3_000_000, left: 3_000_000 }, { id: access.id, name: 'Access controls', price: 300_000, left: 300_000 }])
  const cost = await r.expenseItems.create({ kind: 'project', project_id: site.id, description: 'Hosting', amount: 50_000, currency: 'INR', expense_date: day, cost_treatment: 'excluded', bank_account_id: bank.id } as never)
  const invoice = await bill([line(PROJECT_FEE, partAmount(50, 3_000_000), 50), line(access.id, 300_000, undefined, 'Access controls')], 1_850_000, { expense_ids: [cost.id] })
  expect(parts().map(part => part.left)).toEqual([1_500_000, 0])
  const content = { invoice, customer, accounts: [bank], payments: [], services: [], quotations: [access], reimbursements: [r.expenseItems.getById(cost.id)!], profile: {} }
  expect(invoiceDocument(content).items.map(item => [item.description, item.milestone, item.amount.value]))
    .toEqual([['Website', '50%', 1_500_000], ['Access controls', null, 300_000], ['Hosting (reimbursable)', null, 50_000]])
  expect(invoicePdf(content).html).toContain('Access controls')
  await expect(r.quotations.undoApproval(access.id)).rejects.toThrow('on an invoice')
  await bill([line(PROJECT_FEE, 1_500_000, 50)], 1_500_000)
  expect(parts().map(part => part.left)).toEqual([0, 0])
})

test('an additional work can be billed in shares, once per invoice, and only on its own project', async () => {
  const { access, bill, line, parts } = await start()
  const invoice = await bill([line(access.id, 75_000, 25)], 75_000)
  expect(invoiceItems(invoice)[0]).toMatchObject({ part_id: access.id, pct: 25 })
  expect(parts().map(part => part.left)).toEqual([3_000_000, 225_000])
  await expect(bill([line(access.id, 1), line(access.id, 1)], 2)).rejects.toThrow('once')
  await expect(bill([line('missing', 1)], 1)).rejects.toThrow('not approved additional work')
  await expect(bill([{ ...line(access.id, 1), project_id: undefined }], 1)).rejects.toThrow('needs its project')
})

test('an older invoice holding the project in one figure is shared out, project first', async () => {
  const { bill, line, parts, site, access } = await start()
  const open = parts(), quotations = r.quotations.listByProject(site.id)
  expect(splitAcrossParts(3_300_000, [], open, quotations).map(share => share.amount)).toEqual([3_000_000, 300_000])
  expect(splitAcrossParts(800_000, [`${access.id}:full`], open, quotations).map(share => [share.part_id, share.amount])).toEqual([[PROJECT_FEE, 500_000], [access.id, 300_000]])
  expect(splitAcrossParts(3_400_000, [], open, quotations).reduce((sum, share) => sum + share.amount, 0)).toBe(3_400_000)
  await bill([line(undefined, 3_100_000)], 3_100_000)
  expect(parts().map(part => part.left)).toEqual([0, 200_000])
})

test('an invoice for expenses alone names them and leaves the fee open', async () => {
  const { customer, bank, site, bill, line, parts } = await start()
  const cost = await r.expenseItems.create({ kind: 'project', project_id: site.id, description: 'Hosting', amount: 50_000, currency: 'INR', expense_date: day, cost_treatment: 'excluded', bank_account_id: bank.id } as never)
  const invoice = await bill([line(undefined, 0)], 50_000, { expense_ids: [cost.id] })
  expect(parts().map(part => part.left)).toEqual([3_000_000, 300_000])
  expect(invoiceDocument({ invoice, customer, accounts: [bank], payments: [], services: [], reimbursements: [r.expenseItems.getById(cost.id)!], profile: {} }).items.map(item => item.description)).toEqual(['Hosting (reimbursable)'])
})

test('shares and amounts convert both ways', () => {
  expect([partPct(1_500_000, 3_000_000), partPct(100, null), partAmount(33.33, 300_000)]).toEqual([50, null, 99_990])
})

test('a typed amount is matched to the payment stages it pays for', () => {
  const stages = [{ key: 'a', amount: 30 }, { key: 'b', amount: 40 }, { key: 'c', amount: 30 }];
  const keys = (amount: number, from = stages) => stagesFor(amount, from).map(stage => stage.key);
  expect(keys(30)).toEqual(['a']);
  expect(keys(70)).toEqual(['a', 'b']);
  expect(keys(100)).toEqual(['a', 'b', 'c']);
  expect(keys(40)).toEqual(['b']);
  expect(keys(50)).toEqual([]);
  expect(keys(0)).toEqual([]);
  expect(keys(30, stages.slice(2))).toEqual(['c']);
});

test('only quoted or started projects with something left are offered for an invoice', () => {
  const offered = (status: 'Completed' | 'In Progress' | 'Quotation Sent' | 'In Discussion' | 'Rejected', left: number | null, expenses = 0) => isBillable({ status }, left, expenses);
  expect([offered('In Progress', 50_000), offered('Quotation Sent', 50_000), offered('Completed', 50_000), offered('Completed', 0, 500)]).toEqual([true, true, true, true]);
  expect([offered('Completed', 0), offered('In Progress', null), offered('In Discussion', 50_000), offered('Rejected', 50_000), offered('In Progress', 99)]).toEqual([false, false, false, false, false]);
});
