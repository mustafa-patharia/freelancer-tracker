import { Stack, useLocalSearchParams } from 'expo-router';
import { Chip, Separator } from 'heroui-native';
import { Alert } from '../components/surfaces';
import { ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { AmountRow, BusinessNameMissing, DocumentSheet, itemRow, Party, showAmount } from '../components/DocumentParts';
import { LimeButton } from '../components/LimeButton';
import { invoiceDocument } from '../../../src/pdf/invoice';
import { useAppData, useLiveData } from '../lib/app-data';
import { useForm } from '../lib/form';
import { readInvoice, shareInvoice } from '../lib/invoice-share';

/** The invoice as the client gets it, drawn in the app's own style. It prints the same content as the PDF. */
export default function InvoicePreviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repos } = useAppData();
  useLiveData();
  const form = useForm({});
  const content = readInvoice(repos, id);
  if (!content) return <Text className="font-normal text-foreground p-4">Invoice not found.</Text>;
  const doc = invoiceDocument(content);
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: `${doc.title} Preview` }}/>
    {!content.profile.name && <BusinessNameMissing document="invoice"/>}
    <DocumentSheet title={doc.title} logo={doc.logo} meta={[doc.code, doc.date, doc.orderCode].filter(Boolean).join(', ')} badge={<Chip variant="soft" color={doc.paid ? 'success' : 'warning'}>{doc.status}</Chip>}>
        <View className="flex-row gap-4"><Party label="From" lines={doc.from}/><Party label="Bill To" lines={doc.billTo} logo={doc.customerLogo}/></View>
        {doc.facts.length > 0 && <View className="gap-1">{doc.facts.map(([label, value]) => <View key={label} className="flex-row justify-between gap-4"><Text className="font-normal text-muted text-sm">{label}</Text><Text className="font-medium text-foreground text-sm">{value}</Text></View>)}</View>}
        <Separator/>
        <View className="gap-3">{doc.items.map((item, index) => <AmountRow key={index} {...itemRow(item)}/>)}</View>
        <Separator/>
        <View className="gap-2">{doc.totals.map((row, index) => <AmountRow key={index} {...row}/>)}</View>
        <View className="flex-row items-end justify-between gap-4">
          <Text className="font-semibold text-foreground">Balance Due</Text>
          <Text className="font-display text-foreground text-2xl flex-shrink" numberOfLines={1} adjustsFontSizeToFit>{showAmount(doc.balance)}</Text>
        </View>
        {doc.payments.length > 0 && <><Separator/><View className="gap-2">
          <Text className="font-medium text-muted text-xs">Payments Received</Text>
          {doc.payments.map((payment, index) => <AmountRow key={index} label={payment.method} detail={payment.date} amount={payment.amount}/>)}
        </View></>}
        {doc.payTo && <><Separator/><View className="gap-2">
          <Party label={doc.payTo.title} lines={doc.payTo.lines}/>
          {doc.payTo.details.map(([label, value]) => <View key={label} className="flex-row justify-between gap-4"><Text className="font-normal text-muted text-sm">{label}</Text><Text selectable className="font-medium text-foreground text-sm flex-shrink">{value}</Text></View>)}
        </View></>}
        {!!doc.enquiries && <Text className="font-normal text-muted text-xs">Invoice Enquiries: {doc.enquiries}</Text>}
    </DocumentSheet>
    <LimeButton isDisabled={form.busy} onPress={() => void form.submit(() => shareInvoice(content))}>Share {doc.title} PDF</LimeButton>
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </ScrollView>;
}
