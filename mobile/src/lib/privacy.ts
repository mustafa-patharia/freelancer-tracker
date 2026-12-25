import { useSyncExternalStore } from 'react';
import { formatMoney, HIDDEN_AMOUNT, hideMoney } from '../../../src/domain';

/** Set to '0' to start with amounts showing. Anything else, including never set, hides them. */
export const HIDE_AMOUNTS_KEY = 'hide_amounts';

// Hidden until the setting is read, so no amount is ever drawn first and covered afterwards.
let hideOnOpen = true, hidden = true;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function setAmountsHidden(value: boolean) {
  if (hidden === value) return;
  hidden = value;
  listeners.forEach(listener => listener());
}

/** Applies the saved setting, when the app opens and whenever it changes. */
export function setHideOnOpen(value: boolean) { hideOnOpen = value; setAmountsHidden(value); }

/** Leaving the app hides the amounts again, so they are covered on the way back in. */
export function hideAmountsOnLeave() { if (hideOnOpen) setAmountsHidden(true); }

export function useAmountsHidden() { return useSyncExternalStore(subscribe, () => hidden); }

/** Formats an amount for a screen that only shows it. Forms and invoice documents use `formatMoney`, which never hides. */
export function useMoney(): typeof formatMoney { return useAmountsHidden() ? hideMoney : formatMoney; }

const DATES = String.raw`\d{4}-\d{2}(?:-\d{2})?|(?:\d{1,2} )?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?: (?:19|20)\d{2})?(?![\d,.]*\d)`;
/** Covers the figures in a written answer while amounts are hidden. Dates and percentages stay readable. */
export function hideFigures(text: string) {
  return text.replace(new RegExp(String.raw`${DATES}|\d(?:[\d,.]*\d)?(?:\s?%)?`, 'g'), part => /^\d[\d,.]*$/.test(part) ? HIDDEN_AMOUNT : part);
}
