// @ts-ignore Bun provides bun:test for running unit and repository tests.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { calculateInvoice, toMinorUnits } from '../../domain/index'
import { dashboardAccounts, DASHBOARD_ACCOUNT_ORDER_KEY } from '../dashboardAccounts'
import { openDatabase, setDbDriver, type DbClient } from '../db'
import { applyMigration001 } from '../migrations/001_initial'
import { runMigrations } from '../migrations/index'
import { createRepositories, type Repositories } from '../repositories/index'
import { createBunSqliteDriver } from './bunSqliteDriver'

let db: DbClient
let repos: Repositories

beforeEach(async () => {
  setDbDriver(createBunSqliteDriver())
  db = openDatabase(':memory:')
  await runMigrations(db)
  repos = createRepositories(db)
})

afterEach(() => {
  db.close()
  setDbDriver(null)
})

test('dashboard cards follow the saved order and append newly visible accounts', () => {
  const bank = repos.bankAccounts.create({ bank_name: 'Example Bank', holder: 'Example', currency: 'INR' })
  const cash = repos.bankAccounts.create({ kind: 'cash', bank_name: 'Wallet', currency: 'INR' })
  const hidden = repos.bankAccounts.create({ bank_name: 'Example Savings', holder: 'Example', currency: 'INR', show_on_dashboard: 0 })
  const cards = () => dashboardAccounts(repos.bankAccounts.list(), repos.settings.get(DASHBOARD_ACCOUNT_ORDER_KEY)).map(account => account.id)

  expect(cards()).toEqual([bank.id, cash.id])
  repos.settings.set(DASHBOARD_ACCOUNT_ORDER_KEY, JSON.stringify([cash.id, hidden.id, cash.id, 'removed-account', bank.id]))
  expect(cards()).toEqual([cash.id, bank.id])
  const newBank = repos.bankAccounts.create({ bank_name: 'Another Example Bank', holder: 'Example', currency: 'INR' })
  expect(cards()).toEqual([cash.id, bank.id, newBank.id])
})

function seedBasics() {
  const customerA = repos.customers.create({
    client_name: 'Northwind Studio',
    billing_name: 'Northwind Studio LLC',
    billing_email: 'accounts@northwind.example',
    default_payer: 'Northwind Ops',
  })
  const customerB = repos.customers.create({
    client_name: 'Apex Retail',
    billing_name: 'Apex Retail Pvt Ltd',
  })
  const bankInr = repos.bankAccounts.create({
    currency: 'INR',
    holder: 'Alex Morgan',
    bank_name: 'Sample National Bank',
    account_number: '00011223344',
    ifsc_swift: 'SAMP0000123',
    upi_id: 'alex@samplebank',
    nickname: 'Primary INR',
  })
  const bankAed = repos.bankAccounts.create({
    currency: 'AED',
    holder: 'Alex Morgan',
    bank_name: 'Gulf Sample Bank',
    iban: 'AE000000000000000000001',
    ifsc_swift: 'GULFXXXX',
    nickname: 'UAE AED',
  })
  const category = repos.categories.list()[0]!
  return { customerA, customerB, bankInr, bankAed, category }
}

test('migrations run once from empty, seed categories/settings, and enforce foreign keys', async () => {
  const firstCategories = repos.categories.list()
  expect(firstCategories.map((c) => c.name)).toEqual([
    'SaaS Platform',
    'Website',
    'Cybersecurity',
    'Mobile Apps',
    'E-commerce',
    'ERP Integrations',
    'Backend Service',
  ])
  expect(repos.settings.get('tax_id_label')).toBe('PAN')

  const secondRun = await runMigrations(db)
  expect(secondRun).toEqual([])

  const migrations = db.execute<{ version: number; name: string }>(
    'SELECT version, name FROM schema_migrations',
  )
  expect(migrations.rows._array).toEqual([
    { version: 1, name: '001_initial' },
    { version: 2, name: '002_invoice_short_pay' },
    { version: 3, name: '003_multi_currency' },
    { version: 4, name: '004_per_currency' },
    { version: 5, name: '005_bank_ledger' },
    { version: 6, name: '006_payables' },
    { version: 7, name: '007_expense_items' },
    { version: 8, name: '008_project_pricing' },
    { version: 9, name: '009_invoice_service_snapshot' },
    { version: 10, name: '010_payment_receipts' },
    { version: 11, name: '011_cash_and_split_payments' },
    { version: 12, name: '012_sync_queue' },
    { version: 13, name: '013_phone_appearance' },
    { version: 14, name: '014_expense_categories' },
    { version: 15, name: '015_people_money_in' },
    { version: 16, name: '016_expense_links' },
    { version: 17, name: '017_customer_logos' },
    { version: 18, name: '018_quotations' },
    { version: 19, name: '019_invoice_line_items' },
    { version: 20, name: '020_commerce' },
    { version: 21, name: '021_document_integrations' },
    { version: 22, name: '022_payment_bonus' },
    { version: 23, name: '023_extra_payment_note' },
    { version: 24, name: '024_tax_and_due_dates' },
  ])

  const fkRow = db.execute<{ foreign_keys: number }>('PRAGMA foreign_keys')
  expect(fkRow.rows._array[0]?.foreign_keys).toBe(1)

  expect(() =>
    repos.projects.create({
      name: 'Orphan Project',
      status: 'In Progress',
      customer_id: '00000000-0000-7000-8000-000000000000',
    }),
  ).toThrow()
})

