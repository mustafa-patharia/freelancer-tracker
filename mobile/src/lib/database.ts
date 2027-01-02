import { openDatabaseAsync } from 'expo-sqlite';
import type { DbClient, DbExecutor, DbQueryResult, SqlRow, SqlValue } from '../../../src/data/db';
import { runMigrations } from '../../../src/data/migrations';
import { createRepositories } from '../../../src/data/repositories';
import { changesData, dataChanged } from './live';

// Runs the shared repositories and migrations on expo-sqlite.
async function openMobileDatabase(name = 'freelancer_tracker.sqlite'): Promise<DbClient> {
  const sqlite = await openDatabaseAsync(name, { useNewConnection: true });
  sqlite.execSync('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

  // Screens hear about a change only once it is saved, so a rolled back one is never shown.
  let active = false, changed = false;
  function execute<Row extends object = SqlRow>(query: string, params: SqlValue[] = []): DbQueryResult<Row> {
    const statement = sqlite.prepareSync(query);
    try {
      const columns = statement.getColumnNamesSync();
      const result = statement.executeSync<Row>(params);
      const rows = columns.length > 0 ? result.getAllSync() : [];
      if (!columns.length && changesData(query, result.changes)) { if (active) changed = true; else dataChanged(); }
      return {
        rows: { _array: rows, length: rows.length, item: index => rows[index] },
        rowsAffected: columns.length ? 0 : result.changes,
        insertId: result.lastInsertRowId,
      };
    } finally {
      statement.finalizeSync();
    }
  }

  const executor: DbExecutor = {
    execute,
    executeAsync: async (query, params) => execute(query, params),
  };
  let queue: Promise<unknown> = Promise.resolve();
  function outside<Row extends object = SqlRow>(query: string, params?: SqlValue[]): DbQueryResult<Row> {
    if (active) throw new Error('Database transaction in progress.');
    return execute<Row>(query, params);
  }

  // Serialize writes on one connection so foreign keys and migration PRAGMAs
  // apply to every transaction. Only the supplied executor participates.
  return {
    execute: outside,
    executeAsync: async (query, params) => outside(query, params),
    transaction<Result = void>(callback: (tx: DbExecutor) => Promise<Result>): Promise<Result> {
      const task = queue.then(async () => {
        sqlite.execSync('BEGIN IMMEDIATE');
        active = true;
        changed = false;
        try {
          const result = await callback(executor);
          sqlite.execSync('COMMIT');
          if (changed) dataChanged();
          return result;
        } catch (error) {
          if (sqlite.isInTransactionSync()) sqlite.execSync('ROLLBACK');
          throw error;
        } finally {
          active = false;
        }
      });
      queue = task.catch(() => undefined);
      return task;
    },
    close: () => sqlite.closeSync(),
  };
}

let initial: Promise<{ db: DbClient; repos: ReturnType<typeof createRepositories> }> | undefined;
export function initializeDatabase() {
  initial ??= (async () => {
    const db = await openMobileDatabase();
    try {
      await runMigrations(db);
      return { db, repos: createRepositories(db) };
    } catch (error) {
      db.close();
      throw error;
    }
  })().catch(error => { initial = undefined; throw error; });
  return initial;
}
