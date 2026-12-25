import { router } from 'expo-router';
import { Button } from 'heroui-native';
import { Dropdown } from '../components/Dropdown';
import { Alert, Card } from '../components/surfaces';
import { ScrollView } from 'react-native';
import { type Currency } from '../../../src/domain';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import DateField from '../components/DateField';
import { currencyOptions } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { useForm } from '../lib/form';

export default function PreferencesScreen() {
  const { db, repos } = useAppData();
  const form = useForm({ currency: getHomeCurrency(db), month: repos.settings.get('first_month_tracked') ?? '' });
  return <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Card><Card.Body className="gap-4">
      <Dropdown label="Default Currency" options={currencyOptions(repos.bankAccounts.list(), getHomeCurrency(db))} value={form.values.currency} onChange={value => form.change('currency', value as Currency)}/>
      <DateField label="First Month Tracked" value={form.values.month} onChange={value => form.change('month', value)} monthOnly optional/>
      <Card.Description>Opening balances are set on each account.</Card.Description>
    </Card.Body></Card>
    {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={form.busy} onPress={() => void form.submit(async () => { await repos.settings.setMany({ home_currency: form.values.currency, first_month_tracked: form.values.month || null }); router.back(); })}>Save Preferences</Button>
  </ScrollView>;
}
