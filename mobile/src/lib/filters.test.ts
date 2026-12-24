// @ts-ignore Bun provides bun:test for tests.
import { expect, test } from 'bun:test'
import { applyFilters, countFilters, inPeriod, optionsIn, toggleFilter, type FilterGroup } from './filters'

type Row = { customer: string; paid: boolean }
const rows: Row[] = [{ customer: 'a', paid: true }, { customer: 'a', paid: false }, { customer: 'b', paid: false }, { customer: 'c', paid: false }]
const groups: FilterGroup<Row>[] = [
  { key: 'customer', label: 'Customer', options: [], test: (row, value) => row.customer === value },
  { key: 'paid', label: 'Payment', options: [], test: (row, value) => row.paid === (value === 'Paid') },
]

test('options widen a group and groups narrow the list', () => {
  expect(applyFilters(rows, groups, {})).toHaveLength(4)
  expect(applyFilters(rows, groups, { customer: ['a', 'b'] })).toHaveLength(3)
  expect(applyFilters(rows, groups, { customer: ['a', 'b'], paid: ['Unpaid'] })).toEqual([rows[1]!, rows[2]!])
  expect(applyFilters(rows, groups, { customer: [], paid: ['Paid'] })).toEqual([rows[0]!])
})

test('choosing an option twice clears it', () => {
  const once = toggleFilter({}, 'customer', 'a')
  expect(countFilters(toggleFilter(once, 'paid', 'Paid'))).toBe(2)
  expect(countFilters(toggleFilter(once, 'customer', 'a'))).toBe(0)
})

test('periods cross the new year, and options list only what is used', () => {
  const january = new Date(2027, 0, 5)
  expect(inPeriod('2026-12-22', 'last-month', january)).toBe(true)
  expect(inPeriod('2026-12-22', 'this-year', january)).toBe(false)
  expect(inPeriod('2026-12-22', 'last-year', january)).toBe(true)
  expect(inPeriod(null, 'this-year', january)).toBe(false)
  expect(optionsIn(['INR', null, 'AED', 'INR'])).toEqual([{ value: 'AED', label: 'AED' }, { value: 'INR', label: 'INR' }])
})
