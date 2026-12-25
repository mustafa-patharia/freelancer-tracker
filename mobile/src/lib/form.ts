import { useCallback, useRef, useState } from 'react';
import { toMinorUnits } from '../../../src/domain/money';

export function useForm<T extends Record<string, string>>(initial: T) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const change = useCallback(<K extends keyof T>(key: K, value: T[K]) => {
    setValues(previous => ({ ...previous, [key]: value }));
    setError('');
  }, []);
  async function submit(action: () => void | Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not complete this action.'); }
    finally { running.current = false; setBusy(false); }
  }
  return { values, change, error, setError, busy, submit };
}

export function amountMinor(text: string, allowZero = false, allowNegative = false) {
  const cleaned = text.trim();
  if (!(allowNegative ? /^-?\d+(?:\.\d{0,2})?$/ : /^\d+(?:\.\d{0,2})?$/).test(cleaned)) {
    throw new Error('Enter a valid amount with up to two decimal places.');
  }
  const amount = toMinorUnits(Number(cleaned));
  if (!Number.isSafeInteger(amount) || (!allowZero && amount === 0) || (!allowNegative && amount < 0)) {
    throw new Error(allowZero ? 'Enter a valid amount.' : 'Enter a positive amount.');
  }
  return amount;
}

/** For showing what an amount leads to while it is still being typed. */
export function amountSoFar(text: string) { try { return amountMinor(text); } catch { return 0; } }

export function today() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export type Option = { value: string; label: string };
export function selectedOption(options: readonly Option[], value: string) { return options.find(option => option.value === value); }

export function trimmedOrNull(values: Record<string, string>) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim() || null]));
}

/** 'PARTIALLY PAID' reads as 'Partially Paid'. */
export function statusLabel(status: string) { return status.toLowerCase().replace(/\b[a-z]/g, letter => letter.toUpperCase()); }
export const counted = (count: number, name: string) => `${count} ${name}${count === 1 ? '' : 's'}`;
