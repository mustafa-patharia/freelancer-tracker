import { useAppData } from './app-data';

/** Parts of the app a business may not need. Customers, projects, invoices, payments and accounts are always there. */
export const MODULES = [
  { key: 'quotations', label: 'Quotations', detail: 'Project prices sent as PDF' },
  { key: 'services', label: 'Services', detail: 'Recurring work and hours' },
  { key: 'expenses', label: 'Expenses', detail: 'Business and personal costs' },
  { key: 'bills', label: 'Vendor Bills', detail: 'Amounts owed to vendors' },
  { key: 'people', label: 'People', detail: 'Shared costs and repayments' },
] as const;
export type ModuleKey = typeof MODULES[number]['key'];
export const MODULES_KEY = 'modules_off';

/** Only what is switched off is saved, so a module added later starts on. */
export const readModulesOff = (saved: string | null | undefined): ModuleKey[] => MODULES.map(item => item.key).filter(key => (saved ?? '').split(',').includes(key));

/** Which modules are on. Switching one off hides it and keeps its records. */
export function useModules(): Record<ModuleKey, boolean> {
  const { repos } = useAppData(), off = readModulesOff(repos.settings.get(MODULES_KEY));
  return Object.fromEntries(MODULES.map(({ key }) => [key, !off.includes(key)])) as Record<ModuleKey, boolean>;
}
