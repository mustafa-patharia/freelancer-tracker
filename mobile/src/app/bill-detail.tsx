import { CoverGap, useCover } from '../components/CoverGap';
import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import MoneyField from '../components/MoneyField';
import DateField from '../components/DateField';
import { router, useLocalSearchParams } from 'expo-router';
import { Button } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { Text, View } from 'react-native';

import { accountName, accountsFor } from '../lib/accounts';
import { useAppData, useLiveData } from '../lib/app-data';
import { amountMinor, amountSoFar, today, useForm } from '../lib/form';
import { useMoney } from '../lib/privacy';
import { showPopUp } from '../lib/pop-up';
export default function BillDetailScreen(){
  const formatMoney = useMoney();
  const {id}=useLocalSearchParams<{id:string}>();const {repos}=useAppData();const refresh=useLiveData();const bill=repos.payables.getById(id);const due=bill?repos.payables.outstanding(id):0;
  const form=useForm({bank:'',date:today(),amount:due?String(due/100):''});
  const cover=useCover({bank:repos.bankAccounts.list().find(bank=>bank.id===form.values.bank),out:amountSoFar(form.values.amount),date:form.values.date,notes:`Covers a bill: ${bill?.vendor}`});
  if(!bill)return <View className="p-4"><Text className="font-normal text-foreground">Bill not found.</Text></View>;
  const banks=accountsFor(repos.bankAccounts.list(),'use_for_expenses').filter(bank=>bank.currency===bill.currency).map(bank=>({value:bank.id,label:accountName(bank)}));
  const payments=repos.payables.listPayments().filter(payment=>payment.bill_id===id);
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <HeaderActions actions={[]} more={payments.length?[]:[{label:'Remove Bill',danger:true,onPress:()=>showPopUp('Remove Bill?','The bill will no longer appear in payables.',[{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>void form.submit(async()=>{await repos.payables.removeBill(id);router.back();})}])}]}/>
    <Card className={due>0?'bg-warning-soft':'bg-success-soft'}><Card.Body className="gap-2"><Card.Title>{bill.vendor}</Card.Title><Card.Description className="dark:text-silver-500">{bill.description}, {bill.bill_date}</Card.Description><Text className={'text-2xl font-semibold '+(due>0?'text-warning-soft-foreground':'text-success-soft-foreground')}>{formatMoney(due,bill.currency)} due</Text><Text className="font-normal text-muted dark:text-silver-500">Bill Amount: {formatMoney(bill.amount,bill.currency)}</Text></Card.Body></Card>
    {due>0&&<><Card><Card.Body className="gap-4"><Card.Title>Record Payment</Card.Title><Dropdown label="Paid From" placeholder="Choose Account" options={banks} value={form.values.bank} onChange={value=>form.change('bank',value)}/>
      <DateField label="Payment Date" value={form.values.date} onChange={v=>form.change('date',v)} past/><MoneyField label="Amount" currency={bill.currency} value={form.values.amount} onChange={v=>form.change('amount',v)} required/>
    </Card.Body></Card>
    <CoverGap cover={cover} form={form}/>
    <LimeButton isDisabled={form.busy||!form.values.bank} onPress={()=>void form.submit(async()=>{const amount=amountMinor(form.values.amount);await cover.save(inside=>inside.payables.pay({bill_id:id,bank_account_id:form.values.bank,payment_date:form.values.date,amount}),()=>{form.change('amount',String(repos.payables.outstanding(id)/100));refresh();});})}>Record Payment</LimeButton></>}
    {payments.map(payment=><Card key={payment.id}><Card.Body><Card.Title>{formatMoney(payment.amount,payment.currency)}</Card.Title><Card.Description>{payment.payment_date}</Card.Description></Card.Body><Card.Footer className="pt-3"><Button variant="danger-soft" size="sm" isDisabled={form.busy} onPress={()=>showPopUp('Remove Payment?','The bill and account balance will be adjusted.',[{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>void form.submit(()=>{repos.payables.removePayment(payment.id);refresh();})}])}>Remove Incorrect Payment</Button></Card.Footer></Card>)}
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </FormScroll>;
}
