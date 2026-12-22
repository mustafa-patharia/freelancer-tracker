import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Button, Card, Input, Label, TextField } from 'heroui-native';
import { ScrollView } from 'react-native';
import { useAppData } from '../lib/app-data';
import { AddressField, PhoneField, WebsiteField } from '../components/ContactFields';
import { useForm } from '../lib/form';

const fields = [
  ['client_name','Customer name'],['billing_name','Billing name'],['billing_address','Billing address'],['billing_email','Email'],['tax_id','Tax ID'],['mobile','Mobile'],['website','Website'],['default_payer','Default payer'],
] as const;
export default function CustomerScreen() {
  const { id } = useLocalSearchParams<{id?:string}>();
  const { repos } = useAppData(); const row = id ? repos.customers.getById(id) : null;
  const form = useForm(Object.fromEntries(fields.map(([key]) => [key,row?.[key] ?? ''] )) as Record<typeof fields[number][0],string>);
  return <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerClassName="p-5 gap-4 pb-8">
    <Stack.Screen options={{title:row?'Edit customer':'New customer'}}/>
    <Card><Card.Body className="gap-4">{fields.map(([key,label]) => key==='billing_address'?<AddressField key={key} label={label} value={form.values[key]} onChange={value=>form.change(key,value)}/>:key==='mobile'?<PhoneField key={key} label={label} value={form.values[key]} onChange={value=>form.change(key,value)}/>:key==='website'?<WebsiteField key={key} label={label} value={form.values[key]} onChange={value=>form.change(key,value)}/>:<TextField key={key} isRequired={key==='client_name'}><Label>{label}</Label>
      <Input value={form.values[key]} keyboardType={key==='billing_email'?'email-address':'default'} autoCapitalize={key==='billing_email'?'none':'sentences'} onChangeText={value=>form.change(key,value)}/>
      </TextField>)}</Card.Body></Card>
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={form.busy||!form.values.client_name.trim()} onPress={()=>void form.submit(()=>{if(id&&!row)throw new Error('Customer not found.');if(row)repos.customers.update(row.id,form.values);else repos.customers.create(form.values);router.back();})}>Save customer</Button>
  </ScrollView>;
}
