import { Dropdown } from './Dropdown';
import { formatMoney, type Currency } from '../../../src/domain';
import type { CatalogRow } from '../../../src/data';
import { newItem } from './QuotationFields';
import { useModules } from '../lib/modules';

export function CatalogPicker({ items, currency, onPick, showRates = true }: { items: readonly CatalogRow[]; currency: Currency; onPick: (item: CatalogRow) => void; showRates?: boolean }) {
  const { catalog } = useModules();
  if (!catalog || !items.length) return null;
  return <Dropdown label="Add from Catalog" placeholder="Choose goods or services" value=""
    options={[{ value: '', label: 'Choose goods or services' }, ...items.map(item => ({
      value: item.id,
      label: item.name + (showRates && item.currency === currency ? `, ${formatMoney(item.rate, currency)}` : ''),
    }))]}
    onChange={value => { const item = items.find(row => row.id === value); if (item) onPick(item); }}/>;
}

export function catalogDraft(item: CatalogRow, currency: Currency, useDefaultRate = true) {
  return { ...newItem(item.name, useDefaultRate && item.currency === currency ? String(item.rate / 100) : ''),
    unit: item.unit, pricing: item.pricing, catalog_id: item.id };
}
