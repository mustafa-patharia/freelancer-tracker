import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Label, Select } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { ScrollView, Text, View } from 'react-native';

import { useAppData } from '../lib/app-data';
import { selectedOption, useForm } from '../lib/form';
import { useMoney } from '../lib/privacy';

export default function LegacyExpenseScreen() {
  const formatMoney = useMoney();
  const { id } = useLocalSearchParams<{id:string}>();
  const { repos } = useAppData();
  const row = repos.expenses.getById(id);
  const form = useForm({bank:row?.bank_account_id ?? ''});
  if (!row) return <View className="p-4"><Text className="font-normal text-foreground">Expense not found.</Text></View>;
  const banks = repos.bankAccounts.list().filter(bank => bank.currency === row.currency).map(bank => ({value:bank.id,label:bank.nickname || bank.bank_name}));
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Stack.Screen options={{title:'Historical Expense'}} />
    <Card><Card.Body className="gap-4"><Card.Title>{row.month}, {row.currency}</Card.Title>
      <Text className="font-normal text-foreground">Business: {formatMoney(row.business,row.currency)}</Text><Text className="font-normal text-foreground">Personal: {formatMoney(row.personal,row.currency)}</Text>
      <Label>Account</Label>
      <Select value={selectedOption(banks,form.values.bank)} onValueChange={option => {if(option && !Array.isArray(option))form.change('bank',option.value);}} presentation="dialog">
        <Select.Trigger><Select.Value placeholder="Choose Matching Account"/><Select.TriggerIndicator/></Select.Trigger>
        <Select.Portal><Select.Overlay/><Select.Content presentation="dialog">{banks.map(option => <Select.Item key={option.value} {...option}/>)}</Select.Content></Select.Portal>
      </Select>
    </Card.Body></Card>
    {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={!form.values.bank || form.busy} onPress={()=>void form.submit(()=>{repos.expenses.update(id,{bank_account_id:form.values.bank});router.back();})}>Assign Account</Button>
  </ScrollView>;
}
