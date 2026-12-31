export {
  DEFAULT_DB_NAME,
  openDatabase,
  setDbDriver,
  type DbClient,
  type DbDriver,
  type DbExecutor,
  type DbQueryResult,
  type SqlRow,
  type SqlValue,
} from './db'
export { nextCode, nowIsoUtc, uuidV7, type CodeTable } from './ids'
export { parseRates, ratesText } from './repositories/base'
export { MIGRATIONS, runMigrations, type Migration } from './migrations/index'
export {
  createBankAccountsRepository,
  createBankTransfersRepository,
  createPayablesRepository,
  createExpenseItemsRepository,
  createCategoriesRepository,
  createCustomersRepository,
  createExpensesRepository,
  createFxRatesRepository,
  createInvoicesRepository,
  createPaymentsRepository,
  createProjectsRepository,
  createRepositories,
  createServicesRepository,
  createServiceTimeLogsRepository,
  createSettingsRepository,
  getHomeCurrency,
  HOME_CURRENCY_KEY,
  openingSavingsKey,
  getLegacyOpeningBalance,
  listLegacyOpeningBalances,
  type Repositories,
} from './repositories/index'
export {
  buildExchangeRateUrl,
  getDailyRates,
  type FxFetch,
  type FxLookupResult,
} from './fx/index'
export type * from './types'

export { billableAmount } from '../domain/projectCosts'
export * from './expenseOverview'
