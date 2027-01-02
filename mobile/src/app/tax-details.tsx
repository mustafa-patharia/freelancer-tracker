import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button } from 'heroui-native';
import DateField from '../components/DateField';
import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { InputRow, Rows } from '../components/Rows';
import { Alert } from '../components/surfaces';
import { Text } from '../components/Text';
import { GST_STATES, gstinState, gstRates } from '../../../src/domain';
import { useAppData } from '../lib/app-data';
import { amountMinor, useForm } from '../lib/form';

/** Due date and GST can be filled in later, even after a payment, because neither changes what is owed. */
export default function TaxDetailsScreen() {
  const { invoiceId, billId } = useLocalSearchParams<{ invoiceId?: string; billId?: string }>(), { repos } = useAppData();
  const invoice = invoiceId ? repos.invoices.getById(invoiceId) : null, bill = billId ? repos.payables.getById(billId) : null;
  const form = useForm({
    due: invoice?.due_date ?? '', rate: invoice?.gst_rate == null ? '' : String(invoice.gst_rate), hsn: invoice?.hsn_sac ?? '',
    supply: invoice?.place_of_supply ?? (invoice && gstinState(repos.customers.getById(invoice.customer_id)?.tax_id)) ?? '',
    gst: bill?.gst_amount == null ? '' : String(bill.gst_amount / 100), gstin: bill?.vendor_gstin ?? '',
  });
  const { values, change } = form, takesGst = invoice?.currency === 'INR' || invoice?.gst_rate != null;
  if (!invoice && !bill) return <Text className="p-4 font-normal text-muted">Record not found.</Text>;
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: invoice ? takesGst ? 'Due Date and GST' : 'Due Date' : 'Bill GST' }}/>
    {invoice ? <>
      <DateField label="Due Date" value={values.due} onChange={value => change('due', value)} optional/>
      {takesGst && <Rows>
        <Dropdown look="row" label="GST Rate" options={[{ value: '', label: 'Not Entered' }, ...gstRates(invoice.gst_rate)]} value={values.rate} onChange={value => change('rate', value)}/>
        {!!values.rate && <InputRow label="HSN/SAC" value={values.hsn} onChangeText={value => change('hsn', value)} placeholder="Optional" keyboardType="number-pad"/>}
        {!!values.rate && <Dropdown look="row" label="Place of Supply" placeholder="Select" options={GST_STATES.map(([value, label]) => ({ value, label }))} value={values.supply} onChange={value => change('supply', value)}/>}
      </Rows>}
    </> : <Rows>
      <InputRow label="GST Included" value={values.gst} onChangeText={value => change('gst', value)} placeholder="Not Entered" keyboardType="decimal-pad"/>
      <InputRow label="Vendor GSTIN" value={values.gstin} onChangeText={value => change('gstin', value)} placeholder="Optional" autoCapitalize="characters" autoCorrect={false}/>
    </Rows>}
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={form.busy} onPress={() => void form.submit(async () => {
      if (invoice) await repos.invoices.setTax(invoice.id, { due_date: values.due || null, gst_rate: values.rate ? Number(values.rate) : null, hsn_sac: values.rate ? values.hsn : null, place_of_supply: values.rate ? values.supply || null : null });
      else await repos.payables.setGst(bill!.id, { gst_amount: values.gst ? amountMinor(values.gst, true) : null, vendor_gstin: values.gstin });
      router.back();
    })}>Save Details</Button>
  </FormScroll>;
}
