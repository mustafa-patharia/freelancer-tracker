// @ts-ignore Bun provides bun:test for unit tests.
import { expect, test } from 'bun:test'
import { changesData } from './live'

test('only a saved change to someone\'s records refreshes the screens', () => {
  expect(changesData('UPDATE bank_accounts SET show_on_dashboard = 0', 1)).toBe(true)
  expect(changesData('\n    INSERT INTO payments (id) VALUES (?)', 1)).toBe(true)
  expect(changesData('DELETE FROM "customers"', 3)).toBe(true)
  expect(changesData('UPDATE bank_accounts SET nickname = ?', 0)).toBe(false)
  expect(changesData('SELECT * FROM payments', 9)).toBe(false)
  // SQLite repeats the last count for these.
  expect(changesData('RELEASE SAVEPOINT import_1', 1)).toBe(false)
  expect(changesData('DELETE FROM sync_queue WHERE row_id = ?', 1)).toBe(false)
  expect(changesData("INSERT INTO sync_state (key, value) VALUES ('cursor', '1')", 1)).toBe(false)
})
