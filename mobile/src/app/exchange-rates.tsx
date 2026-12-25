import { router } from 'expo-router';
import { Button, Label, TextField } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { FormScroll } from '../components/FormScroll';
import { Input } from '../components/inputs';
import { SiteLink } from '../components/SiteLink';
import { useAppData } from '../lib/app-data';
import { trimmedOrNull, useForm } from '../lib/form';

export default function ExchangeRatesScreen() {
  const { repos } = useAppData();
  const form = useForm({ exchange_api_key: repos.settings.get('exchange_api_key') ?? '' });
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Card><Card.Body className="gap-4">
      <Card.Description>A key fetches daily rates for you. Without one, you can type rates yourself.</Card.Description>
      <Card.Description>To get a free key, open the site below and sign up with your email. Confirm the email they send, sign in, then copy your API key and paste it here. No card is needed.</Card.Description>
      <SiteLink url="https://app.exchangerate-api.com/sign-up"/>
      <TextField><Label>ExchangeRate API Key (optional)</Label><Input secureTextEntry autoCapitalize="none" autoCorrect={false} value={form.values.exchange_api_key} onChangeText={value => form.change('exchange_api_key', value)}/></TextField>
      <Card.Description>The key stays on this phone.</Card.Description>
    </Card.Body></Card>
    {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={form.busy} onPress={() => void form.submit(async () => { await repos.settings.setMany(trimmedOrNull(form.values)); router.back(); })}>Save Exchange Rates</Button>
  </FormScroll>;
}
