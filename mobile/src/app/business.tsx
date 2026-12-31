import { router } from 'expo-router';
import { Button } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { FormScroll } from '../components/FormScroll';
import { LogoCard } from '../components/LogoCard';
import BusinessFields, { businessValues } from '../components/BusinessFields';
import { useAppData } from '../lib/app-data';
import { trimmedOrNull, useForm } from '../lib/form';

export default function BusinessScreen() {
  const { repos } = useAppData();
  const saved = repos.settings.getAll(), form = useForm({ ...businessValues(saved), business_logo: saved.business_logo ?? '' });
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <LogoCard title="Business Logo" name={form.values.name} logo={form.values.business_logo} onChange={logo => form.change('business_logo', logo)} form={form}/>
    <Card><Card.Body className="gap-4"><BusinessFields values={form.values} onChange={form.change}/></Card.Body></Card>
    {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={form.busy} onPress={() => void form.submit(async () => { await repos.settings.setMany(trimmedOrNull(form.values)); router.back(); })}>Save Business Details</Button>
  </FormScroll>;
}
