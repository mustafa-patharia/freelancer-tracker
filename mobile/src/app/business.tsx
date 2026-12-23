import { router } from 'expo-router';
import { Alert, Button, Card, Input, Label, TextField } from 'heroui-native';
import { ScrollView } from 'react-native';
import { useAppData } from '../lib/app-data';
import { AddressField, PhoneField, WebsiteField } from '../components/ContactFields';
import { useForm } from '../lib/form';
export default function BusinessScreen(){
  const {repos}=useAppData(),initial=repos.settings.getAll();
  const fields=[['name','Your name / business name'],['professional_title','Professional title'],['billing_address','Billing address'],['billing_email','Email'],['phone','Phone'],['website','Website'],['tax_id_label','Tax ID label'],['tax_id','Tax ID'],['upi_id','UPI ID']] as const;
  const form=useForm(Object.fromEntries(fields.map(([key])=>[key,initial[key]??(key==='professional_title'?'Independent Freelancer':'')])));
  return <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerClassName="p-5 gap-4 pb-8"><Card><Card.Body className="gap-4">{fields.map(([key,label])=>key==='billing_address'?<AddressField key={key} label={label} value={form.values[key]} onChange={v=>form.change(key,v)}/>:key==='phone'?<PhoneField key={key} label={label} value={form.values[key]} onChange={v=>form.change(key,v)}/>:key==='website'?<WebsiteField key={key} label={label} value={form.values[key]} onChange={v=>form.change(key,v)}/>:<TextField key={key}><Label>{label}</Label><Input keyboardType={key==='billing_email'?'email-address':'default'} autoCapitalize={key==='billing_email'?'none':'sentences'} value={form.values[key]} onChangeText={v=>form.change(key,v)}/></TextField>)}</Card.Body></Card>
  {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  <Button isDisabled={form.busy} onPress={()=>void form.submit(async()=>{await repos.settings.setMany(Object.fromEntries(Object.entries(form.values).map(([key,value])=>[key,value.trim()||null])));router.back();})}>Save business details</Button></ScrollView>;
}
