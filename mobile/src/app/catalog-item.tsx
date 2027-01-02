import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button } from 'heroui-native';
import { getHomeCurrency } from '../../../src/data';
import type { CatalogInput } from '../../../src/data';
import type { Currency } from '../../../src/domain';
import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import { Section } from '../components/Section';
import { Alert } from '../components/surfaces';
import { InputRow, Outcome, Rows, ValueRow } from '../components/Rows';
import { Text } from '../components/Text';
import DateField from '../components/DateField';
import { currencyOptions } from '../lib/accounts';
import { useAppData, useLiveData } from '../lib/app-data';
import { amountMinor, today, useForm } from '../lib/form';
import { showDay } from '../lib/dates';
import { showPopUp } from '../lib/pop-up';
import { defaultOffering, useModules } from '../lib/modules';

export default function CatalogItemScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>(), { repos, db } = useAppData();
  const { inventory } = useModules();
  useLiveData();
  const row = id ? repos.catalog.getById(id) : null;
  const businessType = repos.settings.get('business_type'), offering = repos.settings.get('business_offerings') ?? (businessType ? defaultOffering(businessType) : null);
  const form = useForm({
    name: row?.name ?? '', kind: row?.kind ?? (offering === 'services' ? 'service' : 'goods'), pricing: row?.pricing ?? 'fixed', unit: row?.unit ?? '',
    rate: row == null ? '' : String(row.rate / 100), minimum: row?.minimum_stock == null ? '' : String(row.minimum_stock), currency: row?.currency ?? getHomeCurrency(db), opening: '',
  });
  const adjustment = useForm({ quantity: '', date: today(), reason: '' });
  const { values, change } = form;
  const goods = values.kind === 'goods', hourly = !goods && values.pricing === 'hourly';
  const history = row && goods && inventory ? repos.catalog.history(row.id) : [];

  if (id && !row) return <Text className="p-4 font-normal text-muted">Catalog item not found.</Text>;
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: row ? row.code : 'New Catalog Item' }}/>
    {row && <HeaderActions actions={[]} more={[{ label: 'Archive Item', danger: true, onPress: () => showPopUp(
      'Archive Item', 'This item will no longer appear when you add new lines.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Archive', style: 'destructive', onPress: () => void form.submit(async () => {
          await repos.catalog.archive(row.id);
          router.back();
        }) },
      ]) }]}/>}
    <Rows>
      <InputRow label="Item Name" value={values.name} onChangeText={value => change('name', value)}/>
      <Dropdown look="row" label="Type" options={[{ value: 'goods', label: 'Goods' }, { value: 'service', label: 'Service' }]}
        value={values.kind} disabled={!!row} onChange={value => change('kind', value as CatalogInput['kind'])}/>
      {!goods && <Dropdown look="row" label="Pricing" options={[{ value: 'fixed', label: 'Fixed Rate' }, { value: 'hourly', label: 'Hourly Rate' }]}
        value={values.pricing} onChange={value => change('pricing', value as CatalogInput['pricing'])}/>}
      {!hourly && <InputRow label="Unit" placeholder={goods ? 'units' : 'Optional'} value={values.unit} editable={!row || !goods} onChangeText={value => change('unit', value)}/>}
      <Dropdown look="row" label="Currency" options={currencyOptions([])} value={values.currency} onChange={value => change('currency', value as Currency)}/>
      <InputRow label={hourly ? 'Hourly Rate' : 'Default Rate'} value={values.rate} keyboardType="decimal-pad" placeholder="0" onChangeText={value => change('rate', value)}/>
      {!row && goods && inventory && <InputRow label="Opening Stock" value={values.opening} keyboardType="decimal-pad" placeholder="0" onChangeText={value => change('opening', value)}/>}
      {goods && inventory && <InputRow label="Minimum Stock" value={values.minimum} keyboardType="decimal-pad" placeholder="Optional" onChangeText={value => change('minimum', value)}/>}
    </Rows>
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <LimeButton isDisabled={form.busy || !values.name.trim()} onPress={() => void form.submit(async () => {
      const opening = goods && inventory && !row ? Number(values.opening) : 0;
      const saved = await repos.catalog.save({
        name: values.name, kind: values.kind, pricing: hourly ? 'hourly' : 'fixed', unit: values.unit,
        rate: amountMinor(values.rate || '0', true), currency: values.currency,
        minimum_stock: goods && values.minimum.trim() ? Number(values.minimum) : null,
      }, row?.id, opening);
      router.replace({ pathname: '/catalog-item', params: { id: saved.id } });
    })}>{row ? 'Save Catalog Item' : 'Add to Catalog'}</LimeButton>
    {row && goods && inventory && <Section title="Stock">
      <Outcome lines={[[ 'On Hand', `${row.stock ?? 0} ${row.unit}` ]]}/>
      <Rows>
        <InputRow label="Change in Quantity" value={adjustment.values.quantity} keyboardType="numbers-and-punctuation"
          placeholder="Add or subtract" onChangeText={value => adjustment.change('quantity', value)}/>
        <DateField look="row" label="Date" value={adjustment.values.date} onChange={value => adjustment.change('date', value)}/>
        <InputRow label="Reason" value={adjustment.values.reason} onChangeText={value => adjustment.change('reason', value)}/>
      </Rows>
      {!!adjustment.error && <Alert status="danger"><Alert.Content><Alert.Description>{adjustment.error}</Alert.Description></Alert.Content></Alert>}
      <Button variant="outline" isDisabled={adjustment.busy || !adjustment.values.quantity.trim() || !adjustment.values.reason.trim()} onPress={() => void adjustment.submit(async () => {
        await repos.catalog.adjust(row.id, Number(adjustment.values.quantity), adjustment.values.date, adjustment.values.reason);
        adjustment.change('quantity', '');
        adjustment.change('reason', '');
      })}>Record Adjustment</Button>
      {history.length > 0 && <Rows>{history.map(item => <ValueRow key={item.id} label={`${item.label}, ${showDay(item.day)}`}
        value={`${item.quantity > 0 ? '+' : ''}${item.quantity}`} onPress={item.order_id ? () => router.push({ pathname: '/order', params: { id: item.order_id! } }) : undefined}/>)}</Rows>}
    </Section>}
  </FormScroll>;
}
