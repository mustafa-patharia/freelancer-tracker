import { businessLines, esc, line, money, page, safeFile } from '../pdf/page'
import { cellText } from './format'
import type { Report } from './types'

export const reportFile = (report: Report) => safeFile([report.title, report.scope, report.period.split(',')[0]].filter(Boolean).join(' '))
const numeric = (kind: string) => kind !== 'text' && kind !== 'date'

/** Wide tables turn the sheet on its side, so no column is cut. */
export function reportPdf(report: Report, profile: Record<string, string | null>) {
  const wide = report.tables.some(table => table.columns.length > 6), show = (value: Parameters<typeof cellText>[0], kind: Parameters<typeof cellText>[1]) => esc(cellText(value, kind, report.currency, (value, currency) => money({ value, currency })))
  const row = (cells: Report['tables'][number]['rows'][number]['cells'], columns: Report['tables'][number]['columns'], tag = 'td') => columns.map((column, index) => `<${tag}${numeric(column.kind) ? ' class="right"' : ''}>${show(cells[index] ?? null, column.kind)}</${tag}>`).join('')
  return {
    wide, fileName: reportFile(report) + '.pdf',
    html: page({ title: report.title, logo: profile.business_logo ?? null }, line([report.scope, report.period].filter(Boolean).join(' | ')), `<style>
      @page{size:A4 ${wide ? 'landscape' : 'portrait'};margin:14mm} body{font-size:11px} h1{font-size:26px} header{margin-bottom:16px}
      .from{color:#526462;margin-bottom:16px} .sum{width:${wide ? '45%' : '60%'};margin-bottom:20px} .sum td{padding:5px 0;border-bottom:1px solid #E2E2E2}
      .report{margin:0 0 22px} .report thead{display:table-header-group} .report th{background:#243837;color:#fff;padding:6px 7px;text-align:left;font-weight:600} .report td{padding:6px 7px;border-bottom:1px solid #E2E2E2;vertical-align:top}
      .report .right{white-space:nowrap} .total td{font-weight:700;border-top:2px solid #243837;border-bottom:0} .note{color:#526462;margin:0 0 4px}</style>
      <div class="from">${line(...businessLines(profile))}</div>
      <table class="sum">${report.summary.map(item => `<tr><td>${item.strong ? '<strong>' : ''}${esc(item.label)}${item.strong ? '</strong>' : ''}</td><td class="right">${item.strong ? '<strong>' : ''}${show(item.value, item.kind)}${item.strong ? '</strong>' : ''}</td></tr>`).join('')}</table>
      ${report.tables.filter(table => table.rows.length).map(table => `<h2>${esc(table.title)}</h2><table class="report"><thead><tr>${table.columns.map(column => `<th${numeric(column.kind) ? ' class="right"' : ''}>${esc(column.label)}</th>`).join('')}</tr></thead>
        <tbody>${table.rows.map(item => `<tr>${row(item.cells, table.columns)}</tr>`).join('')}${table.total ? `<tr class="total">${row(table.total.map(cell => cell === '' ? '' : cell), table.columns)}</tr>` : ''}</tbody></table>`).join('')}
      ${(report.notes ?? []).map(note => `<p class="note">${esc(note)}</p>`).join('')}`),
  }
}
