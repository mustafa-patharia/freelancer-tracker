import { router, useLocalSearchParams } from 'expo-router';
import { Button, Label, TextField } from 'heroui-native';
import { Alert as NativeAlert } from 'react-native';
import { useAppData } from '../lib/app-data';
import { useForm } from '../lib/form';
import { FormScroll } from './FormScroll';
import { Input } from './inputs';
import { Alert, Card } from './surfaces';

/** Adds or renames one category. `users` names the records that keep it from being deleted. */
export function CategoryForm({ list, users }: { list: 'categories' | 'expenseCategories'; users: string }) {
  const { id } = useLocalSearchParams<{ id?: string }>(), { repos } = useAppData();
  const repo = repos[list], row = id ? repo.getById(id) : null, form = useForm({ name: row?.name ?? '' });
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Card><Card.Body><TextField isRequired><Label>Category Name</Label><Input value={form.values.name} onChangeText={value => form.change('name', value)}/></TextField></Card.Body></Card>
    {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={form.busy || !form.values.name.trim()} onPress={() => void form.submit(() => {
      if (id && !row) throw new Error('Category not found.');
      if (row) repo.update(row.id, { name: form.values.name }); else repo.create(form.values.name);
      router.back();
    })}>Save Category</Button>
    {row && <Button variant="danger-soft" onPress={() => NativeAlert.alert('Delete Category?', `Categories used by ${users} cannot be deleted.`, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void form.submit(() => { repo.softDelete(row.id); router.back(); }) }])}>Delete Category</Button>}
  </FormScroll>;
}
