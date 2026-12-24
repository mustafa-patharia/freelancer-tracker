import { router } from 'expo-router';
import { Button, Label, Select } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { ScrollView, View } from 'react-native';
import { CURRENCY_INFO, CURRENCIES, type Currency } from '../../../src/domain';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import DateField from '../components/DateField';
import { useAppData } from '../lib/app-data';
import { selectedOption, useForm } from '../lib/form';

const currencies = CURRENCIES.map(value => ({ value, label: `${CURRENCY_INFO[value].symbol} ${value}` }));

export default function PreferencesScreen() {
  const { db, repos } = useAppData();
  const form = useForm({ currency: getHomeCurrency(db), month: repos.settings.get('first_month_tracked') ?? '' });
  return <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Card><Card.Body className="gap-4">
      <View className="gap-2"><Label>Default Currency</Label><Select value={selectedOption(currencies, form.values.currency)} onValueChange={option => { if (option && !Array.isArray(option)) form.change('currency', option.value as Currency); }} presentation="dialog">
        <Select.Trigger><Select.Value placeholder="Select Currency"/><Select.TriggerIndicator/></Select.Trigger><Select.Portal><Select.Overlay/><Select.Content presentation="dialog">{currencies.map(option => <Select.Item key={option.value} {...option}/>)}</Select.Content></Select.Portal>
      </Select></View>
      <DateField label="First Month Tracked" value={form.values.month} onChange={value => form.change('month', value)} monthOnly optional/>
      <Card.Description>Opening balances are set on each account.</Card.Description>
    </Card.Body></Card>
    {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={form.busy} onPress={() => void form.submit(async () => { await repos.settings.setMany({ home_currency: form.values.currency, first_month_tracked: form.values.month || null }); router.back(); })}>Save Preferences</Button>
  </ScrollView>;
}
