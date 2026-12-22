import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Button, Card, Label, Select } from 'heroui-native';
import { ScrollView, Text, View } from 'react-native';
import { formatMoney } from '../../../src/domain';
import { useAppData } from '../lib/app-data';
import { selectedOption, useForm } from '../lib/form';

export default function LegacyExpenseScreen() {
  const { id } = useLocalSearchParams<{id:string}>();
  const { repos } = useAppData();
  const row = repos.expenses.getById(id);
  const form = useForm({bank:row?.bank_account_id ?? ''});
  if (!row) return <View className="p-4"><Text className="font-normal text-foreground">Expense not found.</Text></View>;
  const banks = repos.bankAccounts.list().filter(bank => bank.currency === row.currency).map(bank => ({value:bank.id,label:bank.nickname || bank.bank_name}));
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
    <Stack.Screen options={{title:'Historical expense'}} />
    <Card><Card.Body className="gap-4"><Card.Title>{row.month} · {row.currency}</Card.Title>
      <Text className="font-normal text-foreground">Business: {formatMoney(row.business,row.currency)}</Text><Text className="font-normal text-foreground">Personal: {formatMoney(row.personal,row.currency)}</Text>
      <Label>Bank account</Label>
      <Select value={selectedOption(banks,form.values.bank)} onValueChange={option => {if(option && !Array.isArray(option))form.change('bank',option.value);}} presentation="dialog">
        <Select.Trigger><Select.Value placeholder="Choose matching account"/><Select.TriggerIndicator/></Select.Trigger>
        <Select.Portal><Select.Overlay/><Select.Content presentation="dialog">{banks.map(option => <Select.Item key={option.value} {...option}/>)}</Select.Content></Select.Portal>
      </Select>
    </Card.Body></Card>
    {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={!form.values.bank || form.busy} onPress={()=>void form.submit(()=>{repos.expenses.update(id,{bank_account_id:form.values.bank});router.back();})}>Assign bank</Button>
  </ScrollView>;
}