test('settings, categories, customers, bankAccounts, projects, services, timeLogs, expenses CRUD + soft delete', async () => {
  // Settings
  repos.settings.set('name', 'Alex Morgan')
  await repos.settings.setMany({
    first_month_tracked: '2026-07',
    opening_savings_inr: String(toMinorUnits(50000)),
  })
  expect(repos.settings.getAll()).toMatchObject({
    name: 'Alex Morgan',
    tax_id_label: 'PAN',
    first_month_tracked: '2026-07',
  })
  expect(repos.settings.softDelete('name')).toBe(true)
  expect(repos.settings.get('name')).toBeNull()

  // Categories
  const customCat = repos.categories.create('AI Tooling')
  expect(customCat.sort).toBe(8)
  const renamedCat = repos.categories.update(customCat.id, { name: 'AI Systems', sort: 9 })
  expect(renamedCat.name).toBe('AI Systems')
  expect(repos.categories.softDelete(customCat.id)).toBe(true)
  expect(repos.categories.getById(customCat.id)).toBeNull()

  // Customers (auto codes + no reuse after soft delete)
  const { customerA, customerB, bankInr, category } = seedBasics()
  expect(customerA.code).toBe('CUS-001')
  expect(customerB.code).toBe('CUS-002')
  const updatedCust = repos.customers.update(customerA.id, { mobile: '+91 90000 00001' })
  expect(updatedCust.mobile).toBe('+91 90000 00001')
  expect(repos.customers.softDelete(customerB.id)).toBe(true)
  expect(repos.customers.getById(customerB.id)).toBeNull()
  const customerC = repos.customers.create({ client_name: 'Beacon Labs' })
  expect(customerC.code).toBe('CUS-003')

  // Bank accounts
  expect(bankInr.code).toBe('BNK-1')
  const updatedBank = repos.bankAccounts.update(bankInr.id, { nickname: 'Ops INR' })
  expect(updatedBank.nickname).toBe('Ops INR')
  const tempBank = repos.bankAccounts.create({
    currency: 'INR',
    holder: 'Alex Morgan',
    bank_name: 'Temp Bank',
  })
  expect(tempBank.code).toBe('BNK-3')
  expect(repos.bankAccounts.softDelete(tempBank.id)).toBe(true)
  expect(repos.bankAccounts.getById(tempBank.id)).toBeNull()

  // Projects
  const project = repos.projects.create({
    name: 'Portal Redesign',
    start_date: '2026-08-01',
    status: 'In Progress',
    customer_id: customerA.id,
    category_id: category.id,
    agreed_hours: 100,
    rate_per_hour: toMinorUnits(2000),
    contract_currency: 'INR',
  })
  expect(project.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  const updatedProj = repos.projects.update(project.id, { status: 'Completed' })
  expect(updatedProj.status).toBe('Completed')

  // Services + Time Logs
  const service = repos.services.create({
    customer_id: customerA.id,
    description: 'Monthly Maintenance',
    currency: 'INR',
    service_month: '2026-08',
    billing_period: 'Monthly',
    hours_reserved: 20,
    hourly_rate: toMinorUnits(1500),
    excess_hourly_rate: toMinorUnits(2000),
    linked_project_id: project.id,
  })
  expect(service.code).toBe('SVC-0001')
  expect(() => repos.projects.update(project.id, { customer_id: 'different-customer' })).toThrow('linked quotations, services and invoices')
  const updatedService = repos.services.update(service.id, { notes: 'Includes weekend SLA' })
  expect(updatedService.notes).toBe('Includes weekend SLA')

  const log1 = repos.serviceTimeLogs.create({
    service_id: service.id,
    work_date: '2026-08-10',
    hours: 22.5,
    description: 'Deployment & monitoring',
  })
  expect(repos.serviceTimeLogs.listByService(service.id)).toHaveLength(1)
  repos.serviceTimeLogs.update(log1.id, { hours: 23 })
  expect(repos.services.calculate(service.id).amount).toBe(toMinorUnits(20 * 1500 + 3 * 2000))
  expect(() =>
    repos.serviceTimeLogs.create({ service_id: service.id, work_date: '2026-08-11', hours: 0 }),
  ).toThrow()
  expect(repos.serviceTimeLogs.softDelete(log1.id)).toBe(true)
  expect(repos.serviceTimeLogs.listByService(service.id)).toHaveLength(0)

  // Expenses
  const exp1 = repos.expenses.upsertByMonth({
    month: '2026-08',
    currency: 'INR',
    personal: toMinorUnits(40000),
    business: toMinorUnits(12000),
    notes: 'Cloud + rent',
  })
  const exp2 = repos.expenses.upsertByMonth({
    month: '2026-08',
    currency: 'INR',
    personal: toMinorUnits(42000),
    business: toMinorUnits(12000),
  })
  // A month holds one row per currency: dirhams spent the same month are a separate row.
  const expAed = repos.expenses.upsertByMonth({ month: '2026-08', currency: 'AED', personal: 0, business: toMinorUnits(300) })
  expect(exp2.id).toBe(exp1.id)
  expect(expAed.id).not.toBe(exp1.id)
  expect(exp2.personal).toBe(toMinorUnits(42000))
  expect(repos.expenses.softDelete(exp1.id)).toBe(true)
  expect(repos.expenses.getByMonth('2026-08', 'INR')).toBeNull()
  expect(repos.expenses.getByMonth('2026-08', 'AED')?.business).toBe(toMinorUnits(300))

  // Soft delete project & service
  expect(repos.services.softDelete(service.id)).toBe(true)
  expect(repos.projects.softDelete(project.id)).toBe(true)
})

test('customer mismatch is rejected on service linked_project_id and invoice links', async () => {
  const { customerA, customerB, bankInr } = seedBasics()
  const projectA = repos.projects.create({
    name: 'Project Alpha',
    status: 'In Progress',
    customer_id: customerA.id,
    agreed_hours: 10,
    rate_per_hour: toMinorUnits(1000),
    contract_currency: 'INR',
  })
  const serviceB = repos.services.create({
    customer_id: customerB.id,
    description: 'Retainer B',
    currency: 'INR',
    service_month: '2026-09',
    billing_period: 'Monthly',
    fixed_fee: toMinorUnits(25000),
  })

  expect(() =>
    repos.services.create({
      customer_id: customerB.id,
      description: 'Mismatched Service',
      currency: 'INR',
      service_month: '2026-09',
      billing_period: 'One-off',
      fixed_fee: toMinorUnits(5000),
      linked_project_id: projectA.id,
    }),
  ).toThrow('The linked project belongs to a different customer.')

  await expect(
    repos.invoices.create({
      invoice_date: '2026-09-15',
      currency: 'INR',
      billed_amount: toMinorUnits(10000),
      pay_to_bank_id: bankInr.id,
      customer_id: customerB.id,
      project_id: projectA.id,
    }),
  ).rejects.toThrow('These belong to different customers.')

  await expect(
    repos.invoices.create({
      invoice_date: '2026-09-15',
      currency: 'INR',
      billed_amount: toMinorUnits(35000),
      pay_to_bank_id: bankInr.id,
      customer_id: customerA.id,
      project_id: projectA.id,
      service_ids: [serviceB.id],
    }),
  ).rejects.toThrow('These belong to different customers.')
})

test('service on two invoices is rejected by repository and SQLite unique index', async () => {
  const { customerA, bankInr } = seedBasics()
  const service = repos.services.create({
    customer_id: customerA.id,
    description: 'Security Audit',
    currency: 'INR',
    service_month: '2026-09',
    billing_period: 'One-off',
    fixed_fee: toMinorUnits(45000),
  })

  const inv1 = await repos.invoices.create({
    invoice_date: '2026-09-20',
    currency: 'INR',
    billed_amount: toMinorUnits(45000),
    pay_to_bank_id: bankInr.id,
    customer_id: customerA.id,
    service_ids: [service.id],
  })
  expect(inv1.code).toBe('INV-0001')

  await expect(
    repos.invoices.create({
      invoice_date: '2026-09-21',
      currency: 'INR',
      billed_amount: toMinorUnits(45000),
      pay_to_bank_id: bankInr.id,
      customer_id: customerA.id,
      service_ids: [service.id],
    }),
  ).rejects.toThrow('A selected service is already on another invoice.')

  // Also test DB-level UNIQUE(service_id) backstop directly
  const inv2 = await repos.invoices.create({
    invoice_date: '2026-09-22',
    currency: 'INR',
    billed_amount: toMinorUnits(10000),
    pay_to_bank_id: bankInr.id,
    customer_id: customerA.id,
    project_id: repos.projects.create({
      name: 'Separate Project',
      status: 'In Progress',
      customer_id: customerA.id,
    }).id,
  })
  expect(() =>
    db.execute(
      `INSERT INTO invoice_services (invoice_id, service_id, created_at, updated_at, deleted_at)
       VALUES (?, ?, '2026-09-22T00:00:00.000Z', '2026-09-22T00:00:00.000Z', NULL)`,
      [inv2.id, service.id],
    ),
  ).toThrow()
})

test('payment immutability, triggers, void + reversal, and replacement', async () => {
  const { customerA, bankAed } = seedBasics()
  const project = repos.projects.create({
    name: 'Cloud Migration',
    status: 'In Progress',
    customer_id: customerA.id,
    agreed_hours: 100,
    rate_per_hour: toMinorUnits(3000),
    contract_currency: 'INR',
  })
  const invoice = await repos.invoices.create({
    invoice_date: '2026-10-01',
    currency: 'INR',
    billed_amount: toMinorUnits(100000),
    pay_to_bank_id: bankAed.id,
    invoice_pct: 0.5,
    alt_currency: 'AED',
    alt_amount: toMinorUnits(4000),
    customer_id: customerA.id,
    project_id: project.id,
  })

  // Pending payment is editable & snapshots are null
  const pending = await repos.payments.create({
    invoice_id: invoice.id,
    date_received: '2026-10-05',
    payer: 'Northwind Ops',
    bank_account_id: bankAed.id,
    amount: toMinorUnits(4255.32),
    status: 'Pending',
  })
  expect(pending.code).toBe('PAY-0001')
  expect(pending.settled_invoice_ccy).toBeNull()

  // Pending can be updated and marked Received -> writes snapshot once
  const updatedPending = await repos.payments.update(pending.id, {
    amount: toMinorUnits(4000),
  })
  expect(updatedPending.amount).toBe(toMinorUnits(4000))

  const received = await repos.payments.update(pending.id, {
    status: 'Received',
  })
  expect(received.status).toBe('Received')
  // Paid in the second currency: ⃃4,000 covers the ₹1,00,000 invoice. Nothing is converted.
  expect(received.currency).toBe('AED')
  expect(received.settled_invoice_ccy).toBe(toMinorUnits(100000))
  await expect(repos.invoices.approveShortPay(invoice.id)).rejects.toThrow('eligible shortfall')
  expect(received.project_credit).toBe(toMinorUnits(100000))

  // The invoice is paid in full, so nothing more can be recorded on it
  await expect(
    repos.payments.create({
      invoice_id: invoice.id,
      date_received: '2026-10-06',
      bank_account_id: bankAed.id,
      amount: toMinorUnits(100),
      status: 'Pending',
    }),
  ).rejects.toThrow('This invoice is already paid in full.')

  // Received payment update & delete rejected by repository AND SQLite triggers
  await expect(
    repos.payments.update(received.id, { amount: toMinorUnits(1000) }),
  ).rejects.toThrow('Received payments are immutable')
  expect(() => repos.payments.softDelete(received.id)).toThrow(
    'Received payments are immutable',
  )

  expect(() =>
    db.execute('UPDATE payments SET amount = 999 WHERE id = ?', [received.id]),
  ).toThrow('Received payments are immutable')
  expect(() =>
    db.execute("UPDATE payments SET deleted_at = '2026-10-10T00:00:00Z' WHERE id = ?", [
      received.id,
    ]),
  ).toThrow('Received payments are immutable')
  expect(() =>
    db.execute('DELETE FROM payments WHERE id = ?', [received.id]),
  ).toThrow('Received payments are immutable')

  // Void + reversal in one transaction
  const { original, reversal } = await repos.payments.void(received.id, 'Incorrect FX rate')
  expect(original.voided_at).not.toBeNull()
  expect(original.void_reason).toBe('Incorrect FX rate')
  expect(reversal.code).toBe('PAY-0002')
  expect(reversal.reverses_payment_id).toBe(received.id)
  expect(reversal.amount).toBe(-received.amount)
  expect(reversal.settled_invoice_ccy).toBe(-toMinorUnits(100000))
  expect(reversal.currency).toBe('AED')

  // Re-voiding or voiding reversal is rejected
  await expect(repos.payments.void(original.id, 'Again')).rejects.toThrow(
    'already voided',
  )
  await expect(repos.payments.void(reversal.id, 'Reverse reversal')).rejects.toThrow(
    'Reversal payments cannot be voided',
  )
  expect(() =>
    db.execute("UPDATE payments SET void_reason = 'Tamper' WHERE id = ?", [original.id]),
  ).toThrow('Received payments are immutable')

  // Invoice nets back to UNPAID after void
  const afterVoid = calculateInvoice(invoice, repos.payments.listByInvoice(invoice.id))
  expect(afterVoid.applied).toBe(0)
  expect(afterVoid.status).toBe('UNPAID')

  // Replacement payment after void is allowed
  const replacement = await repos.payments.create({
    invoice_id: invoice.id,
    date_received: '2026-10-08',
    payer: 'Northwind Ops',
    bank_account_id: bankAed.id,
    amount: toMinorUnits(4000),
    status: 'Received',
  })
  expect(replacement.code).toBe('PAY-0003')
  const afterReplace = calculateInvoice(invoice, repos.payments.listByInvoice(invoice.id))
  expect(afterReplace.applied).toBe(toMinorUnits(100000))
  expect(afterReplace.status).toBe('PAID')
})

test('Pending payment can be soft-deleted and replaced', async () => {
  const { customerA, bankInr } = seedBasics()
  const project = repos.projects.create({
    name: 'Mobile App',
    status: 'In Progress',
    customer_id: customerA.id,
  })
  const invoice = await repos.invoices.create({
    invoice_date: '2026-11-01',
    currency: 'INR',
    billed_amount: toMinorUnits(50000),
    pay_to_bank_id: bankInr.id,
    customer_id: customerA.id,
    project_id: project.id,
  })
  const pending = await repos.payments.create({
    invoice_id: invoice.id,
    date_received: '2026-11-02',
    bank_account_id: bankInr.id,
    amount: toMinorUnits(50000),
    status: 'Pending',
  })
  expect(repos.payments.softDelete(pending.id)).toBe(true)
  expect(repos.payments.getById(pending.id)).toBeNull()

  const replacement = await repos.payments.create({
    invoice_id: invoice.id,
    date_received: '2026-11-03',
    bank_account_id: bankInr.id,
    amount: toMinorUnits(50000),
    status: 'Received',
  })
  expect(replacement.status).toBe('Received')
})

test('combined invoice snapshots, invoice link validation, update, and softDelete guard', async () => {
  const { customerA, bankInr } = seedBasics()
  const project = repos.projects.create({
    name: 'Combined Engagement',
    status: 'In Progress',
    customer_id: customerA.id,
    agreed_hours: 100,
    rate_per_hour: toMinorUnits(2000),
    contract_currency: 'INR',
  })
  const svc1 = repos.services.create({
    customer_id: customerA.id,
    description: 'Retainer Sep',
    currency: 'INR',
    service_month: '2026-09',
    billing_period: 'Monthly',
    fixed_fee: toMinorUnits(20000),
  })
  const svc2 = repos.services.create({
    customer_id: customerA.id,
    description: 'Retainer Oct',
    currency: 'INR',
    service_month: '2026-10',
    billing_period: 'Monthly',
    fixed_fee: toMinorUnits(30000),
  })

  await expect(
    repos.invoices.create({
      invoice_date: '2026-10-15',
      currency: 'INR',
      billed_amount: toMinorUnits(100000),
      pay_to_bank_id: bankInr.id,
      customer_id: customerA.id,
    }),
  ).rejects.toThrow('Add an item or select a project or service.')

  const invoice = await repos.invoices.create({
    invoice_date: '2026-10-15',
    currency: 'INR',
    billed_amount: toMinorUnits(100000),
    pay_to_bank_id: bankInr.id,
    customer_id: customerA.id,
    project_id: project.id,
    service_ids: [svc1.id],
  })
  expect(invoice.service_ids).toEqual([svc1.id])

  const updated = await repos.invoices.update(invoice.id, {
    service_ids: [svc2.id],
  })
  expect(updated.service_ids).toEqual([svc2.id])

  // svc1 is now free to be linked on another invoice
  const otherInv = await repos.invoices.create({
    invoice_date: '2026-10-16',
    currency: 'INR',
    billed_amount: toMinorUnits(20000),
    pay_to_bank_id: bankInr.id,
    customer_id: customerA.id,
    service_ids: [svc1.id],
  })
  expect(await repos.invoices.softDelete(otherInv.id)).toBe(true)

  // Combined invoice payment allocates project_credit by project_share = (100k - 30k) / 100k = 0.7
  const payment = await repos.payments.create({
    invoice_id: invoice.id,
    date_received: '2026-10-20',
    bank_account_id: bankInr.id,
    amount: toMinorUnits(100000),
    status: 'Received',
  })
  expect(payment.project_credit).toBe(toMinorUnits(70000))

  // Cannot soft-delete an invoice that has an active payment
  await expect(repos.invoices.softDelete(invoice.id)).rejects.toThrow(
    'Cannot delete an invoice that has an active payment.',
  )
})


async function createShortPayInvoice(currency: 'INR' | 'AED' = 'INR') {
  const { customerA, bankInr, bankAed } = seedBasics()
  const bank = currency === 'INR' ? bankInr : bankAed
  const project = repos.projects.create({
    name: 'Milestone',
    status: 'In Progress',
    customer_id: customerA.id,
    contract_currency: currency,
  })
  return repos.invoices.create({
    invoice_date: '2026-12-19',
    currency,
    billed_amount: 10_000,
    pay_to_bank_id: bank.id,
    customer_id: customerA.id,
    project_id: project.id,
  })
}

test('migrations 002 to 004 upgrade a version 1 database and keep paid invoices paid', async () => {
  db.close()
  db = openDatabase(':memory:')
  repos = createRepositories(db)
  applyMigration001(db)
  db.execute('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)')
  db.execute("INSERT INTO schema_migrations VALUES (1, '001_initial', '2026-12-18T00:00:00Z')")
  const at = '2026-12-18T00:00:00Z'
  // Rows as version 1 wrote them: one INR-per-AED rate on each record.
  db.execute(`INSERT INTO customers (id, code, client_name, created_at, updated_at) VALUES ('c1', 'CUS-001', 'Northwind', ?, ?)`, [at, at])
  db.execute(`INSERT INTO bank_accounts (id, code, currency, holder, bank_name, created_at, updated_at)
    VALUES ('b1', 'BNK-001', 'AED', 'Alex', 'Gulf Sample Bank', ?, ?)`, [at, at])
  db.execute(`INSERT INTO projects (id, name, status, customer_id, contract_currency, planning_rate_override, created_at, updated_at)
    VALUES ('p1', 'Shop', 'In Progress', 'c1', 'INR', 24.5, ?, ?)`, [at, at])
  db.execute(`INSERT INTO invoices (id, code, invoice_date, currency, billed_amount, pay_to_bank_id, invoice_fx_rate,
    customer_id, project_id, created_at, updated_at) VALUES ('i1', 'INV-0001', '2026-12-01', 'INR', 100000, 'b1', 25,
    'c1', 'p1', ?, ?)`, [at, at])
  db.execute(`INSERT INTO payments (id, code, invoice_id, date_received, bank_account_id, amount, status, fx_rate, fx_used,
    settled_invoice_ccy, amount_inr, amount_aed, project_credit, project_receipt_inr, created_at, updated_at)
    VALUES ('pay1', 'PAY-0001', 'i1', '2026-12-02', 'b1', 4000, 'Received', 25, 25, 100000, 100000, 4000, 100000, 100000, ?, ?)`,
  [at, at])
  db.execute(`INSERT INTO settings (key, value, created_at, updated_at) VALUES ('planning_rate_manual', '23.75', ?, ?)`, [at, at])

  db.execute(`INSERT INTO expenses (id, month, personal_inr, business_inr, created_at, updated_at)
    VALUES ('e1', '2026-12', 5000, 700, ?, ?)`, [at, at])
  db.execute(`INSERT INTO settings (key, value, created_at, updated_at) VALUES ('opening_savings_inr', '250000', ?, ?)`, [at, at])

  expect(await runMigrations(db)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24])
  expect(await runMigrations(db)).toEqual([])

  // An INR invoice paid ⃃40 into a dirham bank: the payment keeps AED and the invoice gains AED 40 as its
  // second currency, so it is still paid without any rate.
  const invoice = repos.invoices.getById('i1')!
  expect(invoice).toMatchObject({ alt_currency: 'AED', alt_amount: 4000, short_pay_approved_at: null })
  expect(repos.payments.getById('pay1')).toMatchObject({
    currency: 'AED', amount: 4000, settled_invoice_ccy: 100000, project_credit: 100000,
  })
  expect(calculateInvoice(invoice, repos.payments.listByInvoice('i1')).status).toBe('PAID')
  expect(repos.expenses.getByMonth('2026-12', 'INR')).toMatchObject({ personal: 5000, business: 700 })
  expect(repos.settings.get('opening_savings_INR')).toBe('250000')

  // The rebuilt tables keep their guards: foreign keys, the received-payment trigger and the new currencies.
  const fk = db.execute<{ foreign_keys: number }>('PRAGMA foreign_keys')
  expect(fk.rows._array[0]?.foreign_keys).toBe(1)
  expect(() => db.execute("UPDATE payments SET amount = 1 WHERE id = 'pay1'")).toThrow('Received payments are immutable')
  expect(() => db.execute(`INSERT INTO invoices (id, code, invoice_date, currency, billed_amount, pay_to_bank_id,
    customer_id, created_at, updated_at) VALUES ('i2', 'INV-0002', '2026-12-01', 'INR', 1, 'missing', 'c1', ?, ?)`, [at, at]))
    .toThrow()
  expect(() => repos.bankAccounts.create({ currency: 'XYZ' as 'USD', holder: 'Alex', bank_name: 'Nowhere' })).toThrow()
  expect(repos.bankAccounts.create({ currency: 'SAR', holder: 'Alex', bank_name: 'Riyadh Sample Bank' }).currency).toBe('SAR')
})

