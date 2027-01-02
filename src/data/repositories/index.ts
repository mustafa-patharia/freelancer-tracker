import type { DbClient } from '../db'
import { createExpenseItemsRepository } from './expenseItems'
import { createPayablesRepository } from './payables'
import { createBankTransfersRepository } from './bankTransfers'
import { createBankAccountsRepository } from './bankAccounts'
import { createCategoriesRepository } from './categories'
import { createCustomersRepository } from './customers'
import { createExpensesRepository } from './expenses'
import { createFxRatesRepository } from './fxRates'
import { createInvoicesRepository } from './invoices'
import { createPaymentsRepository } from './payments'
import { createExpenseReceiptsRepository, createPaymentReceiptsRepository } from './paymentReceipts'
import { createProjectsRepository } from './projects'
import { createQuotationsRepository } from './quotations'
import { createServicesRepository } from './services'
import { createServiceTimeLogsRepository } from './serviceTimeLogs'
import { createSettingsRepository } from './settings'
import { createPeopleRepository } from './people'
import { createMoneyInRepository } from './moneyIn'
import { createAccountChecksRepository } from './accountChecks'
import { createCatalogRepository, createTradeOrdersRepository } from './commerce'

export { createSettingsRepository, getHomeCurrency, HOME_CURRENCY_KEY, openingSavingsKey, getLegacyOpeningBalance, listLegacyOpeningBalances } from './settings'
export { createCategoriesRepository } from './categories'
export { createCustomersRepository } from './customers'
export { createBankAccountsRepository } from './bankAccounts'
export { createExpenseItemsRepository } from './expenseItems'
export { createPayablesRepository } from './payables'
export { createBankTransfersRepository } from './bankTransfers'
export { createProjectsRepository } from './projects'
export { createServicesRepository } from './services'
export { createServiceTimeLogsRepository } from './serviceTimeLogs'
export { createInvoicesRepository } from './invoices'
export { createPaymentsRepository } from './payments'
export { createPaymentReceiptsRepository } from './paymentReceipts'
export { createExpensesRepository } from './expenses'
export { createFxRatesRepository } from './fxRates'

export function createRepositories(db: DbClient) {
  return {
    settings: createSettingsRepository(db),
    categories: createCategoriesRepository(db),
    expenseCategories: createCategoriesRepository(db, 'expense_categories'),
    customers: createCustomersRepository(db),
    bankAccounts: createBankAccountsRepository(db),
    bankTransfers: createBankTransfersRepository(db),
    payables: createPayablesRepository(db),
    expenseItems: createExpenseItemsRepository(db),
    projects: createProjectsRepository(db),
    quotations: createQuotationsRepository(db),
    catalog: createCatalogRepository(db),
    orders: createTradeOrdersRepository(db),
    services: createServicesRepository(db),
    serviceTimeLogs: createServiceTimeLogsRepository(db),
    invoices: createInvoicesRepository(db),
    payments: createPaymentsRepository(db),
    expenseReceipts: createExpenseReceiptsRepository(db),
    paymentReceipts: createPaymentReceiptsRepository(db),
    expenses: createExpensesRepository(db),
    fxRates: createFxRatesRepository(db),
    people: createPeopleRepository(db),
    moneyIn: createMoneyInRepository(db),
    accountChecks: createAccountChecksRepository(db),
  }
}

export type Repositories = ReturnType<typeof createRepositories>
