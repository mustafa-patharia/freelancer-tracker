import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import type { initializeDatabase } from './database';

export type AppData = Awaited<ReturnType<typeof initializeDatabase>>;
export const DataContext = createContext<AppData | null>(null);

export function useAppData(): AppData {
  const data = useContext(DataContext);
  if (!data) throw new Error('Database is unavailable.');
  return data;
}

const open = new Set<() => void>();
/** Call after sync writes another phone's records, so the screen being looked at shows them. */
export function refreshOpenScreens() { open.forEach(refresh => refresh()); }

/** Screens read committed rows again whenever they regain focus, or when sync brings new ones. */
export function useRefreshOnFocus() {
  const [, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(version => version + 1), []);
  useOnNewData(refresh);
  return refresh;
}
export function useOnNewData(refresh: () => void) {
  useFocusEffect(refresh);
  useEffect(() => { open.add(refresh); return () => { open.delete(refresh); }; }, [refresh]);
}
