import { roundDecimal } from './money'
import type { Invoice, MinorUnits } from './types'

/** GST state codes, as used in the first two digits of a GSTIN. */
export const GST_STATES = [
  ['01', 'Jammu and Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'], ['05', 'Uttarakhand'],
  ['06', 'Haryana'], ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'], ['10', 'Bihar'], ['11', 'Sikkim'],
  ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'], ['14', 'Manipur'], ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'],
  ['18', 'Assam'], ['19', 'West Bengal'], ['20', 'Jharkhand'], ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'],
  ['24', 'Gujarat'], ['26', 'Dadra and Nagar Haveli and Daman and Diu'], ['27', 'Maharashtra'], ['29', 'Karnataka'], ['30', 'Goa'],
  ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'], ['35', 'Andaman and Nicobar Islands'],
  ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh'], ['96', 'Outside India'], ['97', 'Other Territory'],
] as const
const states = new Map<string, string>(GST_STATES)
export const gstState = (code: string | null | undefined) => code ? states.get(code) ?? null : null

/** The GST rates to choose from, with the saved one even when it is unusual. */
export const gstRates = (saved?: number | null) => [...new Set([0, 5, 12, 18, 28, 40, ...(saved == null ? [] : [saved])])].sort((a, b) => a - b).map(rate => ({ value: String(rate), label: rate ? `${rate}%` : '0%, No GST' }))

/** The GSTIN in a tax ID, or null when it is a PAN or another number. */
export function gstin(value: string | null | undefined): string | null {
  const text = (value ?? '').replace(/\s/g, '').toUpperCase()
  return /^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]{3}$/.test(text) && states.has(text.slice(0, 2)) ? text : null
}
export const gstinState = (value: string | null | undefined) => gstin(value)?.slice(0, 2) ?? null

export interface GstSplit { taxable: MinorUnits; gst: MinorUnits; cgst: MinorUnits | null; sgst: MinorUnits | null; igst: MinorUnits | null }

/**
 * The GST inside an invoice total. Null when no rate was entered. The three parts stay null until both the
 * business state and the place of supply are known, because they decide between CGST with SGST and IGST.
 */
export function invoiceGst(invoice: Pick<Invoice, 'billed_amount' | 'gst_rate' | 'place_of_supply'>, businessState: string | null): GstSplit | null {
  const rate = invoice.gst_rate
  if (rate == null) return null
  const gst = roundDecimal(invoice.billed_amount * rate / (100 + rate)), supply = invoice.place_of_supply
  if (!gst) return { taxable: invoice.billed_amount, gst: 0, cgst: 0, sgst: 0, igst: 0 }
  if (!businessState || !supply) return { taxable: invoice.billed_amount - gst, gst, cgst: null, sgst: null, igst: null }
  if (businessState !== supply) return { taxable: invoice.billed_amount - gst, gst, cgst: 0, sgst: 0, igst: gst }
  // CGST and SGST are always equal, so an odd paisa stays in the taxable value.
  const half = Math.floor(gst / 2)
  return { taxable: invoice.billed_amount - half * 2, gst: half * 2, cgst: half, sgst: half, igst: 0 }
}

/** Checks the GST details of an invoice and puts them in the form they are saved in. */
export function invoiceTaxValues(input: Pick<Invoice, 'due_date' | 'gst_rate' | 'hsn_sac' | 'place_of_supply'>, invoiceDate: string) {
  const rate = input.gst_rate ?? null, hsn = input.hsn_sac?.replace(/\s/g, '') || null, supply = input.place_of_supply || null, due = input.due_date || null
  if (rate != null && (!Number.isFinite(rate) || rate < 0 || rate > 100)) throw new Error('Enter a GST rate between 0% and 100%.')
  if (hsn && !/^\d{4,8}$/.test(hsn)) throw new Error('Enter an HSN or SAC code of 4 to 8 digits.')
  if (supply && !states.has(supply)) throw new Error('Choose the place of supply.')
  if (due && due < invoiceDate) throw new Error('The due date cannot be before the invoice date.')
  return { due_date: due, gst_rate: rate, hsn_sac: hsn, place_of_supply: supply }
}

/** Checks GST paid on a bill or an expense. */
export function purchaseGstValues(input: { gst_amount?: number | null; vendor_gstin?: string | null }, amount: MinorUnits) {
  const gst = input.gst_amount ?? null, typed = input.vendor_gstin?.trim() || null, vendor = gstin(typed)
  if (gst != null && (!Number.isSafeInteger(gst) || gst < 0 || gst > amount)) throw new Error('GST must be part of the amount, so it cannot be more than it.')
  if (typed && !vendor) throw new Error('Check the vendor GSTIN. It has 15 letters and digits.')
  return { gst_amount: gst, vendor_gstin: vendor }
}
