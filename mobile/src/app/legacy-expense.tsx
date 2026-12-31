import { formatMoney } from '../../../src/domain';
import { showMonth } from '../lib/dates';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button } from 'heroui-native';
import { CoverGap, useCover } from '../components/CoverGap';
import { Dropdown } from '../components/Dropdown';
import { Alert, Card } from '../components/surfaces';
import { ScrollView, View } from 'react-native';
import { Text } from '../components/Text';

import { useAppData } from '../lib/app-data';
import { useForm } from '../lib/form';

export default function LegacyExpenseScreen() {
  const { id } = useLocalSearchParams<{id:string}>();
  const { repos } = useAppData();
  const row = repos.expenses.getById(id);
  const form = useForm({bank:row?.bank_account_id ?? ''});
  // A monthly total has no day, so what covers it arrives on the first of that month.
  const cover = useCover({bank:repos.bankAccounts.list().find(bank => bank.id === form.values.bank),out:row && row.bank_account_id !== form.values.bank ? row.business+row.personal : 0,date:`${row?.month}-01`,notes:`Covers expenses of ${row?.month}`});
  if (!row) return <View className="p-4"><Text className="font-normal text-foreground">Expense not found.</Text></View>;
  const banks = repos.bankAccounts.list().filter(bank => bank.currency === row.currency).map(bank => ({value:bank.id,label:bank.nickname || bank.bank_name}));
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{title:'Historical Expense'}} />
    <Card><Card.Body className="gap-4"><Card.Title>{showMonth(row.month)}, {row.currency}</Card.Title>
      <Text className="font-normal text-foreground">Business: {formatMoney(row.business,row.currency)}</Text><Text className="font-normal text-foreground">Personal: {formatMoney(row.personal,row.currency)}</Text>
      <Dropdown label="Account" placeholder="Choose Matching Account" options={banks} value={form.values.bank} onChange={value=>form.change('bank',value)}/>
    </Card.Body></Card>
    <CoverGap cover={cover} form={form}/>
    {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={!form.values.bank || form.busy} onPress={()=>void form.submit(()=>cover.save(inside=>inside.expenses.update(id,{bank_account_id:form.values.bank}),()=>router.back()))}>Assign Account</Button>
  </ScrollView>;
}
