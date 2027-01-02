// @ts-ignore Bun provides bun:test for repository tests.
import { expect, test } from 'bun:test';
import { applyModuleOverrides, changeModule, moduleOverrides, readModulesOff, recommendModules } from './module-preferences';

test('recommendations follow what is sold and keep trade workflows independent', () => {
  const freelance = recommendModules('freelancer', '');
  expect(freelance).toEqual(expect.arrayContaining(['inventory', 'sales_orders', 'purchase_orders', 'bills']));
  expect(freelance).not.toContain('projects');
  expect(freelance).not.toContain('catalog');
  const supplier = recommendModules('supplier', '');
  expect(supplier).toEqual(expect.arrayContaining(['projects', 'quotations', 'services']));
  expect(supplier).not.toContain('inventory');
  expect(supplier).not.toContain('sales_orders');
  expect(recommendModules('freelancer', 'both')).toEqual(['people']);
  expect(recommendModules('supplier', 'services')).toContain('inventory');
  expect(recommendModules('professional', 'services')).toEqual(expect.arrayContaining(['projects', 'quotations', 'purchase_orders', 'sales_orders']));
  expect(recommendModules('professional', 'services')).not.toContain('services');
  expect(recommendModules('solo_business', 'goods')).not.toContain('inventory');

  const chosen = changeModule(freelance, 'bills', true);
  const overrides = moduleOverrides(freelance, chosen);
  expect(applyModuleOverrides(recommendModules('contractor', 'services'), overrides)).not.toContain('bills');
  expect(chosen).toContain('purchase_orders');
  expect(chosen).toContain('sales_orders');
});

test('only dependent modules follow a disabled tool, and enabling a dependent also enables its parent', () => {
  expect(readModulesOff('projects,catalog')).toEqual(['catalog', 'inventory', 'projects', 'quotations']);
  const off = changeModule(recommendModules('supplier', ''), 'quotations', true);
  expect(off).not.toContain('projects');
  expect(off).not.toContain('quotations');
  expect(off).toContain('services');
  expect(readModulesOff('services,bills')).toEqual(['services', 'bills']);
});
