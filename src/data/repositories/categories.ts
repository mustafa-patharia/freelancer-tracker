import type { DbClient } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { CategoryRow } from '../types'
import { canSoftDeleteById, queryAll, queryOne, requireFound, softDeleteById } from './base'

const REFERENCES = [['projects', 'category_id']] as const

export function createCategoriesRepository(db: DbClient) {
  function list(): CategoryRow[] {
    return queryAll<CategoryRow>(
      db,
      'SELECT * FROM categories WHERE deleted_at IS NULL ORDER BY sort ASC, name ASC',
    )
  }

  function getById(id: string): CategoryRow | null {
    return queryOne<CategoryRow>(
      db,
      'SELECT * FROM categories WHERE id = ? AND deleted_at IS NULL',
      [id],
    )
  }

  function nameError(name: string, id = ''): string | undefined {
    if (queryOne(db, 'SELECT id FROM categories WHERE name = ? COLLATE NOCASE AND id != ? AND deleted_at IS NULL', [name.trim(), id])) {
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
        'SELECT MAX(sort) AS max_sort FROM categories WHERE deleted_at IS NULL',
      )?.max_sort ?? 0) + 1)

    db.execute(
      `INSERT INTO categories (id, name, sort, created_at, updated_at, deleted_at)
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
      'UPDATE categories SET name = ?, sort = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
      [name, sort, now, id],
    )
    return requireFound(getById(id), 'Category', id)
  }

  function canDelete(id: string) {
    return canSoftDeleteById(db, 'categories', id, REFERENCES)
  }

  function softDelete(id: string): boolean {
    return softDeleteById(db, 'categories', id, REFERENCES, 'This category is used by a project.')
  }

  /** Puts a category at `index` in the list and renumbers every sort value from 1. */
  async function moveTo(id: string, index: number): Promise<void> {
    await db.transaction(async (tx) => {
      const rows = queryAll<CategoryRow>(tx,
        'SELECT * FROM categories WHERE deleted_at IS NULL ORDER BY sort, name')
      const from = rows.findIndex((row) => row.id === id)
      if (from < 0 || index < 0 || index >= rows.length) return
      const [row] = rows.splice(from, 1)
      rows.splice(index, 0, row!)
      const now = nowIsoUtc()
      rows.forEach((entry, position) => {
        const sort = position + 1
        if (entry.sort !== sort) {
          tx.execute('UPDATE categories SET sort = ?, updated_at = ? WHERE id = ?', [sort, now, entry.id])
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
