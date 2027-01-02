import { formatMoney, type Currency } from '../domain'

export const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
export const line = (...values: (string | null | undefined)[]) => values.filter(Boolean).map(value => esc(value).replace(/\r\n|\r|\n/g, '<br>')).join('<br>')
export const field = (label: string, value?: string | null) => value ? `<div><strong>${esc(label)}:</strong> ${esc(value)}</div>` : ''
export const safeFile = (value: string) => value.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '')
export const text = (...values: (string | null | undefined)[]) => values.filter((value): value is string => !!value)
export const contact = (...values: (string | null | undefined)[]) => text(...values).join(' | ')
export type Money = { value: number; currency: Currency }
export const money = ({ value, currency }: Money) => esc(currency === 'AED' || currency === 'SAR' ? `${currency}\u00A0${(value / 100).toFixed(2)}` : formatMoney(value, currency))

/** Who the document is from. A title such as Consultant is printed only when one is saved. */
export const businessLines = (profile: Record<string, string | null>) => text(profile.name, profile.professional_title, profile.billing_address,
  contact(profile.billing_email, profile.phone), profile.tax_id ? `${profile.tax_id_label || 'Tax ID'}: ${profile.tax_id}` : null, profile.website)

/** Only a picture saved by the app is printed, never an address the PDF would have to fetch. */
export const logoImage = (logo: string | null, className = 'logo') => logo && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(logo) ? `<img class="${className}" src="${logo}">` : ''

/** The sheet every document shares: title and details on the left, the business logo on the right. */
export const page = ({ title, logo }: { title: string; logo: string | null }, meta: string, body: string) => `<!doctype html><html><head><meta charset="UTF-8"><style>
      @page { size:A4; margin:20mm; } * { box-sizing:border-box; } body {font-family:Arial,sans-serif;color:#243837;font-size:13px;line-height:1.5;}
      h1 {color:#243837;font-size:34px;line-height:1.2;margin:0} h2 {font-size:13px;color:#243837;text-transform:uppercase;margin:0 0 8px}
      header {display:flex;justify-content:space-between;align-items:center;gap:24px;border-bottom:3px solid #243837;padding-bottom:14px;margin-bottom:28px} .meta{color:#526462}
      .logo{max-height:64px;max-width:180px;object-fit:contain} .party-logo{display:block;max-height:40px;max-width:120px;object-fit:contain;margin-top:8px}
      table{border-collapse:collapse;width:100%} tr{page-break-inside:avoid} .parties td{vertical-align:top;width:50%;padding:0 20px 22px 0}
      .items th{background:#243837;color:white;padding:10px;text-align:left} .items td{padding:16px 10px;border-bottom:1px solid #D1D1D1}
      .right{text-align:right!important} .totals{width:55%;margin:20px 0 25px auto}.totals td{padding:7px 0;border-bottom:1px solid #E2E2E2}
      .payments{margin-top:20px}.payments th{text-align:left;padding:7px 0;border-bottom:1px solid #243837}.payments td{padding:7px 0;border-bottom:1px solid #E2E2E2}
      .bank{border:1px solid #D1D1D1;padding:16px;margin-top:20px} footer{margin-top:30px;border-top:1px solid #D1D1D1;padding-top:12px;color:#526462;font-size:11px}
      .words{margin:0 0 20px;page-break-inside:avoid}
      </style></head><body><header><div><h1>${esc(title)}</h1><div class="meta">${meta}</div></div>${logoImage(logo)}</header>${body}</body></html>`
