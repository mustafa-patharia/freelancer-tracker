import type { DbClient } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { CategoryRow } from '../types'
import { canSoftDeleteById, queryAll, queryOne, requireFound, softDeleteById } from './base'

/** Projects and expenses each have their own list of categories, which work the same way. */
const LISTS = {
  categories: { references: [['projects', 'category_id']], inUse: 'This category is used by a project.' },
  expense_categories: { references: [['expense_items', 'category_id']], inUse: 'This category is used by an expense.' },
} as const

export function createCategoriesRepository(db: DbClient, table: keyof typeof LISTS = 'categories') {
  const { references, inUse } = LISTS[table]
  function list(): CategoryRow[] {
    return queryAll<CategoryRow>(
      db,
      `SELECT * FROM ${table} WHERE deleted_at IS NULL ORDER BY sort ASC, name ASC`,
    )
  }

  function getById(id: string): CategoryRow | null {
    return queryOne<CategoryRow>(
      db,
      `SELECT * FROM ${table} WHERE id = ? AND deleted_at IS NULL`,
      [id],
    )
  }

  function nameError(name: string, id = ''): string | undefined {
    if (queryOne(db, `SELECT id FROM ${table} WHERE name = ? COLLATE NOCASE AND id != ? AND deleted_at IS NULL`, [name.trim(), id])) {
      return 'A category with this name already exists.'
    }
  }

  function create(name: string, sort?: number): CategoryRow {
    const trimmed = name.trim()
    if (!trimmed) throw new Error('Category name is required.')
    const id = uuidV7()
    const error = nameError(trimmed)
    if (error) throw new Error(error)
    const now = nowIsoUtc()
    const nextSort =
      sort ??
      ((queryOne<{ max_sort: number | null }>(
        db,
        `SELECT MAX(sort) AS max_sort FROM ${table} WHERE deleted_at IS NULL`,
      )?.max_sort ?? 0) + 1)

    db.execute(
      `INSERT INTO ${table} (id, name, sort, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, NULL)`,
      [id, trimmed, nextSort, now, now],
    )
    return requireFound(getById(id), 'Category', id)
  }

  function update(id: string, patch: { name?: string; sort?: number }): CategoryRow {
    const existing = requireFound(getById(id), 'Category', id)
    const name = patch.name !== undefined ? patch.name.trim() : existing.name
    if (!name) throw new Error('Category name is required.')
    const sort = patch.sort ?? existing.sort
    const error = nameError(name, id)
    if (error) throw new Error(error)
    const now = nowIsoUtc()
    db.execute(
      `UPDATE ${table} SET name = ?, sort = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`,
      [name, sort, now, id],
    )
    return requireFound(getById(id), 'Category', id)
  }

  function canDelete(id: string) {
    return canSoftDeleteById(db, table, id, references)
  }

  function softDelete(id: string): boolean {
    return softDeleteById(db, table, id, references, inUse)
  }

  /** Puts a category at `index` in the list and renumbers every sort value from 1. */
  async function moveTo(id: string, index: number): Promise<void> {
    await db.transaction(async (tx) => {
      const rows = queryAll<CategoryRow>(tx,
        `SELECT * FROM ${table} WHERE deleted_at IS NULL ORDER BY sort, name`)
      const from = rows.findIndex((row) => row.id === id)
      if (from < 0 || index < 0 || index >= rows.length) return
      const [row] = rows.splice(from, 1)
      rows.splice(index, 0, row!)
      const now = nowIsoUtc()
      rows.forEach((entry, position) => {
        const sort = position + 1
        if (entry.sort !== sort) {
          tx.execute(`UPDATE ${table} SET sort = ?, updated_at = ? WHERE id = ?`, [sort, now, entry.id])
        }
      })
    })
  }

  async function move(id: string, direction: -1 | 1): Promise<void> {
    const index = list().findIndex((row) => row.id === id)
    if (index >= 0) await moveTo(id, index + direction)
  }

  return { move, moveTo, list, getById, create, update, canDelete, softDelete, nameError }
}
