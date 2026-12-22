import DateField from '../components/DateField';
import { router } from 'expo-router';
import { Alert, Button, Card, Input, Label, ListGroup, Select, TextField } from 'heroui-native';
import { ScrollView, Text, View } from 'react-native';
import { CURRENCY_INFO, CURRENCIES, type Currency } from '../../../src/domain';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import { useAppData } from '../lib/app-data';
import { selectedOption, useForm } from '../lib/form';
import { useState } from 'react';
export default function SettingsScreen() {
  const { db, repos }=useAppData();
  const initial = repos.settings.getAll();
  const form=useForm({currency:getHomeCurrency(db),month:initial.first_month_tracked??'',apiKey:initial.exchange_api_key??''});
  const [saved,setSaved]=useState(false);
  const currencies=CURRENCIES.map(value=>({value,label:CURRENCY_INFO[value].symbol+' '+value}));
  return <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerClassName="p-5 gap-4 pb-8">
    <Card><Card.Body className="gap-4"><Card.Title>Tracking preferences</Card.Title>
      <DateField label="First month tracked" value={form.values.month} onChange={v=>{form.change('month',v);setSaved(false);}} monthOnly optional/>
      <View className="gap-2"><Label>Default currency</Label><Select value={selectedOption(currencies,form.values.currency)} onValueChange={option=>{if(option&&!Array.isArray(option)){form.change('currency',option.value as Currency);setSaved(false);}}} presentation="dialog">
        <Select.Trigger><Select.Value placeholder="Select currency"/><Select.TriggerIndicator/></Select.Trigger><Select.Portal><Select.Overlay/><Select.Content presentation="dialog">{currencies.map(option=><Select.Item key={option.value} {...option}/>)}</Select.Content></Select.Portal>
      </Select></View>
      <Text className="font-normal text-muted text-sm">Opening balances are configured on each individual bank.</Text>
    </Card.Body></Card>
    <Card><Card.Body className="gap-3"><Card.Title>Exchange rates</Card.Title><TextField><Label>ExchangeRate API key</Label><Input secureTextEntry autoCapitalize="none" value={form.values.apiKey} onChangeText={value=>{form.change('apiKey',value);setSaved(false);}}/></TextField><Card.Description>Optional. Stored locally for fetching API exchange rates. Manual rates work without a key.</Card.Description></Card.Body></Card>
    {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={form.busy} onPress={()=>void form.submit(async()=>{if(form.values.month&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(form.values.month))throw new Error('Enter a month in YYYY-MM format.');await repos.settings.setMany({home_currency:form.values.currency,first_month_tracked:form.values.month||null,exchange_api_key:form.values.apiKey.trim()||null});setSaved(true);})}>{saved?'Saved':'Save settings'}</Button>
    <ListGroup><ListGroup.Item onPress={()=>router.push('/security')}><ListGroup.ItemContent><ListGroup.ItemTitle>Security</ListGroup.ItemTitle><ListGroup.ItemDescription>Device authentication and app lock</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item><ListGroup.Item onPress={()=>router.push('/business')}><ListGroup.ItemContent><ListGroup.ItemTitle>Business details</ListGroup.ItemTitle><ListGroup.ItemDescription>Invoice and receipt information</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item><ListGroup.Item onPress={()=>router.push('/import-data')}><ListGroup.ItemContent><ListGroup.ItemTitle>Import spreadsheet</ListGroup.ItemTitle><ListGroup.ItemDescription>Excel and CSV records</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item><ListGroup.Item onPress={()=>router.push('/backup')}><ListGroup.ItemContent><ListGroup.ItemTitle>Backup and restore</ListGroup.ItemTitle><ListGroup.ItemDescription>Transfer data from the original app</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item></ListGroup>
  </ScrollView>;
}
