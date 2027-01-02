import type { DbClient } from '../data/db'
import type { Repositories } from '../data/repositories'
import type { BankAccountRow } from '../data/types'
import type { Currency, MinorUnits } from '../domain'

export type CellKind = 'text' | 'date' | 'number' | 'percent' | 'money'
export interface Column { label: string; kind: CellKind }
/** An amount in another currency than the report's. */
export interface Amount { amount: MinorUnits; currency: Currency }
/** Money is in minor units of the report's currency. Null prints as a dash. */
export type Cell = string | number | null | Amount
export type Link = { path: '/invoice-detail' | '/expense-detail' | '/bill-detail' | '/project-detail' | '/quotation-detail' | '/order' | '/catalog-item' | '/person-detail' | '/service-detail'; id: string }
export interface Row { cells: Cell[]; link?: Link }
export interface Table { title: string; columns: Column[]; rows: Row[]; total?: Cell[]
  /** Columns for money in and money out. On a phone a line leads with the one it has, not with its balance. */
  moved?: readonly [into: number, out: number] }
export interface Summary { label: string; value: Cell; kind: CellKind; strong?: boolean }
export interface ReportBody { summary: Summary[]; tables: Table[]; notes?: string[] }
export interface Report extends ReportBody { title: string; scope: string; period: string; currency: Currency }

export type ReportModule = 'catalog' | 'inventory' | 'purchase_orders' | 'sales_orders' | 'projects' | 'quotations' | 'services' | 'expenses' | 'bills' | 'people'
export const REPORT_GROUPS = ['Money', 'Customers', 'Work', 'Spending', 'Orders and Stock', 'Tax'] as const
export interface ReportSpec {
  key: string
  title: string
  detail: string
  group: typeof REPORT_GROUPS[number]
  /** Hidden while this module is off. */
  module?: ReportModule
  /** `day`: as it stood on one day. `all`: everything so far. */
  range: 'period' | 'year' | 'day' | 'all'
  pick: 'currency' | 'account' | 'customer' | 'none'
  /** Indian tax reports are in rupees only. */
  currency?: Currency
  build: (input: ReportInput) => ReportBody
}
export interface ReportInput {
  repos: Repositories
  db: DbClient
  /** Both days count. A `day` or `all` report reads up to `to`. */
  from: string
  to: string
  currency: Currency
  /** For an account report: one account, or every account in one currency. */
  accounts: readonly BankAccountRow[]
  customerId: string
}
