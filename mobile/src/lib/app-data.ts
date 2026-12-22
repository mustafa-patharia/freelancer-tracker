import { createContext, useCallback, useContext, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import type { initializeDatabase } from './database';

export type AppData = Awaited<ReturnType<typeof initializeDatabase>>;
export const DataContext = createContext<AppData | null>(null);

export function useAppData(): AppData {
  const data = useContext(DataContext);
  if (!data) throw new Error('Database is unavailable.');
  return data;
}

/** Screens read committed rows again whenever they regain focus. */
export function useRefreshOnFocus() {
  const [, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(version => version + 1), []);
  useFocusEffect(refresh);
  return refresh;
}
