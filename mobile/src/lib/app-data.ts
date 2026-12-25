import { createContext, useContext } from 'react';
import type { initializeDatabase } from './database';
import { dataChanged, useDataVersion } from './live';

export type AppData = Awaited<ReturnType<typeof initializeDatabase>>;
export const DataContext = createContext<AppData | null>(null);

export function useAppData(): AppData {
  const data = useContext(DataContext);
  if (!data) throw new Error('Database is unavailable.');
  return data;
}

/** The screen reads its records again whenever something is saved, here or by sync. Returns a way to ask for it by hand. */
export function useLiveData() {
  useDataVersion();
  return dataChanged;
}