test('approval validates received settlements and persists the timestamp and amount', async () => {
  const invoice = await createShortPayInvoice('AED')
  await expect(repos.invoices.approveShortPay(invoice.id)).rejects.toThrow('eligible shortfall')
  const pending = await repos.payments.create({
    invoice_id: invoice.id,
    date_received: '2026-12-19',
    bank_account_id: invoice.pay_to_bank_id,
    amount: 9_940,
    status: 'Pending',
  })
  await expect(repos.invoices.approveShortPay(invoice.id)).rejects.toThrow('eligible shortfall')
  await repos.payments.update(pending.id, { status: 'Received', amount: 9_900 })
  await expect(repos.invoices.approveShortPay(invoice.id)).rejects.toThrow('eligible shortfall')
  expect(repos.invoices.getById(invoice.id)?.short_pay_amount).toBeNull()

  await repos.payments.void(pending.id, 'Incorrect amount')
  await repos.payments.create({
    invoice_id: invoice.id,
    date_received: '2026-12-19',
    bank_account_id: invoice.pay_to_bank_id,
    amount: 9_940,
    status: 'Received',
  })
  const approved = await repos.invoices.approveShortPay(invoice.id)
  expect(approved.short_pay_approved_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  expect(approved.short_pay_amount).toBe(60)
  expect(repos.invoices.getById(invoice.id)).toEqual(approved)
  expect(calculateInvoice(approved, repos.payments.listByInvoice(invoice.id)).status).toBe('PAID')
})

test('void clears approval atomically with the reversal', async () => {
  const invoice = await createShortPayInvoice()
  const receipt = await repos.payments.create({
    invoice_id: invoice.id,
    date_received: '2026-12-19',
    bank_account_id: invoice.pay_to_bank_id,
    amount: 9_940,
    status: 'Received',
  })
  const approved = await repos.invoices.approveShortPay(invoice.id)
  db.execute(`CREATE TRIGGER fail_approval_clear BEFORE UPDATE OF short_pay_amount ON invoices
    BEGIN SELECT RAISE(ABORT, 'Unable to clear approval'); END`)
  await expect(repos.payments.void(receipt.id, 'Incorrect amount')).rejects.toThrow('Unable to clear approval')
  expect(repos.payments.listByInvoice(invoice.id)).toEqual([receipt])
  expect(repos.invoices.getById(invoice.id)).toEqual(approved)

  db.execute('DROP TRIGGER fail_approval_clear')
  await repos.payments.void(receipt.id, 'Incorrect amount')
  const cleared = repos.invoices.getById(invoice.id)!
  expect(cleared).toMatchObject({ short_pay_approved_at: null, short_pay_amount: null })
  expect(calculateInvoice(cleared, repos.payments.listByInvoice(invoice.id)).status).toBe('UNPAID')
})

test('customer names are unique while active on create and edit', () => {
  const first = repos.customers.create({ client_name: '  Juniper Moon  ' })
  const second = repos.customers.create({ client_name: 'Copper Kite' })
  expect(first.code).toBe('CUS-001')
  expect(repos.customers.update(first.id, { client_name: 'Juniper Moon' }).id).toBe(first.id)
  expect(() => repos.customers.create({ client_name: 'juniper moon' })).toThrow('already exists')
  expect(() => repos.customers.update(second.id, { client_name: ' Juniper Moon ' })).toThrow('already exists')
  expect(repos.customers.softDelete(first.id)).toBe(true)
  expect(repos.customers.create({ client_name: 'Juniper Moon' }).code).toBe('CUS-003')
})

test('masters protect their active project, service, invoice and payment references', async () => {
  const { customerA, bankInr, category } = seedBasics()
  const separateBank = repos.bankAccounts.create({ currency: 'INR', holder: 'Copper Kite', bank_name: 'Example Bank' })
  const project = repos.projects.create({
    name: 'Paper Lantern', status: 'In Progress', customer_id: customerA.id, category_id: category.id,
  })
  expect(repos.categories.canDelete(category.id)).toBe(false)
  expect(repos.customers.canDelete(customerA.id)).toBe(false)
  expect(() => repos.categories.softDelete(category.id)).toThrow('used by a project')
  expect(() => repos.customers.softDelete(customerA.id)).toThrow('used by a project, service or invoice')
  const service = repos.services.create({
    customer_id: customerA.id, description: 'Lantern illustrations', currency: 'INR',
    billing_period: 'One-off', service_month: '2026-11', fixed_fee: 10000,
  })
  const invoice = await repos.invoices.create({
    invoice_date: '2026-11-01', customer_id: customerA.id, currency: 'INR',
    billed_amount: 10000, project_id: project.id, pay_to_bank_id: bankInr.id,
  })
  expect(() => repos.bankAccounts.softDelete(bankInr.id)).toThrow('used by an invoice or payment')
  const payment = await repos.payments.create({
    invoice_id: invoice.id, bank_account_id: separateBank.id, amount: 10000, status: 'Pending', date_received: '2026-11-02',
  })
  expect(repos.bankAccounts.canDelete(separateBank.id)).toBe(false)
  expect(() => repos.bankAccounts.softDelete(separateBank.id)).toThrow('used by an invoice or payment')
  expect(repos.payments.softDelete(payment.id)).toBe(true)
  expect(repos.bankAccounts.canDelete(separateBank.id)).toBe(true)
  expect(repos.bankAccounts.softDelete(separateBank.id)).toBe(true)
  expect(repos.bankAccounts.canDelete(separateBank.id)).toBe(false)

  expect(() => repos.projects.softDelete(project.id)).toThrow('invoices')
  expect(repos.services.softDelete(service.id)).toBe(true)
  expect(() => repos.customers.softDelete(customerA.id)).toThrow('used by a project, service or invoice')
  expect(await repos.invoices.softDelete(invoice.id)).toBe(true)
  expect(repos.projects.softDelete(project.id)).toBe(true)
  expect(repos.categories.softDelete(category.id)).toBe(true)
  expect(repos.bankAccounts.softDelete(bankInr.id)).toBe(true)

  const anotherService = repos.services.create({
    customer_id: customerA.id, description: 'Paper illustrations', currency: 'INR',
    billing_period: 'One-off', service_month: '2026-11', fixed_fee: 10000,
  })
  expect(() => repos.customers.softDelete(customerA.id)).toThrow('used by a project, service or invoice')
  expect(repos.services.softDelete(anotherService.id)).toBe(true)
  expect(repos.customers.softDelete(customerA.id)).toBe(true)
})

test('category names stay unique and moving reorders even with tied sort values', async () => {
  const [first, second] = repos.categories.list()
  const tied = repos.categories.create('Aster Forge', first!.sort)
  expect(() => repos.categories.create('  aster forge  ')).toThrow('already exists')
  expect(() => repos.categories.update(tied.id, { name: second!.name })).toThrow('already exists')
  await repos.categories.move(first!.id, -1)
  expect(repos.categories.list().slice(0, 3).map((row) => row.id)).toEqual([first!.id, tied.id, second!.id])
  expect(repos.categories.list().map((row) => row.sort)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
})
