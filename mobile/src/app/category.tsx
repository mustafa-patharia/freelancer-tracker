import { router,useLocalSearchParams } from 'expo-router';
import { Alert, Button, Card, Input, Label, TextField } from 'heroui-native';
import { Alert as NativeAlert, ScrollView } from 'react-native';
import { useAppData } from '../lib/app-data';
import { useForm } from '../lib/form';
export default function CategoryForm(){
 const {id}=useLocalSearchParams<{id?:string}>(),{repos}=useAppData(),row=id?repos.categories.getById(id):null;const form=useForm({name:row?.name??''});
 return <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerClassName="p-5 gap-4 pb-8">
 <Card><Card.Body><TextField isRequired><Label>Category name</Label><Input value={form.values.name} onChangeText={v=>form.change('name',v)}/></TextField></Card.Body></Card>
 {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
 <Button isDisabled={form.busy||!form.values.name.trim()} onPress={()=>void form.submit(()=>{if(id&&!row)throw new Error('Category not found.');if(row)repos.categories.update(id!,{name:form.values.name});else repos.categories.create(form.values.name);router.back();})}>Save category</Button>
 {row&&<Button variant="danger-soft" onPress={()=>NativeAlert.alert('Delete category?','Categories used by projects cannot be deleted.',[{text:'Cancel'},{text:'Delete',style:'destructive',onPress:()=>void form.submit(()=>{repos.categories.softDelete(row.id);router.back();})}])}>Delete category</Button>}
 </ScrollView>;
}
