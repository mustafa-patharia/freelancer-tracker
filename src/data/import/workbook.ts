import * as XLSX from 'xlsx'
import { SETTING_NAMES, TEMPLATE_SHEETS, type SheetKey, type TemplateSheet } from './template'

/** One data row from a sheet, keyed by template column, with its row number as people see it in Excel. */
export interface RawRow {
  row: number
  cells: Record<string, unknown>
}

export type RawTables = Partial<Record<SheetKey, RawRow[]>>

export interface ReadResult {
  tables: RawTables
  /** Sheets in the file that matched no template sheet, so people know they were left out. */
  ignored: string[]
  /** Sheets that look like a template sheet but lack required headings. */
  incomplete: { name: string; missing: string[] }[]
}

const normal = (text: unknown) => String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

const columnNames = (column: TemplateSheet['columns'][number]) => [column.label, column.key, ...(column.aliases ?? [])].map(normal)
const sheetNames = (sheet: TemplateSheet) => [sheet.name, sheet.key, ...(sheet.aliases ?? [])]

function headerScore(sheet: TemplateSheet, header: readonly unknown[]): number {
  const names = new Set(header.map(normal))
  const required = sheet.columns.filter(column => column.required)
  const matched = required.filter(column => columnNames(column).some(name => names.has(name))).length
  return required.length ? matched / required.length : 0
}

/** Finds the template sheet for a file sheet: by its name first, else by the headers it carries (a CSV). */
function matchSheet(name: string, grid: readonly unknown[][]): { sheet: TemplateSheet; headerIndex: number } | null {
  let best: { sheet: TemplateSheet; headerIndex: number; score: number } | null = null
  const named = TEMPLATE_SHEETS.find(sheet => sheetNames(sheet).some(title => normal(title) === normal(name)))
  for (let index = 0; index < Math.min(grid.length, 10); index++) {
    for (const sheet of named ? [named] : TEMPLATE_SHEETS) {
      const score = headerScore(sheet, grid[index] ?? [])
      if (score > (best?.score ?? 0)) best = { sheet, headerIndex: index, score }
    }
  }
  return best && best.score === 1 ? best : null
}

/** For a sheet that nearly matched: the required headings it still needs. */
function missingHeadings(name: string, grid: readonly unknown[][]): string[] {
  const like = (text: string) => normal(text).replace(/s$/, '')
  let best: { score: number; missing: string[] } = { score: 0, missing: [] }
  for (const sheet of TEMPLATE_SHEETS) {
    const named = sheetNames(sheet).some(title => like(title) === like(name))
    for (const line of grid.slice(0, 10)) {
      const score = headerScore(sheet, line) + (named ? 1 : 0)
      if (score < 0.5 || score <= best.score) continue
      const names = new Set(line.map(normal))
      best = { score, missing: sheet.columns
        .filter(column => column.required && !columnNames(column).some(name => names.has(name))).map(column => column.label) }
    }
  }
  return best.missing
}

function sheetRows(sheet: TemplateSheet, grid: readonly unknown[][], headerIndex: number): RawRow[] {
  const header = (grid[headerIndex] ?? []).map(normal)
  const columnAt = new Map<number, string>()
  for (const column of sheet.columns) {
    const names = columnNames(column)
    const index = header.findIndex(name => names.includes(name))
    if (index >= 0) columnAt.set(index, column.key)
  }
  const rows: RawRow[] = []
  for (let index = headerIndex + 1; index < grid.length; index++) {
    const line = grid[index] ?? []
    const cells: Record<string, unknown> = {}
    let filled = false
    for (const [at, key] of columnAt) {
      const value = line[at]
      if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) continue
      cells[key] = value
      filled = true
    }
    if (filled) rows.push({ row: index + 1, cells })
  }
  return rows
}

/** Reads an .xlsx, .xls or .csv file (as base64) into rows per template sheet. */
export function readWorkbook(base64: string): ReadResult {
  const book = XLSX.read(base64, { type: 'base64', cellDates: true })
  const tables: RawTables = {}
  const ignored: string[] = []
  const incomplete: ReadResult['incomplete'] = []
  for (const name of book.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[name]!, { header: 1, raw: true, defval: null, blankrows: true })
    const match = matchSheet(name, grid)
    if (!match) {
      if (grid.some(line => line.some(cell => cell != null && cell !== ''))) {
        ignored.push(name)
        const missing = missingHeadings(name, grid)
        if (missing.length) incomplete.push({ name, missing })
      }
      continue
    }
    tables[match.sheet.key] = [...(tables[match.sheet.key] ?? []), ...sheetRows(match.sheet, grid, match.headerIndex)]
  }
  return { tables, ignored, incomplete }
}

/** The empty template people download, with a first sheet that explains every column. */
export function buildTemplate(): string {
  const book = XLSX.utils.book_new()
  const guide: (string | null)[][] = [
    ['Toucan import template'],
    ['Optional sheets may stay blank. Keep the column headings.'],
    ['Records link by code: a project names its customer code, a payment names its invoice number.'],
    ['Importing the same file twice adds nothing twice: rows already in the app are skipped.'],
    [],
    ['Sheet', 'Column', 'Required', 'Instructions'],
  ]
  for (const sheet of TEMPLATE_SHEETS) {
    guide.push([sheet.name, null, null, sheet.about])
    for (const column of sheet.columns) guide.push([null, column.label, column.required ? 'Yes' : null, column.hint || null])
  }
  guide.push([], ['Settings names'], ...Object.keys(SETTING_NAMES).map(name => [null, name]))
  const guideSheet = XLSX.utils.aoa_to_sheet(guide)
  guideSheet['!cols'] = [{ wch: 14 }, { wch: 26 }, { wch: 10 }, { wch: 70 }]
  XLSX.utils.book_append_sheet(book, guideSheet, 'Instructions')
  for (const sheet of TEMPLATE_SHEETS) {
    const body = XLSX.utils.aoa_to_sheet([sheet.columns.map(column => column.label)])
    body['!cols'] = sheet.columns.map(column => ({ wch: Math.max(column.label.length + 2, 14) }))
    XLSX.utils.book_append_sheet(book, body, sheet.name)
  }
  return XLSX.write(book, { type: 'base64', bookType: 'xlsx' }) as string
}
