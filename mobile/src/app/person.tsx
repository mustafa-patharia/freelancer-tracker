import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Label, TextField } from 'heroui-native';
import { FormScroll } from '../components/FormScroll';
import { Input } from '../components/inputs';
import { Alert, Card } from '../components/surfaces';
import { useAppData } from '../lib/app-data';
import { useForm } from '../lib/form';

/** Adds or renames one person. */
export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>(), { repos } = useAppData();
  const person = id ? repos.people.getById(id) : null, form = useForm({ name: person?.name ?? '' });
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: person ? 'Edit Person' : 'New Person' }}/>
    <Card><Card.Body><TextField isRequired><Label>Name</Label><Input value={form.values.name} onChangeText={value => form.change('name', value)} autoCapitalize="words" autoFocus={!person}/></TextField></Card.Body></Card>
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={form.busy || !form.values.name.trim()} onPress={() => void form.submit(() => {
      if (id && !person) throw new Error('Person not found.');
      if (person) { repos.people.rename(person.id, form.values.name); router.back(); }
      else router.replace({ pathname: '/person-detail', params: { id: repos.people.create(form.values.name).id } });
    })}>Save Person</Button>
  </FormScroll>;
}
