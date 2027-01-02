import { useAppData, useLiveData } from './app-data';
import { MODULES, MODULES_KEY, readModulesOff, type ModuleKey } from './module-preferences';

export * from './module-preferences';

/** Which modules are on. Switching one off hides it and keeps its records. */
export function useModules(): Record<ModuleKey, boolean> {
  const { repos } = useAppData();
  useLiveData();
  const off = readModulesOff(repos.settings.get(MODULES_KEY));
  return Object.fromEntries(MODULES.map(({ key }) => [key, !off.includes(key)])) as Record<ModuleKey, boolean>;
}
