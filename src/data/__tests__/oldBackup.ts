import { TAX_COLUMNS, type Backup } from '../backup'

/** Takes the version 24 columns out, as a backup made before them has none. */
export function withoutTaxColumns(tables: Backup['tables']) {
  for (const [table, names] of Object.entries(TAX_COLUMNS)) for (const row of tables[table] ?? []) for (const name of names) delete row[name]
}
