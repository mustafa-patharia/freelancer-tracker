/** Customers, invoices, payments and accounts are core. The rest can be tailored to the business. */
export const MODULES = [
  { key: 'catalog', label: 'Item Catalog', detail: 'Reusable goods and fixed-rate or hourly services' },
  { key: 'inventory', label: 'Inventory', detail: 'Stock on hand and adjustments. Uses the Item Catalog.' },
  { key: 'purchase_orders', label: 'Purchase Orders', detail: 'Orders you place with suppliers' },
  { key: 'sales_orders', label: 'Sales Orders', detail: 'Customer orders you confirm and fulfill' },
  { key: 'projects', label: 'Projects', detail: 'Manage a job from planning to payment' },
  { key: 'quotations', label: 'Quotations', detail: 'Send prices and payment stages for projects. Uses Projects.' },
  { key: 'services', label: 'Recurring Services & Time', detail: 'Retainers, billable hours and time logs' },
  { key: 'expenses', label: 'Expenses', detail: 'Business and personal costs' },
  { key: 'bills', label: 'Vendor Bills', detail: 'Supplier invoices and what you still owe' },
  { key: 'people', label: 'People', detail: 'Shared costs and repayments' },
] as const;
export type ModuleKey = typeof MODULES[number]['key'];
export const MODULES_KEY = 'modules_off';

export const WORK_SECTIONS = [
  { name: 'Projects', module: 'projects' },
  { name: 'Services', module: 'services' },
  { name: 'Sales Orders', module: 'sales_orders' },
  { name: 'Purchase Orders', module: 'purchase_orders' },
] as const satisfies readonly { name: string; module: ModuleKey }[];

export const MONEY_SECTIONS = [
  { name: 'Invoices' },
  { name: 'Payments' },
  { name: 'Expenses', module: 'expenses' },
  { name: 'Vendor Bills', module: 'bills' },
] as const satisfies readonly { name: string; module?: ModuleKey }[];

const keys = MODULES.map(item => item.key);
const dependencies: Partial<Record<ModuleKey, ModuleKey>> = { quotations: 'projects', inventory: 'catalog' };

function normalized(off: ReadonlySet<ModuleKey>): ModuleKey[] {
  return keys.filter(key => {
    const parent = dependencies[key];
    return off.has(key) || (parent != null && off.has(parent));
  });
}

/** Keep existing profiles and older backups on their saved choices. New module keys start on there. */
export function readModulesOff(saved: string | null | undefined): ModuleKey[] {
  const stored = new Set((saved ?? '').split(','));
  return normalized(new Set(keys.filter(key => stored.has(key))));
}

export function changeModule(off: readonly ModuleKey[], key: ModuleKey, on: boolean): ModuleKey[] {
  const next = new Set(off);
  if (on) {
    next.delete(key);
    const parent = dependencies[key];
    if (parent) next.delete(parent);
  } else {
    next.add(key);
  }
  return normalized(next);
}

export const OFFERINGS = [
  { value: 'services', label: 'Services' },
  { value: 'goods', label: 'Goods' },
  { value: 'both', label: 'Goods and Services' },
] as const;

export function defaultOffering(businessType: string) {
  return businessType === 'supplier' ? 'goods' : 'services';
}

/** Suggestions are only applied at setup. Settings changes never alter a customer's records. */
export function recommendModules(businessType: string, offering: string): ModuleKey[] {
  const sells = OFFERINGS.some(item => item.value === offering) ? offering : defaultOffering(businessType);
  const on = new Set<ModuleKey>(['catalog', 'expenses']);
  if (sells !== 'services') {
    for (const key of ['inventory', 'purchase_orders', 'sales_orders', 'bills'] as const) on.add(key);
  }
  if (sells !== 'goods') {
    on.add('services');
    if (businessType === 'freelancer' || businessType === 'contractor') {
      on.add('projects');
      on.add('quotations');
    }
    if (businessType === 'contractor') on.add('bills');
  }
  return keys.filter(key => !on.has(key));
}

export function moduleOverrides(recommended: readonly ModuleKey[], chosen: readonly ModuleKey[]) {
  return Object.fromEntries(keys.filter(key => recommended.includes(key) !== chosen.includes(key))
    .map(key => [key, !chosen.includes(key)])) as Partial<Record<ModuleKey, boolean>>;
}

export function applyModuleOverrides(recommended: readonly ModuleKey[], overrides: Partial<Record<ModuleKey, boolean>>) {
  const disabled = new Set(keys.filter(key => overrides[key] == null ? recommended.includes(key) : !overrides[key]));
  for (const key of keys) {
    const parent = dependencies[key];
    if (overrides[key] === true && parent && overrides[parent] !== false) disabled.delete(parent);
  }
  return normalized(disabled);
}
