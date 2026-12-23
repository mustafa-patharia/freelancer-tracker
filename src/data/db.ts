export type SqlValue = string | number | boolean | null
export type SqlRow = Record<string, SqlValue>

export interface DbQueryResult<Row extends object = SqlRow> {
  rows: {
    _array: Row[]
    length: number
    item: (idx: number) => Row | undefined
  }
  rowsAffected?: number
  insertId?: number
}

export interface DbExecutor {
  execute<Row extends object = SqlRow>(
    query: string,
    params?: SqlValue[],
  ): DbQueryResult<Row>
  executeAsync<Row extends object = SqlRow>(
    query: string,
    params?: SqlValue[],
  ): Promise<DbQueryResult<Row>>
}

export interface DbClient extends DbExecutor {
  transaction<Result = void>(
    callback: (tx: DbExecutor) => Promise<Result>,
  ): Promise<Result>
  close(): void
}

export interface DbDriver {
  open(name: string): DbClient
}

let customDriver: DbDriver | null = null

export function setDbDriver(driver: DbDriver | null): void {
  customDriver = driver
}

export const DEFAULT_DB_NAME = 'freelancer_tracker.sqlite'

export function openDatabase(name = DEFAULT_DB_NAME): DbClient {
  if (!customDriver) throw new Error('No database driver is set.')
  const db = customDriver.open(name)
  db.execute('PRAGMA foreign_keys = ON')
  return db
}
