// @ts-ignore Bun provides bun:test for tests.
import { expect, test } from 'bun:test'
import { createRepositories, openDatabase, runMigrations, setDbDriver } from '../../../src/data'
import { createBunSqliteDriver } from '../../../src/data/__tests__/bunSqliteDriver'
import type { AppData } from './app-data'
import { finishOnboarding, needsOnboarding } from './onboarding'

async function emptyApp() {
  setDbDriver(createBunSqliteDriver())
  const db = openDatabase(':memory:')
  await runMigrations(db)
  return { db, repos: createRepositories(db) } as unknown as AppData
}

test('onboarding shows on an empty app until it is finished or skipped', async () => {
  const data = await emptyApp()
  expect(needsOnboarding(data)).toBe(true)
  finishOnboarding(data)
  expect(needsOnboarding(data)).toBe(false)
})

test('onboarding never interrupts someone who already has records', async () => {
  const named = await emptyApp()
  named.repos.settings.set('name', 'Alex')
  expect(needsOnboarding(named)).toBe(false)
  const banked = await emptyApp()
  banked.repos.bankAccounts.create({ holder: 'Alex', bank_name: 'A', currency: 'INR' })
  expect(needsOnboarding(banked)).toBe(false)
  const withClient = await emptyApp()
  withClient.repos.customers.create({ client_name: 'Acme' })
  expect(needsOnboarding(withClient)).toBe(false)
})
