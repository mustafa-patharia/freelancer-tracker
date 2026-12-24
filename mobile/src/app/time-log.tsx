import { FormScroll } from '../components/FormScroll';
import { Input } from '../components/inputs';
import DateField from '../components/DateField';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Label, TextField } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { Alert as NativeAlert } from 'react-native';
import { useAppData } from '../lib/app-data';
import { today, useForm } from '../lib/form';
export default function TimeLogScreen() {
  const {id,serviceId}=useLocalSearchParams<{id?:string;serviceId:string}>();const {repos}=useAppData();
  const row=id?repos.serviceTimeLogs.getById(id):null;
  const form=useForm({date:row?.work_date??today(),hours:row?String(row.hours):'',notes:row?.description??''});
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Card><Card.Body className="gap-4"><Card.Title>{repos.services.getById(serviceId)?.description}</Card.Title>
    <DateField label="Work Date" value={form.values.date} onChange={v=>form.change('date',v)} maximumDate={new Date()}/>
    <TextField><Label>Hours Worked</Label><Input keyboardType="decimal-pad" value={form.values.hours} onChangeText={v=>form.change('hours',v)}/></TextField>
    <TextField><Label>Description</Label><Input value={form.values.notes} onChangeText={v=>form.change('notes',v)}/></TextField></Card.Body></Card>
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={form.busy} onPress={()=>void form.submit(()=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(form.values.date))throw new Error('Enter a date in YYYY-MM-DD format.');if(id&&!row)throw new Error('Time log not found.');const input={service_id:serviceId,work_date:form.values.date,hours:Number(form.values.hours),description:form.values.notes||null};if(row)repos.serviceTimeLogs.update(row.id,input);else repos.serviceTimeLogs.create(input);router.back();})}>Save Hours</Button>
    {row&&<Button variant="danger-soft" onPress={()=>NativeAlert.alert('Delete Time Log?','This removes these hours.',[{text:'Cancel'},{text:'Delete',style:'destructive',onPress:()=>void form.submit(()=>{repos.serviceTimeLogs.softDelete(row.id);router.back();})}])}>Delete Log</Button>}
  </FormScroll>;
}
