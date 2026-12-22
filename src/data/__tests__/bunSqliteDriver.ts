// @ts-ignore Bun provides bun:sqlite for running the data layer in tests.
import { Database } from 'bun:sqlite'
import type { DbClient, DbDriver, DbExecutor, DbQueryResult, SqlRow, SqlValue } from '../db'

function wrapResult<Row extends object>(
  rows: Row[],
  rowsAffected?: number,
  insertId?: number,
): DbQueryResult<Row> {
  return {
    rows: {
      _array: rows,
      length: rows.length,
      item: (idx: number) => rows[idx],
    },
    rowsAffected,
    insertId,
  }
}

function runStatement<Row extends object>(
  sqlite: Database,
  query: string,
  params: SqlValue[] = [],
): DbQueryResult<Row> {
  const stmt = sqlite.query(query)
  const trimmed = query.trimStart().toUpperCase()
  const returnsRows =
    trimmed.startsWith('SELECT') ||
    trimmed.startsWith('PRAGMA') ||
    trimmed.startsWith('WITH') ||
    trimmed.includes('RETURNING')

  if (returnsRows) {
    const rows = stmt.all(...params) as Row[]
    return wrapResult(rows, 0)
  }

  const info = stmt.run(...params) as { changes?: number; lastInsertRowid?: number | bigint }
  const lastId =
    info.lastInsertRowid != null ? Number(info.lastInsertRowid) : undefined
  return wrapResult([], info.changes ?? 0, lastId)
}

export function createBunSqliteDriver(): DbDriver {
  return {
    open(name: string): DbClient {
      const sqlite = new Database(name)
      sqlite.exec('PRAGMA foreign_keys = ON;')

      const executor: DbExecutor = {
        execute: <Row extends object = SqlRow>(query: string, params: SqlValue[] = []) =>
          runStatement<Row>(sqlite, query, params),
        executeAsync: async <Row extends object = SqlRow>(
          query: string,
          params: SqlValue[] = [],
        ) => runStatement<Row>(sqlite, query, params),
      }

      let txQueue: Promise<unknown> = Promise.resolve()

      return {
        ...executor,
        transaction: <Result = void>(
          callback: (tx: DbExecutor) => Promise<Result>,
        ): Promise<Result> => {
          const run = txQueue.then(async () => {
            sqlite.exec('BEGIN IMMEDIATE;')
            try {
              const result = await callback(executor)
              sqlite.exec('COMMIT;')
              return result
            } catch (error) {
              try {
                sqlite.exec('ROLLBACK;')
              } catch {
                // Ignore rollback error if transaction already aborted.
              }
              throw error
            }
          })
          txQueue = run.catch(() => undefined)
          return run
        },
        close: () => sqlite.close(),
      }
    },
  }
}
