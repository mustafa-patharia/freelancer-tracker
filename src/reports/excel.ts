import * as XLSX from 'xlsx'
import { reportFile } from './pdf'
import type { Cell, CellKind, Report } from './types'

/** Real numbers and dates, so the accountant can add, sort and filter them. */
function cell(value: Cell, kind: CellKind): XLSX.CellObject | null {
  if (value === null || value === '') return null
  if (typeof value === 'object') return { t: 'n', v: value.amount / 100, z: `#,##0.00 "${value.currency}"` }
  if (typeof value === 'string') return kind === 'date' ? { t: 'n', v: Math.round(Date.parse(value + 'T00:00:00Z') / 86_400_000) + 25_569, z: 'dd-mmm-yyyy' } : { t: 's', v: value }
  return kind === 'money' ? { t: 'n', v: value / 100, z: '#,##0.00' } : kind === 'percent' ? { t: 'n', v: value, z: '0.0%' } : { t: 'n', v: value }
}

/** A summary sheet, then one sheet for each table. Returned as base64. */
export function reportWorkbook(report: Report) {
  const book = XLSX.utils.book_new(), text = (v: string): XLSX.CellObject => ({ t: 's', v })
  const add = (name: string, rows: (XLSX.CellObject | null)[][], widths: number[]) => {
    const sheet = XLSX.utils.aoa_to_sheet(rows)
    sheet['!cols'] = widths.map(wch => ({ wch }))
    XLSX.utils.book_append_sheet(book, sheet, name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))
  }
  add('Summary', [[text(report.title)], [text([report.scope, report.period].filter(Boolean).join(', '))], [text(`Amounts in ${report.currency}`)], [],
    ...report.summary.map(item => [text(item.label), cell(item.value, item.kind)]), [], ...(report.notes ?? []).map(note => [text(note)])], [34, 18])
  for (const table of report.tables) if (table.rows.length) add(table.title === 'Summary' ? 'Details' : table.title, [table.columns.map(column => text(column.label)),
    ...table.rows.map(row => table.columns.map((column, index) => cell(row.cells[index] ?? null, column.kind))), ...(table.total ? [table.total.map((value, index) => cell(value, table.columns[index]!.kind))] : [])],
  table.columns.map((column, index) => column.kind === 'text' ? Math.min(40, Math.max(column.label.length + 2, ...table.rows.map(row => String(row.cells[index] ?? '').length + 2))) : Math.max(14, column.label.length + 2)))
  return { fileName: reportFile(report) + '.xlsx', base64: XLSX.write(book, { type: 'base64', bookType: 'xlsx' }) as string }
}
